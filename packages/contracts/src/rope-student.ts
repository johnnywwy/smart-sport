import { z } from "zod";
import { idSchema, timestampSchema } from "./common.js";
import {
  ropeSessionModeSchema,
  ropeSessionStatusSchema,
  ropeSessionTypeSchema,
} from "./rope-sessions.js";

/**
 * T-234 学生手机模拟跳绳与家长只读契约（spec 20 第 4.3 节）。
 * 学生只能看/报本人所在班级场次；家长按绑定关系只读已绑定孩子记录，不可代报。
 */
export const ropeStudentSessionItemSchema = z.strictObject({
  id: idSchema,
  studentId: idSchema.nullable(),
  title: z.string().trim().min(1).max(200),
  sessionType: ropeSessionTypeSchema,
  mode: ropeSessionModeSchema,
  status: ropeSessionStatusSchema,
  serverStartAt: timestampSchema.nullable(),
  endedAt: timestampSchema.nullable(),
  myRecord: z
    .strictObject({
      jumps: z.int().min(0).max(10_000_000),
      trips: z.int().min(0).max(10_000_000),
      durationSec: z.int().min(0).max(10_000_000),
    })
    .nullable(),
  canReport: z.boolean(),
});
export type RopeStudentSessionItem = z.infer<
  typeof ropeStudentSessionItemSchema
>;

export const ropeStudentSessionsSchema = z.strictObject({
  items: z.array(ropeStudentSessionItemSchema),
});

export const ropeStudentRecordItemSchema = z.strictObject({
  id: idSchema,
  sessionId: idSchema,
  sessionTitle: z.string().trim().min(1).max(200),
  sessionStatus: ropeSessionStatusSchema,
  jumps: z.int().min(0).max(10_000_000),
  trips: z.int().min(0).max(10_000_000),
  durationSec: z.int().min(0).max(10_000_000),
  rpmAvg: z.int().min(0).max(10_000_000).nullable(),
  rank: z.int().min(1).nullable(),
  recordedAt: timestampSchema,
});
export type RopeStudentRecordItem = z.infer<typeof ropeStudentRecordItemSchema>;

export const ropeStudentRecordsSchema = z.strictObject({
  items: z.array(ropeStudentRecordItemSchema),
  total: z.int().min(0),
  page: z.int().positive(),
  pageSize: z.int().positive().max(100),
});

export const ropeGuardianRecordsSchema = z.strictObject({
  studentIndexId: idSchema,
  studentId: idSchema,
  studentName: z.string().min(1),
  items: z.array(ropeStudentRecordItemSchema),
  total: z.int().min(0),
  page: z.int().positive(),
  pageSize: z.int().positive().max(100),
});
export type RopeGuardianRecords = z.infer<typeof ropeGuardianRecordsSchema>;

export const ropeGuardianRecordsQuerySchema = z.strictObject({
  studentIndexId: idSchema,
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
});
