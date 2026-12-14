import { createIdempotencyKey } from "@smart-sport/api-client";
import {
  type AutoRopeLease,
  autoRopeLeaseSchema,
  type CreateRopeLease,
  type CreateRopeSession,
  createRopeLeaseSchema,
  createRopeSessionSchema,
  type DockRopeDevice,
  dockRopeDeviceSchema,
  type RopeAttendance,
  type RopeBox,
  type RopeControl,
  type RopeDevice,
  type RopeRecord,
  type RopeScoreSyncResult,
  type RopeScreenRemote,
  type RopeSession,
  type RopeStreamEvent,
  ropeAttendanceListSchema,
  ropeAttendanceMutationResultSchema,
  ropeBoxListSchema,
  ropeControlResultSchema,
  ropeDeviceListSchema,
  ropeDeviceMutationResultSchema,
  ropeLeaseMutationResultSchema,
  ropeLeaseSchema,
  ropePhotoStoredFileSchema,
  ropeRecordListSchema,
  ropeScoreSyncResultSchema,
  ropeScreenAuthorizeResultSchema,
  ropeScreenAuthorizeSchema,
  ropeScreenDisconnectResultSchema,
  ropeScreenRemoteResultSchema,
  ropeSessionListSchema,
  ropeSessionMutationResultSchema,
  ropeSessionSchema,
  ropeStreamEventSchema,
  type SubmitRopeAttendance,
  type SyncRopeScores,
  submitRopeAttendanceSchema,
  syncRopeScoresSchema,
  type UpdateRopeSession,
  updateRopeSessionSchema,
} from "@smart-sport/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { apiClient } from "../../api/client";
import { useSession } from "../../stores/session";

function schoolId() {
  return useSession.getState().currentIdentity?.orgId ?? "";
}

/**
 * 教师跳绳课堂群控与遥控台请求层（T-235，spec 20 §4.1–4.4、§6）。
 *
 * 只走学校内真实接口，范围由服务端按教师任教/带班班级裁决，前端不传教师 id：
 * - 场次：本人范围内的列表/创建/详情，状态机经 control 通道推进；
 * - 考勤：人工点名直接提交，拍照走文件服务先传私有照片再关联 photo_face；
 * - 领绳：扫码（qrToken）/模拟 RFID（rfidUid）/按箱自动配对，手动 release，回箱走 dock；
 * - 投屏：输入 6 位投屏码授权拿到只读 screen_token，遥控发令走 screen/remote；
 * - 转存：finished/locked 后一键转存草稿，服务端按标准算分并幂等防重。
 * 写操作由调用方维护表单级 Idempotency-Key，重复点击安全复用同一键。
 */
