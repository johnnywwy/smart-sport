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

export function usePersonalRopes(enabled = true, schoolIdOverride?: string) {
  const [generation, identityId, orgId] = keys();
  const schoolId = schoolIdOverride ?? orgId;
  return useQuery({
    queryKey: ["mobile", generation, identityId, "personal-ropes", schoolId],
    enabled: enabled && Boolean(identityId && schoolId),
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${schoolId}/rope/devices?ownership=personal&page=1&pageSize=100`,
        ropeDeviceListSchema,
        { signal },
      ),
  });
}

export function useClaimPersonalRope(schoolIdOverride?: string) {
  const client = useQueryClient();
  const [generation, identityId, orgId] = keys();
  const schoolId = schoolIdOverride ?? orgId;
  return useMutation({
    mutationFn: (input: ClaimPersonalRope) =>
      apiClient.request(
        `/api/v1/schools/${schoolId}/rope/devices/claim-personal`,
        ropeDeviceMutationResultSchema,
        {
          method: "POST",
          body: claimPersonalRopeSchema.parse(input),
          idempotencyKey: crypto.randomUUID(),
        },
      ),
    onSuccess: () =>
      client.invalidateQueries({
        queryKey: [
          "mobile",
          generation,
          identityId,
          "personal-ropes",
          schoolId,
        ],
      }),
  });
}

export function useUnbindPersonalRope(schoolIdOverride?: string) {
  const client = useQueryClient();
  const [generation, identityId, orgId] = keys();
  const schoolId = schoolIdOverride ?? orgId;
  return useMutation({
    mutationFn: (input: { deviceId: string; version: number }) =>
      apiClient.request(
        `/api/v1/schools/${schoolId}/rope/devices/${input.deviceId}/personal-bind`,
        ropeDeviceMutationResultSchema,
        {
          method: "DELETE",
          body: unbindRopeDeviceSchema.parse({ version: input.version }),
        },
      ),
    onSuccess: () =>
      client.invalidateQueries({
        queryKey: [
          "mobile",
          generation,
          identityId,
          "personal-ropes",
          schoolId,
        ],
      }),
  });
}
