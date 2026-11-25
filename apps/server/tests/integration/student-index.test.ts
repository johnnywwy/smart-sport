import {
  apiResponseSchema,
  studentCheckResultSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { MemberCredentials } from "../../src/infra/crypto/member-credentials.js";
import { schoolDataScopeFixture } from "../helpers/school-data-scope.js";

let f: Awaited<ReturnType<typeof schoolDataScopeFixture>>;
beforeAll(async () => {
  f = await schoolDataScopeFixture();
}, 120000);
afterAll(async () => {
  await f?.stop();
}, 30000);

it("学生索引查重区分全新、本校在读、他校在读与他校毕业，仅返回状态与学校名并受唯一约束保护", async () => {
  const schoolA = await f.school({ "2": 3 });
  const schoolB = await f.school({ "2": 3 });
  const adminA = await f.actor(schoolA.schoolId);
  const adminB = await f.actor(schoolB.schoolId);
  const readonlyA = await f.actor(schoolA.schoolId);
  await f.role(adminA.identityId, schoolA.schoolId, "all", "manage");
  await f.role(adminB.identityId, schoolB.schoolId, "all", "manage");
  await f.role(readonlyA.identityId, schoolA.schoolId, "all", "view");

  const credentials = f.app.get(MemberCredentials);
  const hashStudyingB = credentials.idCardHash(
    "resident_id",
    "33010220120101111x",
  );
  const hashGraduatedB = credentials.idCardHash(
    "resident_id",
    "330102201001012222",
  );
  const hashTransferredB = credentials.idCardHash("passport", "E12345678");

  await f.pool.query(
    `INSERT INTO public.student_index (id, id_hash, school_id, student_id, status, history)
     VALUES ($1, $2, $3, $4, 'studying', '[]'::jsonb),
            ($5, $6, $3, $7, 'graduated', '[]'::jsonb),
            ($8, $9, $3, $10, 'transferred_out', '[]'::jsonb)`,
    [
      v7(),
      hashStudyingB,
      schoolB.schoolId,
      v7(),
      v7(),
      hashGraduatedB,
      v7(),
      v7(),
      hashTransferredB,
      v7(),
    ],
  );

  // 数据库部分唯一索引阻止同一 id_hash 同时在两校在读
  await expect(
    f.pool.query(
      `INSERT INTO public.student_index (id, id_hash, school_id, student_id, status, history)
       VALUES ($1, $2, $3, $4, 'studying', '[]'::jsonb)`,
      [v7(), hashStudyingB, schoolA.schoolId, v7()],
    ),
  ).rejects.toThrow();

  const check = (
    actor: typeof adminA,
    schoolId: string,
    body: Record<string, unknown>,
  ) =>
    f.request(`/schools/${schoolId}/students/check`, "POST", body, actor.token);

  // 无 create 权限 403，跨校 404
  const forbidden = await check(readonlyA, schoolA.schoolId, {
    idType: "resident_id",
    idNo: "330102201201019999",
  });
  expect(forbidden.status).toBe(403);

  const crossSchool = await check(adminA, schoolB.schoolId, {
    idType: "resident_id",
    idNo: "330102201201019999",
  });
  expect(crossSchool.status).toBe(404);

  // 全新学生
  const fresh = await check(adminA, schoolA.schoolId, {
    idType: "resident_id",
    idNo: "330102201201019999",
  });
  expect(fresh.status).toBe(200);
  expect(
    successResponseSchema(studentCheckResultSchema).parse(await fresh.json())
      .data,
  ).toEqual({ status: "new", schoolName: null });

  // 他校在读：归一化小写 x 也能命中，且只返回状态与学校名
  const studyingElsewhere = await check(adminA, schoolA.schoolId, {
    idType: "resident_id",
    idNo: "33010220120101111X",
  });
  expect(studyingElsewhere.status).toBe(200);
  const studyingBody = successResponseSchema(studentCheckResultSchema).parse(
    await studyingElsewhere.json(),
  );
  expect(studyingBody.data.status).toBe("studying_elsewhere");
  expect(studyingBody.data.schoolName).toBeTruthy();

  // 本校在读
  const studyingHere = await check(adminB, schoolB.schoolId, {
    idType: "resident_id",
    idNo: "33010220120101111x",
  });
  expect(studyingHere.status).toBe(200);
  expect(
    successResponseSchema(studentCheckResultSchema).parse(
      await studyingHere.json(),
    ).data.status,
  ).toBe("studying_here");

  // 他校毕业
  const graduatedElsewhere = await check(adminA, schoolA.schoolId, {
    idType: "resident_id",
    idNo: "330102201001012222",
  });
  expect(graduatedElsewhere.status).toBe(200);
  expect(
    successResponseSchema(studentCheckResultSchema).parse(
      await graduatedElsewhere.json(),
    ).data.status,
  ).toBe("graduated_elsewhere");

  // 已转出可重新建档
  const transferred = await check(adminA, schoolA.schoolId, {
    idType: "passport",
    idNo: "E12345678",
  });
  expect(transferred.status).toBe(200);
  expect(
    successResponseSchema(studentCheckResultSchema).parse(
      await transferred.json(),
    ).data,
  ).toEqual({ status: "new", schoolName: null });

  // 未知证件类型 400
  const unknownType = await check(adminA, schoolA.schoolId, {
    idType: "unknown_type",
    idNo: "123456",
  });
  expect(unknownType.status).toBe(400);
  expect(apiResponseSchema.parse(await unknownType.json()).code).toBe(90001);
});
