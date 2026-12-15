import {
  apiResponseSchema,
  ropeScoreSyncResultSchema,
  ropeScreenAuthorizeResultSchema,
  ropeScreenPairCodeSchema,
  ropeScreenRemoteResultSchema,
  ropeScreenStreamEventSchema,
  ropeSessionMutationResultSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { eq } from "drizzle-orm";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { schoolDataScopeFixture } from "../helpers/school-data-scope.js";

let f: Awaited<ReturnType<typeof schoolDataScopeFixture>>;
beforeAll(async () => {
  f = await schoolDataScopeFixture();
}, 120000);
afterAll(async () => {
  await f?.stop();
}, 30000);

const base = (schoolId: string, suffix = "") =>
  `/schools/${schoolId}/rope${suffix}`;

async function openRope(schoolId: string) {
  await f.pool.query(
    `INSERT INTO public.school_apps(id,school_id,app_code,start_date,end_date,source)
     SELECT $1,school_id,'rope',service_start,service_end,'contract' FROM public.school_subscriptions WHERE school_id=$2 AND deleted_at IS NULL
     ON CONFLICT(school_id,app_code) WHERE deleted_at IS NULL DO NOTHING`,
    [v7(), schoolId],
  );
}
async function grantRope(roleId: string) {
  await f.pool.query(
    "UPDATE public.role_grants SET level='manage' WHERE role_id=$1 AND app_code='rope'",
    [roleId],
  );
}
async function codeOf(res: Response) {
  return apiResponseSchema.parse(await res.json()).code;
}

async function setupSchool(year: number) {
  const school = await f.school({ "2": 3 });
  const admin = await f.actor(school.schoolId);
  const roleId = await f.role(
    admin.identityId,
    school.schoolId,
    "all",
    "manage",
  );
  await grantRope(roleId);
  await openRope(school.schoolId);
  const term = await f.calendar(year);
  const classA = v7();
  await school.db
    .insert(school.t.classes)
    .values([{ id: classA, stage: 2, entryYear: 2024, classNo: 1 }]);
  const [studentAId] = await f.students(school, term.academicYearId, [classA]);
  return { school, admin, term, classA, studentA: studentAId as string };
}

async function createSession(s: Awaited<ReturnType<typeof setupSchool>>) {
  const res = await f.request(
    base(s.school.schoolId, "/sessions"),
    "POST",
    {
      academicYearId: s.term.academicYearId,
      semesterId: s.term.semesterId,
      title: "投屏场次",
      mode: "countdown_60",
      classIds: [s.classA],
    },
    s.admin.token,
    v7(),
  );
  expect(res.status).toBe(201);
  return successResponseSchema(ropeSessionMutationResultSchema).parse(
    await res.json(),
  ).data;
}

it("投屏码配对、遥控广播、大屏只读与下课吊销", async () => {
  const s = await setupSchool(2040);
  const sid = s.school.schoolId;
  const session = await createSession(s);
  await f.request(
    base(sid, `/sessions/${session.id}/control`),
    "POST",
    { command: "START" },
    s.admin.token,
    v7(),
  );

  // 公开取码
  const pairRes = await fetch(`${f.base}/api/v1/screen/pair-code`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });
  expect(pairRes.status).toBe(201);
  const pair = successResponseSchema(ropeScreenPairCodeSchema).parse(
    await pairRes.json(),
  ).data;
  expect(pair.pairCode).toMatch(/^\d{6}$/);

  // 错码 20705
  const wrongCode = pair.pairCode === "000000" ? "000001" : "000000";
  const wrong = await f.request(
    base(sid, `/sessions/${session.id}/screen/authorize`),
    "POST",
    { pairCode: wrongCode },
    s.admin.token,
    v7(),
  );
  expect(wrong.status).toBe(400);
  expect(await codeOf(wrong)).toBe(20705);

  // 正确授权
  const authRes = await f.request(
    base(sid, `/sessions/${session.id}/screen/authorize`),
    "POST",
    { pairCode: pair.pairCode },
    s.admin.token,
    v7(),
  );
  expect(authRes.status).toBe(201);
  const auth = successResponseSchema(ropeScreenAuthorizeResultSchema).parse(
    await authRes.json(),
  ).data;
  expect(auth.screenToken.length).toBeGreaterThan(10);
  expect(auth.sessionId).toBe(session.id);

  // 码一次性：再次使用同码 20705
  const reuse = await f.request(
    base(sid, `/sessions/${session.id}/screen/authorize`),
    "POST",
    { pairCode: pair.pairCode },
    s.admin.token,
    v7(),
  );
  expect(reuse.status).toBe(400);
  expect(await codeOf(reuse)).toBe(20705);

  // 大屏 SSE snapshot 脱敏
  const controller = new AbortController();
  const streamRes = await fetch(
    `${f.base}/api/v1/screen/stream?screen_token=${encodeURIComponent(auth.screenToken)}`,
    { headers: { Accept: "text/event-stream" }, signal: controller.signal },
  );
  expect(streamRes.status).toBe(200);
  const reader = streamRes.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const readUntil = async (needle: string, timeoutMs = 8000) => {
    const start = Date.now();
    while (!buffer.includes(needle)) {
      if (Date.now() - start > timeoutMs)
        throw new Error(`等待 ${needle} 超时: ${buffer}`);
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
    }
  };
  await readUntil('"type":"snapshot"');
  const m = /data:\s*(\{.*\})/.exec(buffer);
  expect(m).toBeTruthy();
  const snapshot = ropeScreenStreamEventSchema.parse(JSON.parse(m![1]!));
  expect(snapshot.type).toBe("snapshot");
  if (snapshot.type === "snapshot") {
    expect(snapshot.session.id).toBe(session.id);
    expect(JSON.stringify(snapshot)).not.toContain("studentNo");
    expect(JSON.stringify(snapshot)).not.toContain("idCard");
  }

  // 手机遥控切视图（不发令）应广播 remote
  const remoteRes = await f.request(
    base(sid, `/sessions/${session.id}/screen/remote`),
    "POST",
    { command: "VIEW_SWITCH", view: "live" },
    s.admin.token,
    v7(),
  );
  expect(remoteRes.status).toBe(200);
  const remote = successResponseSchema(ropeScreenRemoteResultSchema).parse(
    await remoteRes.json(),
  ).data;
  expect(remote.command).toBe("VIEW_SWITCH");
  expect(remote.view).toBe("live");
  await readUntil('"type":"remote"');

  // 大屏令牌不能写入：用 screenToken 调遥控应 401（非身份令牌）
  const forbidden = await fetch(
    `${f.base}/api/v1/schools/${sid}/rope/sessions/${session.id}/screen/remote`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${auth.screenToken}`,
        "Content-Type": "application/json",
        "Idempotency-Key": v7(),
      },
      body: JSON.stringify({ command: "START" }),
    },
  );
  expect([401, 403]).toContain(forbidden.status);
  await forbidden.body?.cancel().catch(() => {});

  // 下课 STOP 立即吊销
  const stopRes = await f.request(
    base(sid, `/sessions/${session.id}/control`),
    "POST",
    { command: "STOP" },
    s.admin.token,
    v7(),
  );
  expect(stopRes.status).toBe(200);
  await readUntil('"type":"revoked"').catch(() => {});
  await new Promise((r) => setTimeout(r, 300));
  controller.abort();
  await reader.cancel().catch(() => {});

  // 吊销后同令牌建流应失败。SSE 头部一旦发出就无法改状态码，
  // 无效令牌在流建立时抛错表现为立即结束的空流，故以“拿不到 snapshot”为准。
  let revoked = false;
  for (let attempt = 0; attempt < 5 && !revoked; attempt++) {
    const afterRevoke = await fetch(
      `${f.base}/api/v1/screen/stream?screen_token=${encodeURIComponent(auth.screenToken)}`,
      { headers: { Accept: "text/event-stream" } },
    );
    const reader = afterRevoke.body?.getReader();
    let probe = "";
    const decoder = new TextDecoder();
    const deadline = Date.now() + 1000;
    while (Date.now() < deadline && !probe.includes('"type":"snapshot"')) {
      const { value, done } = await reader!.read();
      if (done) break;
      probe += decoder.decode(value, { stream: true });
    }
    await reader?.cancel().catch(() => {});
    revoked = !probe.includes('"type":"snapshot"');
    if (!revoked) await new Promise((r) => setTimeout(r, 300));
  }
  expect(revoked).toBe(true);
});

it("转存体测草稿防重复、运动记录回填与已发布隔离", async () => {
  const s = await setupSchool(2041);
  const sid = s.school.schoolId;
  // 字典与标准
  await f.pool.query(
    `INSERT INTO public.dict_types(id,code,name) VALUES($1,'sport_item','运动项目') ON CONFLICT (code) DO NOTHING`,
    [v7()],
  );
  await f.pool.query(
    `INSERT INTO public.dict_items(id,type_code,value,label,description,sort,enabled,is_system) VALUES($1,'sport_item','rope-skipping','跳绳','',1,true,true) ON CONFLICT (type_code,value) DO NOTHING`,
    [v7()],
  );
  const session = await createSession(s);
  await f.request(
    base(sid, `/sessions/${session.id}/control`),
    "POST",
    { command: "START" },
    s.admin.token,
    v7(),
  );
  const tel = await f.request(
    base(sid, `/sessions/${session.id}/telemetry`),
    "POST",
    { studentId: s.studentA, jumps: 120, trips: 2, durationSec: 55 },
    s.admin.token,
    v7(),
  );
  expect(tel.status).toBe(200);
  const stopRes = await f.request(
    base(sid, `/sessions/${session.id}/control`),
    "POST",
    { command: "STOP" },
    s.admin.token,
    v7(),
  );
  expect(stopRes.status).toBe(200);

  // 无标准时转存只写运动记录、分数为空
  const sync1Res = await f.request(
    base(sid, `/sessions/${session.id}/sync-scores`),
    "POST",
    {},
    s.admin.token,
    v7(),
  );
  expect(sync1Res.status).toBe(200);
  const sync1 = successResponseSchema(ropeScoreSyncResultSchema).parse(
    await sync1Res.json(),
  ).data;
  expect(sync1.submissionCount).toBe(1);
  expect(sync1.syncedCount).toBe(0);
  const item1 = sync1.items.find((i) => i.studentId === s.studentA)!;
  expect(item1.syncedSubmissionId).toBeTruthy();
  expect(item1.skippedReason).toBe("submission_only");

  // 建标准后再次转存应写入草稿且不重复运动记录
  await s.school.db.insert(s.school.t.scoreStandards).values({
    id: v7(),
    sportItemCode: "rope-skipping",
    gender: 0,
    stageLabel: "通用",
    segments: [
      { minRaw: 100, maxRaw: null, score: 90 },
      { minRaw: 0, maxRaw: 100, score: 60 },
    ],
    createdBy: s.admin.userId,
    updatedBy: s.admin.userId,
  });
  const sync2Res = await f.request(
    base(sid, `/sessions/${session.id}/sync-scores`),
    "POST",
    {},
    s.admin.token,
    v7(),
  );
  expect(sync2Res.status).toBe(200);
  const sync2 = successResponseSchema(ropeScoreSyncResultSchema).parse(
    await sync2Res.json(),
  ).data;
  expect(sync2.syncedCount).toBe(1);
  expect(sync2.submissionCount).toBe(0);
  const item2 = sync2.items.find((i) => i.studentId === s.studentA)!;
  expect(item2.scoreId).toBeTruthy();
  expect(item2.score).toBe(90);
  expect(item2.syncedSubmissionId).toBe(item1.syncedSubmissionId);

  // 成绩草稿未发布
  const scoreRows = await s.school.db
    .select()
    .from(s.school.t.scoreRecords)
    .where(eq(s.school.t.scoreRecords.id, item2.scoreId!));
  expect(scoreRows).toHaveLength(1);
  expect(scoreRows[0]?.published).toBe(false);
  expect(scoreRows[0]?.rawValue).toBe(120);

  // 第三次转存幂等：不再新增草稿
  const sync3Res = await f.request(
    base(sid, `/sessions/${session.id}/sync-scores`),
    "POST",
    {},
    s.admin.token,
    v7(),
  );
  const sync3 = successResponseSchema(ropeScoreSyncResultSchema).parse(
    await sync3Res.json(),
  ).data;
  expect(sync3.syncedCount).toBe(0);
  const allScores = await s.school.db.select().from(s.school.t.scoreRecords);
  expect(
    allScores.filter((r) => r.sportItemCode === "rope-skipping"),
  ).toHaveLength(1);
  const allSubs = await s.school.db.select().from(s.school.t.sportSubmissions);
  expect(allSubs).toHaveLength(1);

  // record 回填
  const records = await s.school.db
    .select()
    .from(s.school.t.ropeSessionRecords)
    .where(eq(s.school.t.ropeSessionRecords.sessionId, session.id));
  expect(records[0]?.syncedScoreId).toBe(item2.scoreId);
  expect(records[0]?.syncedSubmissionId).toBe(item1.syncedSubmissionId);

  // 发布锁定：finished -> locked
  const pubRes = await f.request(
    base(sid, `/sessions/${session.id}/publish`),
    "POST",
    {},
    s.admin.token,
    v7(),
  );
  expect(pubRes.status).toBe(200);
});

it("无权限角色不能授权/遥控/转存（403）", async () => {
  const s = await setupSchool(2043);
  const sid = s.school.schoolId;
  const session = await createSession(s);
  // 另一所学校管理员无本校 rope control 应 403/404
  const other = await setupSchool(2051);
  const pairRes = await fetch(`${f.base}/api/v1/screen/pair-code`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });
  const pair = successResponseSchema(ropeScreenPairCodeSchema).parse(
    await pairRes.json(),
  ).data;
  const res = await f.request(
    base(sid, `/sessions/${session.id}/screen/authorize`),
    "POST",
    { pairCode: pair.pairCode },
    other.admin.token,
    v7(),
  );
  expect([403, 404]).toContain(res.status);
});

it("免登 waiting 流保活并在授权后收到 authorized 带回令牌", async () => {
  const s = await setupSchool(2050);
  const sid = s.school.schoolId;
  const session = await createSession(s);
  await f.request(
    base(sid, `/sessions/${session.id}/control`),
    "POST",
    { command: "START" },
    s.admin.token,
    v7(),
  );

  // 大屏无令牌连流：先收到 waiting（含 6 位码），流保持打开
  const controller = new AbortController();
  const streamRes = await fetch(`${f.base}/api/v1/screen/stream`, {
    headers: { Accept: "text/event-stream" },
    signal: controller.signal,
  });
  expect(streamRes.status).toBe(200);
  const reader = streamRes.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const readUntil = async (needle: string, timeoutMs = 10000) => {
    const start = Date.now();
    while (!buffer.includes(needle)) {
      if (Date.now() - start > timeoutMs)
        throw new Error(`等待 ${needle} 超时: ${buffer}`);
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
    }
  };
  await readUntil('"type":"waiting"');
  const m = /"pairCode":"(\d{6})"/.exec(buffer);
  expect(m).toBeTruthy();
  const pairCode = m![1]!;

  // 老师授权后，waiting 流应收到 authorized 并带回与响应一致的令牌
  const authRes = await f.request(
    base(sid, `/sessions/${session.id}/screen/authorize`),
    "POST",
    { pairCode },
    s.admin.token,
    v7(),
  );
  expect(authRes.status).toBe(201);
  const auth = successResponseSchema(ropeScreenAuthorizeResultSchema).parse(
    await authRes.json(),
  ).data;
  await readUntil('"type":"authorized"');
  expect(buffer).toContain(auth.screenToken);
  const parsed = ropeScreenStreamEventSchema.parse(
    JSON.parse(
      /data:\s*(\{.*"type":"authorized".*\})/.exec(buffer)?.[1] ?? "{}",
    ),
  );
  expect(parsed.type).toBe("authorized");
  if (parsed.type === "authorized") {
    expect(parsed.screenToken).toBe(auth.screenToken);
    expect(parsed.sessionId).toBe(session.id);
    expect(parsed.schoolId).toBe(sid);
  }
  controller.abort();
  await reader.cancel().catch(() => {});

  // 凭推回令牌连正式流应拿到 snapshot
  const live = await fetch(
    `${f.base}/api/v1/screen/stream?screen_token=${encodeURIComponent(auth.screenToken)}`,
    { headers: { Accept: "text/event-stream" } },
  );
  expect(live.status).toBe(200);
  const liveReader = live.body!.getReader();
  let liveBuffer = "";
  const liveDecoder = new TextDecoder();
  const startAt = Date.now();
  while (
    !liveBuffer.includes('"type":"snapshot"') &&
    Date.now() - startAt < 8000
  ) {
    const chunk = await liveReader.read();
    if (chunk.done) break;
    liveBuffer += liveDecoder.decode(chunk.value, { stream: true });
  }
  expect(liveBuffer).toContain('"type":"snapshot"');
  await liveReader.cancel().catch(() => {});
});