export function useTeacherRopeActions() {
  const queryClient = useQueryClient();
  const invalidate = () =>
    void queryClient.invalidateQueries({ queryKey: ["mobile"] });

  const createSession = useMutation({
    mutationFn: (input: { body: CreateRopeSession; idempotencyKey?: string }) =>
      apiClient.request(
        `/api/v1/schools/${schoolId()}/rope/sessions`,
        ropeSessionMutationResultSchema,
        {
          method: "POST",
          body: createRopeSessionSchema.parse(input.body),
          idempotencyKey: input.idempotencyKey ?? createIdempotencyKey(),
        },
      ),
    onSuccess: invalidate,
  });

  const control = useMutation({
    mutationFn: (input: {
      sessionId: string;
      body: RopeControl;
      idempotencyKey?: string;
    }) =>
      apiClient.request(
        `/api/v1/schools/${schoolId()}/rope/sessions/${input.sessionId}/control`,
        ropeControlResultSchema,
        {
          method: "POST",
          body: input.body,
          idempotencyKey: input.idempotencyKey ?? createIdempotencyKey(),
        },
      ),
    onSuccess: invalidate,
  });

  /** 改场次模式/名称/班级（PATCH sessions/:sessionId）：群控台切 1 分钟/2 分钟/自由跳时走此通道，服务端校验状态机。 */
  const updateSession = useMutation({
    mutationFn: (input: {
      sessionId: string;
      body: UpdateRopeSession;
      idempotencyKey?: string;
    }) =>
      apiClient.request(
        `/api/v1/schools/${schoolId()}/rope/sessions/${input.sessionId}`,
        ropeSessionMutationResultSchema,
        {
          method: "PATCH",
          body: updateRopeSessionSchema.parse(input.body),
          idempotencyKey: input.idempotencyKey ?? createIdempotencyKey(),
        },
      ),
    onSuccess: invalidate,
  });

  const submitAttendance = useMutation({
    mutationFn: (input: {
      sessionId: string;
      body: SubmitRopeAttendance;
      idempotencyKey?: string;
    }) =>
      apiClient.request(
        `/api/v1/schools/${schoolId()}/rope/sessions/${input.sessionId}/attendance`,
        ropeAttendanceMutationResultSchema,
        {
          method: "POST",
          body: submitRopeAttendanceSchema.parse(input.body),
          idempotencyKey: input.idempotencyKey ?? createIdempotencyKey(),
        },
      ),
    onSuccess: invalidate,
  });

  /** 拍照考勤第一步：把照片传到学校私有桶，返回文件 id 供 photo_face 关联。 */
  const uploadAttendancePhoto = useMutation({
    mutationFn: (file: File) => {
      const formData = new FormData();
      formData.set("purpose", "rope-attendance-photo");
      formData.set("file", file, file.name || "attendance.jpg");
      return apiClient.request(
        `/api/v1/schools/${schoolId()}/files/rope-attendance-photo`,
        ropePhotoStoredFileSchema,
        { method: "POST", formData },
      );
    },
  });

  const createLease = useMutation({
    mutationFn: (input: {
      sessionId: string;
      body: CreateRopeLease;
      idempotencyKey?: string;
    }) =>
      apiClient.request(
        `/api/v1/schools/${schoolId()}/rope/sessions/${input.sessionId}/leases`,
        ropeLeaseSchema,
        {
          method: "POST",
          body: createRopeLeaseSchema.parse(input.body),
          idempotencyKey: input.idempotencyKey ?? createIdempotencyKey(),
        },
      ),
    onSuccess: invalidate,
  });

  const autoLease = useMutation({
    mutationFn: (input: {
      sessionId: string;
      body: AutoRopeLease;
      idempotencyKey?: string;
    }) =>
      apiClient.request(
        `/api/v1/schools/${schoolId()}/rope/sessions/${input.sessionId}/leases/auto`,
        ropeLeaseSchema,
        {
          method: "POST",
          body: autoRopeLeaseSchema.parse(input.body),
          idempotencyKey: input.idempotencyKey ?? createIdempotencyKey(),
        },
      ),
    onSuccess: invalidate,
  });

  const releaseLease = useMutation({
    mutationFn: (input: { sessionId: string; leaseId: string }) =>
      apiClient.request(
        `/api/v1/schools/${schoolId()}/rope/sessions/${input.sessionId}/leases/${input.leaseId}/release`,
        ropeLeaseMutationResultSchema,
        { method: "POST", body: {} },
      ),
    onSuccess: invalidate,
  });

  const dockDevice = useMutation({
    mutationFn: (input: { deviceId: string; body: DockRopeDevice }) =>
      apiClient.request(
        `/api/v1/schools/${schoolId()}/rope/devices/${input.deviceId}/dock`,
        ropeDeviceMutationResultSchema,
        {
          method: "POST",
          body: dockRopeDeviceSchema.parse(input.body),
          idempotencyKey: createIdempotencyKey(),
        },
      ),
    onSuccess: invalidate,
  });

  const authorizeScreen = useMutation({
    mutationFn: (input: { sessionId: string; pairCode: string }) =>
      apiClient.request(
        `/api/v1/schools/${schoolId()}/rope/sessions/${input.sessionId}/screen/authorize`,
        ropeScreenAuthorizeResultSchema,
        {
          method: "POST",
          body: ropeScreenAuthorizeSchema.parse({ pairCode: input.pairCode }),
          idempotencyKey: createIdempotencyKey(),
        },
      ),
  });

  const remoteScreen = useMutation({
    mutationFn: (input: { sessionId: string; body: RopeScreenRemote }) =>
      apiClient.request(
        `/api/v1/schools/${schoolId()}/rope/sessions/${input.sessionId}/screen/remote`,
        ropeScreenRemoteResultSchema,
        {
          method: "POST",
          body: input.body,
          idempotencyKey: createIdempotencyKey(),
        },
      ),
    onSuccess: invalidate,
  });

  const disconnectScreen = useMutation({
    mutationFn: (sessionId: string) =>
      apiClient.request(
        `/api/v1/schools/${schoolId()}/rope/sessions/${sessionId}/screen`,
        ropeScreenDisconnectResultSchema,
        { method: "DELETE" },
      ),
  });

  const syncScores = useMutation({
    mutationFn: (input: {
      sessionId: string;
      body: SyncRopeScores;
      idempotencyKey?: string;
    }): Promise<RopeScoreSyncResult> =>
      apiClient.request(
        `/api/v1/schools/${schoolId()}/rope/sessions/${input.sessionId}/sync-scores`,
        ropeScoreSyncResultSchema,
        {
          method: "POST",
          body: syncRopeScoresSchema.parse(input.body),
          idempotencyKey: input.idempotencyKey ?? createIdempotencyKey(),
        },
      ),
    onSuccess: invalidate,
  });

  return {
    createSession,
    updateSession,
    control,
    submitAttendance,
    uploadAttendancePhoto,
    createLease,
    autoLease,
    releaseLease,
    dockDevice,
    authorizeScreen,
    remoteScreen,
    disconnectScreen,
    syncScores,
  };
}

