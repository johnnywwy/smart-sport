import { randomBytes, randomUUID } from "node:crypto";
import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import {
  importPreviewSchema,
  storedFileSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import {
  GenericContainer,
  type StartedTestContainer,
  Wait,
} from "testcontainers";
import { afterAll, beforeAll, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { roleManagementFixture } from "../helpers/role-management.js";

let f: Awaited<ReturnType<typeof roleManagementFixture>>;
let minio: StartedTestContainer;
let client: S3Client;
const bucket = "test-imports";

beforeAll(async () => {
  const access = randomBytes(12).toString("hex");
  const secret = randomBytes(24).toString("hex");
  minio = await new GenericContainer("smart-sport-minio:2025-10-15")
    .withEnvironment({ MINIO_ROOT_USER: access, MINIO_ROOT_PASSWORD: secret })
    .withCommand(["server", "/data"])
    .withExposedPorts(9000)
    .withWaitStrategy(Wait.forHttp("/minio/health/live", 9000))
    .start();
  const endpoint = `http://${minio.getHost()}:${minio.getMappedPort(9000)}`;
  client = new S3Client({
    endpoint,
    region: "us-east-1",
    forcePathStyle: true,
    credentials: { accessKeyId: access, secretAccessKey: secret },
  });
  await client.send(new CreateBucketCommand({ Bucket: bucket }));
  f = await roleManagementFixture(false, {
    S3_ENDPOINT: endpoint,
    S3_REGION: "us-east-1",
    S3_BUCKET: bucket,
    S3_ACCESS_KEY_ID: access,
    S3_SECRET_ACCESS_KEY: secret,
  });
}, 120000);

afterAll(async () => {
  await f?.stop();
  client?.destroy();
  await minio?.stop();
}, 30000);

function workbook() {
  const sheet = XLSX.utils.json_to_sheet([
    {
      学号: "S-001",
      姓名: "导入学生",
      性别: "男",
      出生日期: "2012-01-02",
      证件类型: "居民身份证",
      证件号: "310101201201020011",
      班级显示名: "一年级(1)班",
    },
    {
      学号: "S-001",
      姓名: "重复学生",
      性别: "女",
      出生日期: "2012-01-03",
      证件类型: "居民身份证",
      证件号: "310101201201030022",
      班级显示名: "一年级(1)班",
    },
  ]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "学生");
  return XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

async function upload(token: string, schoolId: string, filename = "学生.xlsx") {
  const form = new FormData();
  form.set("purpose", "import");
  form.set(
    "file",
    new Blob([new Uint8Array(workbook())], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    filename,
  );
  const response = await fetch(`${f.base}/api/v1/schools/${schoolId}/files`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Idempotency-Key": randomUUID(),
    },
    body: form,
  });
  expect(response.status).toBe(201);
  return successResponseSchema(storedFileSchema).parse(await response.json())
    .data;
}

it("真实xlsx预览返回逐行有效、重复状态", async () => {
  const school = await f.seed("school", "school-admin");
  const file = await upload(school.token, school.orgId);
  const response = await f.request(
    `/schools/${school.orgId}/imports/preview?feature=student&fileId=${file.id}`,
    "GET",
    undefined,
    school.token,
  );
  expect(response.status).toBe(200);
  const preview = successResponseSchema(importPreviewSchema).parse(
    await response.json(),
  ).data;
  expect(preview.total).toBe(2);
  expect(preview.valid).toBe(1);
  expect(preview.duplicate).toBe(1);
  expect(preview.rows[1]?.status).toBe("duplicate");
});

it("预览隔离身份、学校与过期文件", async () => {
  const school = await f.seed("school", "school-admin");
  const otherIdentity = await f.seed("school", "school-admin", school.orgId);
  const foreign = await f.seed("school", "school-admin");
  const file = await upload(school.token, school.orgId);
  const path = `/schools/${school.orgId}/imports/preview?feature=student&fileId=${file.id}`;
  expect(
    (await f.request(path, "GET", undefined, otherIdentity.token)).status,
  ).toBe(404);
  expect(
    (
      await f.request(
        `/schools/${foreign.orgId}/imports/preview?feature=student&fileId=${file.id}`,
        "GET",
        undefined,
        foreign.token,
      )
    ).status,
  ).toBe(404);
  await f.pool.query(
    "UPDATE public.files SET created_at=now()-interval '2 days', expires_at=now()-interval '1 second' WHERE id=$1",
    [file.id],
  );
  expect((await f.request(path, "GET", undefined, school.token)).status).toBe(
    404,
  );
});

it("导入权限按feature精确检查", async () => {
  const school = await f.seed("school", "school-pe-leader");
  const file = await upload(school.token, school.orgId);
  const response = await f.request(
    `/schools/${school.orgId}/imports/preview?feature=teacher&fileId=${file.id}`,
    "GET",
    undefined,
    school.token,
  );
  expect(response.status).toBe(403);
});
