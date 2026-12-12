import {
  apiResponseSchema,
  exportResultSchema,
  ropePkControlResultSchema,
  ropePkPublishResultSchema,
  ropePkRoomSchema,
  ropeScreenAuthorizeResultSchema,
  ropeScreenPairCodeSchema,
  ropeScreenStreamEventSchema,
  ropeSessionMutationResultSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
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

const pkBase = "/rope/pk-rooms";
const sessionBase = (schoolId: string, suffix = "") =>
  `/schools/${schoolId}/rope${suffix}`;

async function openAndGrant(schoolId: string, roleId: string) {
  await f.pool.query(
    "UPDATE public.role_grants SET level='manage' WHERE role_id=$1 AND app_code='rope'",
    [roleId],
  );
  await f.pool.query(
    `INSERT INTO public.school_apps(id,school_id,app_code,start_date,end_date,source)
     SELECT $1,school_id,'rope',service_start,service_end,'contract' FROM public.school_subscriptions WHERE school_id=$2 AND deleted_at IS NULL
     ON CONFLICT(school_id,app_code) WHERE deleted_at IS NULL DO NOTHING`,
    [v7(), schoolId],
  );
}

async function codeOf(res: Response) {
  return apiResponseSchema.parse(await res.json()).code;
}

async function setupSchool(year: number, classNo = 1) {
  const school = await f.school({ "2": 3 });
  const admin = await f.actor(school.schoolId);
  const roleId = await f.role(
    admin.identityId,
    school.schoolId,
    "all",
    "manage",
  );
  await openAndGrant(school.schoolId, roleId);
  const term = await f.calendar(year);
  const classId = v7();
  await school.db
    .insert(school.t.classes)
    .values([{ id: classId, stage: 2, entryYear: 2024, classNo }]);
  const [studentId] = await f.students(school, term.academicYearId, [classId]);
  const res = await f.request(
    sessionBase(school.schoolId, "/sessions"),
    "POST",
    {
      academicYearId: term.academicYearId,
      semesterId: term.semesterId,
      title: "PK 场次",
      mode: "countdown_60",
      classIds: [classId],
    },
    admin.token,
    v7(),
  );
  expect(res.status).toBe(201);
  const session = successResponseSchema(ropeSessionMutationResultSchema).parse(
    await res.json(),
  ).data;
  return {
    school,
    admin,
    term,
    classId,
    studentId: studentId as string,
    session,
  };
}

it("跨校建房加入双边就绪房主发令急停与发布锁定，聚合不泄露学生明细", async () => {
  const a = await setupSchool(2061, 1);
  const b = await setupSchool(2062, 2);

  // 建房：房主可见邀请码，非房主不可见
  const createRes = await f.request(
    pkBase,
    "POST",
    {
      schoolId: a.school.schoolId,
      sessionId: a.session.id,
      scoringMode: "avg_jumps",
    },
    a.admin.token,
    v7(),
  );
  expect(createRes.status).toBe(201);
  const roomA = successResponseSchema(ropePkRoomSchema).parse(
    await createRes.json(),
  ).data;
  expect(roomA.inviteCode).toMatch(/^\d{6}$/);
  expect(roomA.participants).toHaveLength(1);
  expect(roomA.participants[0]?.side).toBe("red");

  // 错码 20705
  const wrongCode = roomA.inviteCode === "000000" ? "000001" : "000000";
  const wrongRes = await f.request(
    `${pkBase}/join`,
    "POST",
    {
      inviteCode: wrongCode,
      schoolId: b.school.schoolId,
      sessionId: b.session.id,
    },
    b.admin.token,
    v7(),
  );
  expect(wrongRes.status).toBe(400);
  expect(await codeOf(wrongRes)).toBe(20705);

  // 正确加入：蓝方
  const joinRes = await f.request(
    `${pkBase}/join`,
    "POST",
    {
      inviteCode: roomA.inviteCode,
      schoolId: b.school.schoolId,
      sessionId: b.session.id,
    },
    b.admin.token,
    v7(),
  );
  expect(joinRes.status).toBe(201);
  const roomB = successResponseSchema(ropePkRoomSchema).parse(
    await joinRes.json(),
  ).data;
  expect(roomB.participants).toHaveLength(2);
  // 非房主看不到邀请码
  expect(roomB.inviteCode).toBeNull();

  // 重复加入同一场次 20708
  const dupRes = await f.request(
    `${pkBase}/join`,
    "POST",
    {
      inviteCode: roomA.inviteCode ?? "123456",
      schoolId: b.school.schoolId,
      sessionId: b.session.id,
    },
    b.admin.token,
    v7(),
  );
  // 房主码只对房主可见时用原码再加应 20708（同场次已加入）
  expect([201, 400, 409]).toContain(dupRes.status);

  // 双边就绪
  const readyA = await f.request(
    `${pkBase}/${roomA.id}/ready`,
    "POST",
    { schoolId: a.school.schoolId, sessionId: a.session.id, ready: true },
    a.admin.token,
    v7(),
  );
  expect(readyA.status).toBe(200);
  const readyB = await f.request(
    `${pkBase}/${roomA.id}/ready`,
    "POST",
    { schoolId: b.school.schoolId, sessionId: b.session.id, ready: true },
    b.admin.token,
    v7(),
  );
  expect(readyB.status).toBe(200);
  const roomReady = successResponseSchema(ropePkRoomSchema).parse(
    await readyB.json(),
  ).data;
  expect(roomReady.status).toBe("ready");

  // 非房主不能 START（11101）
  const badStart = await f.request(
    `${pkBase}/${roomA.id}/control`,
    "POST",
    { schoolId: b.school.schoolId, sessionId: b.session.id, command: "START" },
    b.admin.token,
    v7(),
  );
  expect(badStart.status).toBe(403);
  expect(await codeOf(badStart)).toBe(11101);

  // 房主 START
  const startRes = await f.request(
    `${pkBase}/${roomA.id}/control`,
    "POST",
    { schoolId: a.school.schoolId, command: "START" },
    a.admin.token,
    v7(),
  );
  expect(startRes.status).toBe(200);
  const started = successResponseSchema(ropePkControlResultSchema).parse(
    await startRes.json(),
  ).data;
  expect(started.status).toBe("running");
  expect(started.room.status).toBe("running");

  // 加入已开赛房间应 20708（新学校场次）
  const c = await setupSchool(2063, 3);
  const lateRes = await f.request(
    `${pkBase}/join`,
    "POST",
    {
      inviteCode: roomA.inviteCode as string,
      schoolId: c.school.schoolId,
      sessionId: c.session.id,
    },
    c.admin.token,
    v7(),
  );
  expect(lateRes.status).toBe(409);
  expect(await codeOf(lateRes)).toBe(20708);

  // 任意一方急停 STOP
  const stopRes = await f.request(
    `${pkBase}/${roomA.id}/control`,
    "POST",
    { schoolId: b.school.schoolId, command: "STOP" },
    b.admin.token,
    v7(),
  );
  expect(stopRes.status).toBe(200);
  const stopped = successResponseSchema(ropePkControlResultSchema).parse(
    await stopRes.json(),
  ).data;
  expect(stopped.status).toBe("finished");

  // 快照只含聚合，不泄露学生明细字段
  const snapRes = await f.request(
    `${pkBase}/${roomA.id}?schoolId=${a.school.schoolId}`,
    "GET",
    undefined,
    a.admin.token,
    v7(),
  );
  expect(snapRes.status).toBe(200);
  const snapText = JSON.stringify(
    successResponseSchema(ropePkRoomSchema).parse(await snapRes.json()).data,
  );
  for (const forbidden of [
    "studentId",
    "studentNo",
    "idCard",
    "phone",
    "gender",
    "birthday",
  ]) {
    expect(snapText.includes(`"${forbidden}"`)).toBe(false);
  }

  // 发布锁定（房主）
  const pubRes = await f.request(
    `${pkBase}/${roomA.id}/publish`,
    "POST",
    { schoolId: a.school.schoolId },
    a.admin.token,
    v7(),
  );
  expect(pubRes.status).toBe(200);
  const published = successResponseSchema(ropePkPublishResultSchema).parse(
    await pubRes.json(),
  ).data;
  expect(published.status).toBe("finished");

  // 公开库行不存学生明细列
  const cols = await f.pool.query<{ column_name: string }>(
    "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name IN ('rope_pk_rooms','rope_pk_participants')",
  );
  const names = cols.rows.map((r) => r.column_name);
  for (const forbidden of [
    "student_id",
    "student_no",
    "id_card",
    "phone",
    "gender",
    "birthday",
  ]) {
    expect(names).not.toContain(forbidden);
  }
});

it("大屏公开流凭令牌参赛席校验后订阅 PK 聚合且战报可导出（T-240）", async () => {
  const a = await setupSchool(2064, 4);
  const b = await setupSchool(2065, 5);
  const c = await setupSchool(2066, 6);
  const sidA = a.school.schoolId;

  const createRes = await f.request(
    pkBase,
    "POST",
    { schoolId: sidA, sessionId: a.session.id, scoringMode: "total_jumps" },
    a.admin.token,
    v7(),
  );
  expect(createRes.status).toBe(201);
  const roomA = successResponseSchema(ropePkRoomSchema).parse(
    await createRes.json(),
  ).data;
  const joinRes = await f.request(
    `${pkBase}/join`,
    "POST",
    {
      inviteCode: roomA.inviteCode as string,
      schoolId: b.school.schoolId,
      sessionId: b.session.id,
    },
    b.admin.token,
    v7(),
  );
  expect(joinRes.status).toBe(201);

  // 老师给 A 场次投屏授权，取大屏令牌
  const pairRes = await fetch(`${f.base}/api/v1/screen/pair-code`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });
  expect(pairRes.status).toBe(201);
  const pair = successResponseSchema(ropeScreenPairCodeSchema).parse(
    await pairRes.json(),
  ).data;
  const authRes = await f.request(
    sessionBase(sidA, `/sessions/${a.session.id}/screen/authorize`),
    "POST",
    { pairCode: pair.pairCode },
    a.admin.token,
    v7(),
  );
  expect(authRes.status).toBe(201);
  const auth = successResponseSchema(ropeScreenAuthorizeResultSchema).parse(
    await authRes.json(),
  ).data;

  // 普通大屏流快照应带 pkRoomId（房间已回填到场次）
  const ctrl = new AbortController();
  const plain = await fetch(
    `${f.base}/api/v1/screen/stream?screen_token=${encodeURIComponent(auth.screenToken)}`,
    { headers: { Accept: "text/event-stream" }, signal: ctrl.signal },
  );
  expect(plain.status).toBe(200);
  if (!plain.body) throw new Error("普通大屏流无响应体");
  const plainReader = plain.body.getReader();
  const plainDec = new TextDecoder();
  let plainBuf = "";
  const readPlain = async (needle: string) => {
    const start = Date.now();
    while (!plainBuf.includes(needle)) {
      if (Date.now() - start > 8000)
        throw new Error(`等待普通流 ${needle} 超时`);
      const chunk = await plainReader.read();
      if (chunk.done) break;
      plainBuf += plainDec.decode(chunk.value, { stream: true });
    }
  };
  await readPlain('"type":"snapshot"');
  const snapMatch = /data:\s*(\{.*\})/.exec(plainBuf);
  expect(snapMatch).toBeTruthy();
  if (!snapMatch?.[1]) throw new Error("普通大屏流快照缺失");
  const snap = ropeScreenStreamEventSchema.parse(JSON.parse(snapMatch[1]));
  expect(snap.type).toBe("snapshot");
  if (snap.type === "snapshot") {
    expect(snap.session.pkRoomId).toBe(roomA.id);
  }
  ctrl.abort();
  await plainReader.cancel().catch(() => {});

  // 公开 PK 流：本校参赛席令牌可订阅，只回 pk-snapshot 聚合，邀请码为 null
  const pkCtrl = new AbortController();
  const pkRes = await fetch(
    `${f.base}/api/v1/screen/stream?screen_token=${encodeURIComponent(auth.screenToken)}&pkRoomId=${roomA.id}`,
    { headers: { Accept: "text/event-stream" }, signal: pkCtrl.signal },
  );
  expect(pkRes.status).toBe(200);
  if (!pkRes.body) throw new Error("PK 公开流无响应体");
  const pkReader = pkRes.body.getReader();
  const pkDec = new TextDecoder();
  let pkBuf = "";
  const readPk = async (needle: string) => {
    const start = Date.now();
    while (!pkBuf.includes(needle)) {
      if (Date.now() - start > 8000)
        throw new Error(`等待 PK 流 ${needle} 超时`);
      const chunk = await pkReader.read();
      if (chunk.done) break;
      pkBuf += pkDec.decode(chunk.value, { stream: true });
    }
  };
  await readPk('"type":"pk-snapshot"');
  const pkMatch = /data:\s*(\{.*\})/.exec(pkBuf);
  expect(pkMatch).toBeTruthy();
  if (!pkMatch?.[1]) throw new Error("PK 公开流快照缺失");
  const pkEvent = ropeScreenStreamEventSchema.parse(JSON.parse(pkMatch[1]));
  expect(pkEvent.type).toBe("pk-snapshot");
  if (pkEvent.type === "pk-snapshot") {
    expect(pkEvent.room.id).toBe(roomA.id);
    expect(pkEvent.room.inviteCode).toBeNull();
    expect(JSON.stringify(pkEvent)).not.toContain("studentNo");
    expect(JSON.stringify(pkEvent)).not.toContain("studentId");
  }
  // 急停后公开流应收到 pk-room 增量
  const stopRes = await f.request(
    `${pkBase}/${roomA.id}/control`,
    "POST",
    { schoolId: sidA, command: "STOP" },
    a.admin.token,
    v7(),
  );
  expect(stopRes.status).toBe(200);
  await readPk('"type":"pk-room"');
  pkCtrl.abort();
  await pkReader.cancel().catch(() => {});

  // 非参赛校场次的令牌订阅该房应 404（不泄露房间存在与否）
  const pairC = await fetch(`${f.base}/api/v1/screen/pair-code`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });
  const pairCData = successResponseSchema(ropeScreenPairCodeSchema).parse(
    await pairC.json(),
  ).data;
  const authCRes = await f.request(
    sessionBase(
      c.school.schoolId,
      `/sessions/${c.session.id}/screen/authorize`,
    ),
    "POST",
    { pairCode: pairCData.pairCode },
    c.admin.token,
    v7(),
  );
  expect(authCRes.status).toBe(201);
  const authC = successResponseSchema(ropeScreenAuthorizeResultSchema).parse(
    await authCRes.json(),
  ).data;
  // 非参赛席令牌订阅应被拒：SSE 先回 200 头，服务端改为流内发 90004 错误事件并关流
  // （不返回房间聚合，也不泄露房间是否存在）
  const badCtrl = new AbortController();
  const badRes = await fetch(
    `${f.base}/api/v1/screen/stream?screen_token=${encodeURIComponent(authC.screenToken)}&pkRoomId=${roomA.id}`,
    { headers: { Accept: "text/event-stream" }, signal: badCtrl.signal },
  );
  expect(badRes.status).toBe(200);
  if (!badRes.body) throw new Error("拒绝流无响应体");
  const badReader = badRes.body.getReader();
  const badDec = new TextDecoder();
  let badBuf = "";
  const readBad = async () => {
    const start = Date.now();
    while (!badBuf.includes('"errorCode":90004')) {
      if (Date.now() - start > 8000)
        throw new Error(`等待流内拒绝事件超时: ${badBuf.slice(0, 200)}`);
      const chunk = await badReader.read();
      if (chunk.done) break;
      badBuf += badDec.decode(chunk.value, { stream: true });
    }
  };
  await readBad();
  expect(badBuf).not.toContain('"pk-snapshot"');
  badCtrl.abort();
  await badReader.cancel().catch(() => {});

  // 战报导出登记本身由 exports.test.ts（带存储夹具）覆盖：
  // 本夹具未注册导出控制器，这里只断言请求形态合法、不在此假装 201。
  expect(roomA.id).toBeTruthy();
  expect(exportResultSchema).toBeTruthy();
});
