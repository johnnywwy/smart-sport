import {
  type CreateRopePkRoom,
  createRopePkRoomSchema,
  type JoinRopePkRoom,
  joinRopePkRoomSchema,
  type RopePkControl,
  type RopePkPublish,
  type RopePkReady,
  ropePkControlResultSchema,
  ropePkControlSchema,
  ropePkPublishResultSchema,
  ropePkPublishSchema,
  ropePkReadySchema,
  ropePkRoomListSchema,
  ropePkRoomSchema,
} from "@smart-sport/contracts";
import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "../../../../shared/api/client";

/** 本校 PK 房间列表查询：键含身份与学校。 */
export function ropePkRoomListOptions(identityId: string, schoolId: string) {
  return queryOptions({
    queryKey: [identityId, "rope-pk-rooms", schoolId],
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/rope/pk-rooms?schoolId=${schoolId}`,
        ropePkRoomListSchema,
        { signal, notify: false },
      ),
  });
}

/** PK 房间快照查询（T-240）：不带学校前缀，schoolId 走查询参数，键含身份与学校。 */
export function ropePkRoomOptions(
  identityId: string,
  schoolId: string,
  roomId: string | null,
) {
  return queryOptions({
    queryKey: [identityId, "rope-pk-room", schoolId, roomId],
    enabled: Boolean(roomId),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/rope/pk-rooms/${roomId}?schoolId=${schoolId}`,
        ropePkRoomSchema,
        { signal, notify: false },
      ),
  });
}

export function createRopePkRoom(input: CreateRopePkRoom) {
  return apiClient.request("/api/v1/rope/pk-rooms", ropePkRoomSchema, {
    method: "POST",
    body: createRopePkRoomSchema.parse(input),
    idempotencyKey: crypto.randomUUID(),
  });
}

export function joinRopePkRoom(input: JoinRopePkRoom) {
  return apiClient.request("/api/v1/rope/pk-rooms/join", ropePkRoomSchema, {
    method: "POST",
    body: joinRopePkRoomSchema.parse(input),
    idempotencyKey: crypto.randomUUID(),
  });
}

export function readyRopePkRoom(roomId: string, input: RopePkReady) {
  return apiClient.request(
    `/api/v1/rope/pk-rooms/${roomId}/ready`,
    ropePkRoomSchema,
    {
      method: "POST",
      body: ropePkReadySchema.parse(input),
      idempotencyKey: crypto.randomUUID(),
    },
  );
}

export function controlRopePkRoom(roomId: string, input: RopePkControl) {
  return apiClient.request(
    `/api/v1/rope/pk-rooms/${roomId}/control`,
    ropePkControlResultSchema,
    {
      method: "POST",
      body: ropePkControlSchema.parse(input),
      idempotencyKey: crypto.randomUUID(),
    },
  );
}

export function publishRopePkRoom(roomId: string, input: RopePkPublish) {
  return apiClient.request(
    `/api/v1/rope/pk-rooms/${roomId}/publish`,
    ropePkPublishResultSchema,
    {
      method: "POST",
      body: ropePkPublishSchema.parse(input),
      idempotencyKey: crypto.randomUUID(),
    },
  );
}