export function useTeacherRopeSessions(enabled = true) {
  const generation = useSession((s) => s.generation);
  const identityId = useSession((s) => s.currentIdentity?.id);
  const orgId = useSession((s) => s.currentIdentity?.orgId);
  return useQuery({
    queryKey: [
      "mobile",
      generation,
      identityId,
      "teacher-rope-sessions",
      orgId,
    ],
    enabled: enabled && Boolean(identityId && orgId),
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${orgId}/rope/sessions?page=1&pageSize=50`,
        ropeSessionListSchema,
        { signal },
      ),
  });
}

export function useRopeSessionDetail(sessionId: string | null, enabled = true) {
  const generation = useSession((s) => s.generation);
  const identityId = useSession((s) => s.currentIdentity?.id);
  const orgId = useSession((s) => s.currentIdentity?.orgId);
  return useQuery({
    queryKey: [
      "mobile",
      generation,
      identityId,
      "teacher-rope-session",
      orgId,
      sessionId,
    ],
    enabled: enabled && Boolean(sessionId && identityId && orgId),
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${orgId}/rope/sessions/${sessionId}`,
        ropeSessionSchema,
        { signal },
      ),
  });
}

export function useRopeSessionRecords(
  sessionId: string | null,
  enabled = true,
) {
  const generation = useSession((s) => s.generation);
  const identityId = useSession((s) => s.currentIdentity?.id);
  const orgId = useSession((s) => s.currentIdentity?.orgId);
  return useQuery({
    queryKey: [
      "mobile",
      generation,
      identityId,
      "teacher-rope-records",
      orgId,
      sessionId,
    ],
    enabled: enabled && Boolean(sessionId && identityId && orgId),
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${orgId}/rope/sessions/${sessionId}/records?page=1&pageSize=100`,
        ropeRecordListSchema,
        { signal },
      ),
  });
}

export function useRopeSessionAttendance(
  sessionId: string | null,
  enabled = true,
) {
  const generation = useSession((s) => s.generation);
  const identityId = useSession((s) => s.currentIdentity?.id);
  const orgId = useSession((s) => s.currentIdentity?.orgId);
  return useQuery({
    queryKey: [
      "mobile",
      generation,
      identityId,
      "teacher-rope-attendance",
      orgId,
      sessionId,
    ],
    enabled: enabled && Boolean(sessionId && identityId && orgId),
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${orgId}/rope/sessions/${sessionId}/attendance?page=1&pageSize=100`,
        ropeAttendanceListSchema,
        { signal },
      ),
  });
}

