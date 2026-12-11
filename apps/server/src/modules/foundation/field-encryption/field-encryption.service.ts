import { Inject, Injectable } from "@nestjs/common";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { MemberCredentials } from "../../../infra/crypto/member-credentials.js";
import { TenantService } from "../../../infra/tenant/index.js";
import type { createSchoolTables } from "../../../infra/tenant/school-tables.js";
import {
  promotionTransfers,
  schoolProfiles,
  transferRequests,
  users,
} from "../../../schema/public.js";
import {
  type EncryptedField,
  FieldEncryptionRepository,
} from "./field-encryption.repository.js";

export type FieldEncryptionResult = {
  /** 公开库各字段实际重加密行数。 */
  public: Record<string, number>;
  /** 公开库解密失败或并发冲突而跳过的行数。 */
  publicFailed: number;
  /** 已扫描的学校库数量。 */
  schools: number;
  /** 学校库各字段实际重加密行数（跨校汇总，键为字段名）。 */
  schoolFields: Record<string, number>;
  /** 学校库失败行数。 */
  schoolFailed: number;
  /** 整体失败的学校清单（单校失败不阻断其余学校）。 */
  failedSchools: string[];
};

const batchSize = 200;
const maxBatchesPerTable = 50;

/** 公开库需要轮换的密文字段：账号手机号、学校联系电话、两类转学证件号。 */
function publicFields(): EncryptedField[] {
  return [
    {
      name: "users.phone",
      table: users,
      key: users.id,
      cipher: users.phone,
      cipherProp: "phone",
      version: users.version,
    },
    {
      name: "school_profiles.contact_phone",
      table: schoolProfiles,
      key: schoolProfiles.schoolId,
      cipher: schoolProfiles.contactPhone,
      cipherProp: "contactPhone",
      version: schoolProfiles.version,
    },
    {
      name: "transfer_requests.id_card_enc",
      table: transferRequests,
      key: transferRequests.id,
      cipher: transferRequests.idCardEnc,
      cipherProp: "idCardEnc",
      version: transferRequests.version,
    },
    {
      name: "promotion_transfers.id_card_enc",
      table: promotionTransfers,
      key: promotionTransfers.id,
      cipher: promotionTransfers.idCardEnc,
      cipherProp: "idCardEnc",
      version: promotionTransfers.version,
    },
  ];
}

/** 学校库字段：学生证件号、教师手机号。 */
function schoolFieldsFor(
  t: ReturnType<typeof createSchoolTables>,
): EncryptedField[] {
  return [
    {
      name: "students.id_card_enc",
      table: t.students,
      key: t.students.id,
      cipher: t.students.idCardEnc,
      cipherProp: "idCardEnc",
      version: t.students.version,
    },
    {
      name: "teacher_profiles.phone_enc",
      table: t.teacherProfiles,
      key: t.teacherProfiles.id,
      cipher: t.teacherProfiles.phoneEnc,
      cipherProp: "phoneEnc",
      version: t.teacherProfiles.version,
    },
  ];
}

/**
 * 字段加密密钥轮换后的后台重加密（T-131）：分批扫描不是当前版本的密文，
 * 用旧钥解密、当前钥重新加密后条件更新；解密失败或并发冲突只计数跳过，
 * 不把单行坏数据放大为整轮失败；每表实际更新后写计数审计，不记录任何明文。
 */
@Injectable()
export class FieldEncryptionService {
  constructor(
    @Inject(FieldEncryptionRepository)
    private readonly repository: FieldEncryptionRepository,
    @Inject(MemberCredentials)
    private readonly credentials: MemberCredentials,
    @Inject(TenantService) private readonly tenants: TenantService,
  ) {}

  async reconcile(): Promise<FieldEncryptionResult> {
    const db = this.repository.db();
    const pub: Record<string, number> = {};
    let publicFailed = 0;
    for (const field of publicFields()) {
      const outcome = await this.reencryptTable(db, field);
      if (outcome.updated > 0) pub[field.name] = outcome.updated;
      publicFailed += outcome.failed;
    }
    if (Object.keys(pub).length > 0) {
      await this.repository.transaction(async (tx) => {
        await this.repository.audit(tx, {
          identityId: null,
          schoolId: null,
          action: "fieldEncryption.reencrypted",
          targetType: "field_encryption",
          targetId: null,
          changes: { ...pub, failed: publicFailed },
          createdAt: new Date(),
        });
      });
    }

    const schoolIds = await this.repository.activeSchoolIds();
    const schoolFields: Record<string, number> = {};
    let schoolFailed = 0;
    const failedSchools: string[] = [];
    for (const schoolId of schoolIds) {
      try {
        const school = await this.tenants.forSchool(schoolId);
        const perTable: Record<string, number> = {};
        let failed = 0;
        for (const field of schoolFieldsFor(school.t)) {
          const outcome = await this.reencryptTable(school.db, field);
          if (outcome.updated > 0) perTable[field.name] = outcome.updated;
          failed += outcome.failed;
        }
        schoolFailed += failed;
        for (const [name, count] of Object.entries(perTable)) {
          schoolFields[name] = (schoolFields[name] ?? 0) + count;
        }
        if (Object.keys(perTable).length > 0) {
          await this.repository.transaction(async (tx) => {
            await this.repository.audit(tx, {
              identityId: null,
              schoolId,
              action: "fieldEncryption.reencrypted",
              targetType: "field_encryption",
              targetId: null,
              changes: { ...perTable, failed },
              createdAt: new Date(),
            });
          });
        }
      } catch {
        failedSchools.push(schoolId);
      }
    }
    return {
      public: pub,
      publicFailed,
      schools: schoolIds.length,
      schoolFields,
      schoolFailed,
      failedSchools,
    };
  }

  /**
   * 单表按主键游标分批重加密：已是当前版本的行直接越过，旧版本或格式
   * 非法行尝试重加密；解密失败计数后继续游标推进，避免坏行卡住整表。
   */
  private async reencryptTable(
    db: NodePgDatabase,
    field: EncryptedField,
  ): Promise<{ updated: number; failed: number }> {
    let updated = 0;
    let failed = 0;
    let afterKey: string | null = null;
    for (let batch = 0; batch < maxBatchesPerTable; batch += 1) {
      const rows = await this.repository.listBatch(
        db,
        field,
        afterKey,
        batchSize,
      );
      if (rows.length === 0) break;
      afterKey = rows[rows.length - 1]?.key ?? afterKey;
      for (const row of rows) {
        if (!row.value || !this.credentials.needsReencryption(row.value)) {
          continue;
        }
        let next: string;
        try {
          next = this.credentials.reencryptField(row.value);
        } catch {
          failed += 1;
          continue;
        }
        const ok = await this.repository.updateCipher(
          db,
          field,
          row.key,
          row.value,
          row.version,
          next,
        );
        if (ok) updated += 1;
        else failed += 1;
      }
      if (rows.length < batchSize) break;
    }
    return { updated, failed };
  }
}
