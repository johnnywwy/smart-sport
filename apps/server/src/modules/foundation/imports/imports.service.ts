import { Inject, Injectable } from "@nestjs/common";
import type {
  DeclaredPermissionCode,
  ImportFeature,
  ImportPreview,
} from "@smart-sport/contracts";
import { ApiException } from "../../../api-response.js";
import { ObjectStorage } from "../../../infra/storage/object-storage.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { FileAccessService } from "../files/file-access.service.js";
import { FilesRepository } from "../files/files.repository.js";
import { parseImportWorkbook } from "./excel-import.js";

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
}