export function useRopeBoxes(enabled = true) {
  const generation = useSession((s) => s.generation);
  const identityId = useSession((s) => s.currentIdentity?.id);
  const orgId = useSession((s) => s.currentIdentity?.orgId);
  return useQuery({
    queryKey: ["mobile", generation, identityId, "teacher-rope-boxes", orgId],
    enabled: enabled && Boolean(identityId && orgId),
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${orgId}/rope/boxes?page=1&pageSize=100`,
        ropeBoxListSchema,
        { signal },
      ),
  });
}

export function useRopeDevices(enabled = true) {
  const generation = useSession((s) => s.generation);
  const identityId = useSession((s) => s.currentIdentity?.id);
  const orgId = useSession((s) => s.currentIdentity?.orgId);
  return useQuery({
    queryKey: ["mobile", generation, identityId, "teacher-rope-devices", orgId],
    enabled: enabled && Boolean(identityId && orgId),
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${orgId}/rope/devices?page=1&pageSize=100`,
        ropeDeviceListSchema,
        { signal },
      ),
  });
}

/** 场次实时快照：订阅 SSE，snapshot 全量覆盖、telemetry/attendance/control 增量合并。 */
export function useRopeLiveSession(
  schoolIdValue: string | null,
  sessionId: string | null,
) {
  const [records, setRecords] = useState<RopeRecord[]>([]);
  const [attendances, setAttendances] = useState<RopeAttendance[]>([]);
  const [status, setStatus] = useState<RopeSession["status"] | null>(null);
  const [version, setVersion] = useState<number | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!schoolIdValue || !sessionId) return;
    setRecords([]);
    setAttendances([]);
    setStatus(null);
    setVersion(null);
    setConnected(false);
    return subscribeRopeTeacherSession({
      schoolId: schoolIdValue,
      sessionId,
      onEvent: (event) => {
        setConnected(true);
        if (event.type === "snapshot") {
          setRecords(event.records);
          setAttendances(event.attendances);
          setStatus(event.status);
        } else if (event.type === "control") {
          setStatus(event.status);
          setVersion(event.version);
        } else if (event.type === "telemetry") {
          setRecords((prev) => upsertById(prev, event.record));
        } else if (event.type === "attendance") {
          setAttendances((prev) => upsertById(prev, event.attendance));
        }
      },
      onDone: () => setConnected(false),
    });
  }, [schoolIdValue, sessionId]);

  return { records, attendances, status, version, connected };
}

function upsertById<T extends { id: string }>(items: T[], item: T): T[] {
  const idx = items.findIndex((row) => row.id === item.id);
  if (idx < 0) return [...items, item];
  const next = [...items];
  next[idx] = item;
  return next;
}

export function subscribeRopeTeacherSession(input: {
  schoolId: string;
  sessionId: string;
  onEvent: (event: RopeStreamEvent) => void;
  onDone?: () => void;
}): () => void {
  const controller = new AbortController();
  const token = useSession.getState().accessToken;
  void (async () => {
    try {
      const res = await fetch(
        `/api/v1/schools/${input.schoolId}/rope/sessions/${input.sessionId}/stream`,
        {
          headers: {
            Accept: "text/event-stream",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          signal: controller.signal,
        },
      );
      if (!res.ok || !res.body) {
        input.onDone?.();
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          try {
            const parsed: unknown = JSON.parse(line.slice(5).trim());
            const checked = ropeStreamEventSchema.safeParse(parsed);
            if (checked.success) input.onEvent(checked.data);
          } catch {
            // 半包由 buffer 继续拼，忽略解析失败行。
          }
        }
      }
    } catch {
      // abort 或断网：由上层通过 connected 状态提示重连。
    } finally {
      input.onDone?.();
    }
  })();
  return () => controller.abort();
}

export type { RopeAttendance, RopeBox, RopeDevice, RopeRecord };
