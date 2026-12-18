import { createIdempotencyKey } from "@smart-sport/api-client";
import {
  type CreateRopePkRoom,
  createRopePkRoomSchema,
  type JoinRopePkRoom,
  joinRopePkRoomSchema,
  type RopePkControl,
  type RopePkPublish,
  type RopePkReady,
  type RopePkRoom,
  type RopePkStreamEvent,
  ropePkControlResultSchema,
  ropePkControlSchema,
  ropePkPublishResultSchema,
  ropePkPublishSchema,
  ropePkReadySchema,
  ropePkRoomSchema,
  ropePkStreamEventSchema,
} from "@smart-sport/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { apiClient } from "../../api/client";
import { useSession } from "../../stores/session";

function schoolId() {
  return useSession.getState().currentIdentity?.orgId ?? "";
}

/**
 * 教师连麦 PK 请求层（T-239，spec 20 §4.5/§6）。
 *
 * PK 接口不带学校前缀，schoolId/sessionId 写在请求体（建房/加入）或查询参数里，
 * 服务端对本校权限码、订阅与数据范围逐一裁决；房间只回聚合快照，邀请码仅房主可见。
 * 写操作必须带 Idempotency-Key；房间实时刷新走 fetch-SSE（Bearer 头）订阅。
 */
export function useTeacherRopePkActions() {
  const queryClient = useQueryClient();
  const invalidate = () =>
    void queryClient.invalidateQueries({ queryKey: ["mobile"] });

  const createRoom = useMutation({
    mutationFn: (input: { body: CreateRopePkRoom; idempotencyKey?: string }) =>
      apiClient.request("/api/v1/rope/pk-rooms", ropePkRoomSchema, {
        method: "POST",
        body: createRopePkRoomSchema.parse(input.body),
        idempotencyKey: input.idempotencyKey ?? createIdempotencyKey(),
      }),
    onSuccess: invalidate,
  });

  const joinRoom = useMutation({
    mutationFn: (input: { body: JoinRopePkRoom; idempotencyKey?: string }) =>
      apiClient.request("/api/v1/rope/pk-rooms/join", ropePkRoomSchema, {
        method: "POST",
        body: joinRopePkRoomSchema.parse(input.body),
        idempotencyKey: input.idempotencyKey ?? createIdempotencyKey(),
      }),
    onSuccess: invalidate,
  });

  const setReady = useMutation({
    mutationFn: (input: {
      roomId: string;
      body: RopePkReady;
      idempotencyKey?: string;
    }) =>
      apiClient.request(
        `/api/v1/rope/pk-rooms/${input.roomId}/ready`,
        ropePkRoomSchema,
        {
          method: "POST",
          body: ropePkReadySchema.parse(input.body),
          idempotencyKey: input.idempotencyKey ?? createIdempotencyKey(),
        },
      ),
    onSuccess: invalidate,
  });

  const control = useMutation({
    mutationFn: (input: {
      roomId: string;
      body: RopePkControl;
      idempotencyKey?: string;
    }) =>
      apiClient.request(
        `/api/v1/rope/pk-rooms/${input.roomId}/control`,
        ropePkControlResultSchema,
        {
          method: "POST",
          body: ropePkControlSchema.parse(input.body),
          idempotencyKey: input.idempotencyKey ?? createIdempotencyKey(),
        },
      ),
    onSuccess: invalidate,
  });

  const publish = useMutation({
    mutationFn: (input: {
      roomId: string;
      body: RopePkPublish;
      idempotencyKey?: string;
    }) =>
      apiClient.request(
        `/api/v1/rope/pk-rooms/${input.roomId}/publish`,
        ropePkPublishResultSchema,
        {
          method: "POST",
          body: ropePkPublishSchema.parse(input.body),
          idempotencyKey: input.idempotencyKey ?? createIdempotencyKey(),
        },
      ),
    onSuccess: invalidate,
  });

  return { createRoom, joinRoom, setReady, control, publish };
}

export function useRopePkRoom(
  roomId: string | null,
  schoolIdValue?: string | null,
  enabled = true,
) {
  const generation = useSession((s) => s.generation);
  const identityId = useSession((s) => s.currentIdentity?.id);
  const orgId = useSession((s) => s.currentIdentity?.orgId);
  const effectiveSchoolId = schoolIdValue ?? orgId ?? "";
  return useQuery({
    queryKey: [
      "mobile",
      generation,
      identityId,
      "teacher-rope-pk-room",
      effectiveSchoolId,
      roomId,
    ],
    enabled: enabled && Boolean(roomId && identityId && orgId),
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/rope/pk-rooms/${roomId}?schoolId=${effectiveSchoolId}`,
        ropePkRoomSchema,
        { signal },
      ),
  });
}

/** PK 房间实时视图：订阅 SSE，snapshot/room 事件全量覆盖聚合快照。 */
export function useRopePkLiveRoom(
  roomId: string | null,
  schoolIdValue?: string | null,
) {
  const [room, setRoom] = useState<RopePkRoom | null>(null);
  const [serverTime, setServerTime] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const orgId = useSession((s) => s.currentIdentity?.orgId);
  const effectiveSchoolId = schoolIdValue ?? orgId ?? "";

  useEffect(() => {
    if (!roomId || !effectiveSchoolId) return;
    setRoom(null);
    setServerTime(null);
    setConnected(false);
    return subscribeRopePkRoom({
      roomId,
      schoolId: effectiveSchoolId,
      onEvent: (event) => {
        setConnected(true);
        setRoom(event.room);
        setServerTime(event.serverTime);
      },
      onDone: () => setConnected(false),
    });
  }, [roomId, effectiveSchoolId]);

  return { room, serverTime, connected };
}

export function subscribeRopePkRoom(input: {
  roomId: string;
  schoolId: string;
  onEvent: (event: RopePkStreamEvent) => void;
  onDone?: () => void;
}): () => void {
  const controller = new AbortController();
  const token = useSession.getState().accessToken;
  void (async () => {
    try {
      const res = await fetch(
        `/api/v1/rope/pk-rooms/${input.roomId}/stream?schoolId=${input.schoolId}`,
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
            const checked = ropePkStreamEventSchema.safeParse(parsed);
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

export function currentSchoolId() {
  return schoolId();
}
