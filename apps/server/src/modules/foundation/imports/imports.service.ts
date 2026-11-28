import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type {
  ClassCalendarQuery,
  DeclaredPermissionCode,
  ImportConfirm,
  ImportFeature,
  ImportPreview,
} from "@smart-sport/contracts";
import { ApiException } from "../../../api-response.js";
import { ObjectStorage } from "../../../infra/storage/object-storage.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { ClassesService } from "../../school/classes/index.js";
import { StudentMutationsService } from "../../school/students/index.js";
import { FileAccessService } from "../files/file-access.service.js";
import { FilesRepository } from "../files/files.repository.js";
import { NumbersService } from "../numbers/index.js";
import { parseImportWorkbook } from "./excel-import.js";
import { ImportsRepository } from "./imports.repository.js";

const permissionFor: Record<ImportFeature, DeclaredPermissionCode> = {
  class: "school:class:import",
  student: "school:student:import",
  teacher: "school:teacher:import",
  "teaching-class": "school:teaching-class:import",
};

@Injectable()
export class ImportsService {
  constructor(
    @Inject(FileAccessService) private readonly access: FileAccessService,
    @Inject(FilesRepository) private readonly files: FilesRepository,
    @Inject(ObjectStorage) private readonly storage: ObjectStorage,
    @Inject(ImportsRepository) private readonly batches: ImportsRepository,
    @Inject(NumbersService) private readonly numbers: NumbersService,
    @Inject(ClassesService) private readonly classes: ClassesService,
    @Inject(StudentMutationsService)
    private readonly studentMutations: StudentMutationsService,
  ) {}

  async preview(
    actor: IdentityContext,
    schoolId: string,
    feature: ImportFeature,
    fileId: string,
  ): Promise<ImportPreview> {
    if (!actor.permissions.has(permissionFor[feature]))
      throw new ApiException(11101);
    const { context } = await this.access.snapshot(actor, schoolId);
    const file = await this.files.ownedById(
      fileId.toLowerCase(),
      context.identityId,
      context.orgId,
      schoolId.toLowerCase(),
    );
    if (!file) throw new ApiException(90004);
    const buffer = await this.storage.read(file.objectKey);
    return parseImportWorkbook(buffer, file.filename, feature);
  }

  async confirm(
    actor: IdentityContext,
    schoolId: string,
    input: ImportConfirm,
  ) {
    if (!input.feature || !input.fileId)
      throw new ApiException(90001, {
        fields: { fileId: ["确认导入必须指定文件和类型"] },
      });
    if (input.version !== 0) throw new ApiException(90002);
    const feature = input.feature;
    const fileId = input.fileId;
    if (!actor.permissions.has(permissionFor[feature]))
      throw new ApiException(11101);
    const { context } = await this.access.snapshot(actor, schoolId);
    const file = await this.files.ownedById(
      fileId.toLowerCase(),
      context.identityId,
      context.orgId,
      schoolId.toLowerCase(),
    );
    if (!file) throw new ApiException(90004);
    const preview = parseImportWorkbook(
      await this.storage.read(file.objectKey),
      file.filename,
      feature,
    );
    if (preview.invalid > 0 || preview.duplicate > 0)
      throw new ApiException(90001, {
        fields: { rows: ["预览中存在错误或重复行，请修正后重新上传"] },
      });
    const createdIds: string[] = [];
    let skippedCount = preview.invalid + preview.duplicate;
    if (feature === "student") {
      if (!input.academicYearId || !input.semesterId)
        throw new ApiException(90001, {
          fields: { academicYearId: ["学生导入必须指定学年和学期"] },
        });
      const calendar: ClassCalendarQuery = {
        academicYearId: input.academicYearId,
        semesterId: input.semesterId,
      };
      const classes = await this.classes.list(
        schoolId,
        { ...calendar, page: 1, pageSize: 100 },
        actor,
      );
      const classByName = new Map(
        classes.items.map((item) => [item.displayName, item.id]),
      );
      for (const row of preview.rows.filter(
        (item) => item.status === "valid",
      )) {
        const values = row.values;
        const className =
          values.班级显示名 ||
          `${values.入学年份 ?? ""}级(${values.班号 ?? ""})班`;
        const classId = classByName.get(className);
        if (!classId) {
          skippedCount += 1;
          continue;
        }
        const gender =
          row.values.性别 === "男" || row.values.性别 === "1" ? 1 : 2;
        const birthday = new Date(values.出生日期 ?? "");
        if (Number.isNaN(birthday.getTime())) {
          skippedCount += 1;
          continue;
        }
        try {
          const result = await this.studentMutations.create(
            schoolId,
            calendar,
            {
              studentNo: values.学号 ?? "",
              name: values.姓名 ?? "",
              gender,
              birthday: birthday.toISOString(),
              idType: values.证件类型 ?? "",
              idNo: values.证件号 ?? "",
              classId,
            },
            actor,
            { traceId: randomUUID(), ip: "import", userAgent: "import" },
          );
          createdIds.push(result.id);
        } catch {
          skippedCount += 1;
        }
      }
    }
    return this.batches.transaction(async (tx) => {
      const now = new Date();
      const row = await this.batches.create(
        {
          id: randomUUID(),
          no: await this.numbers.next("import", tx),
          identityId: context.identityId,
          orgId: context.orgId,
          schoolId: schoolId.toLowerCase(),
          feature,
          fileId: file.id,
          status: "done",
          total: preview.total,
          createdCount: createdIds.length,
          updatedCount: 0,
          skippedCount,
          createdIds: feature === "student" ? { students: createdIds } : {},
          expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
          confirmedBy: context.identityId,
          confirmedAt: now,
          createdBy: context.identityId,
          updatedBy: context.identityId,
        },
        tx,
      );
      return { id: row.id, version: row.version };
    });
  }
}
