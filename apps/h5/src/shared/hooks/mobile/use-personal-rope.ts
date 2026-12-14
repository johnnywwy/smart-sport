import {
  type ClaimPersonalRope,
  claimPersonalRopeSchema,
  ropeDeviceListSchema,
  ropeDeviceMutationResultSchema,
  unbindRopeDeviceSchema,
} from "@smart-sport/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../api/client";
import { useSession } from "../../stores/session";

function keys() {
  const s = useSession.getState();
  return [
    s.generation,
    s.currentIdentity?.id,
    s.currentIdentity?.orgId,
  ] as const;
}

export function usePersonalRopes(enabled = true) {
  const [generation, identityId, orgId] = keys();
  return useQuery({
    queryKey: ["mobile", generation, identityId, "personal-ropes", orgId],
    enabled: enabled && Boolean(identityId && orgId),
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${orgId}/rope/devices?ownership=personal&page=1&pageSize=20`,
        ropeDeviceListSchema,
        { signal },
      ),
  });
}

export function useClaimPersonalRope() {
  const client = useQueryClient();
  const [generation, identityId, orgId] = keys();
  return useMutation({
    mutationFn: (input: ClaimPersonalRope) =>
      apiClient.request(
        `/api/v1/schools/${orgId}/rope/devices/claim-personal`,
        ropeDeviceMutationResultSchema,
        {
          method: "POST",
          body: claimPersonalRopeSchema.parse(input),
          idempotencyKey: crypto.randomUUID(),
        },
      ),
    onSuccess: () =>
      client.invalidateQueries({
        queryKey: ["mobile", generation, identityId, "personal-ropes", orgId],
      }),
  });
}

export function useUnbindPersonalRope() {
  const client = useQueryClient();
  const [generation, identityId, orgId] = keys();
  return useMutation({
    mutationFn: (input: { deviceId: string; version: number }) =>
      apiClient.request(
        `/api/v1/schools/${orgId}/rope/devices/${input.deviceId}/personal-bind`,
        ropeDeviceMutationResultSchema,
        {
          method: "DELETE",
          body: unbindRopeDeviceSchema.parse({ version: input.version }),
        },
      ),
    onSuccess: () =>
      client.invalidateQueries({
        queryKey: ["mobile", generation, identityId, "personal-ropes", orgId],
      }),
  });
}
