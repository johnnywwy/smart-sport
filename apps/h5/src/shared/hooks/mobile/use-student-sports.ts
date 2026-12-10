import { createIdempotencyKey } from "@smart-sport/api-client";
import {
  sportItemsSchema,
  sportSubmissionListSchema,
  studentTodayTasksSchema,
  submitSportRecordResultSchema,
  submitSportRecordSchema,
  weekSportDaysSchema,
} from "@smart-sport/contracts";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { apiClient } from "../../api/client";
import { useSession } from "../../stores/session";

function schoolId() {
  return useSession.getState().currentIdentity?.orgId ?? "";
}

export function useSportItems() {
  const generation = useSession((s) => s.generation);
  const orgId = useSession((s) => s.currentIdentity?.orgId);
  return useQuery({
    queryKey: ["mobile", generation, "sport-items", orgId],
    enabled: Boolean(orgId),
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${orgId}/sports/items`,
        sportItemsSchema,
        { signal },
      ),
  });
}

export function useStudentToday(enabled = true) {
  const generation = useSession((s) => s.generation);
  const orgId = useSession((s) => s.currentIdentity?.orgId);
  return useQuery({
    queryKey: ["mobile", generation, "student-today", orgId],
    enabled: enabled && Boolean(orgId),
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${orgId}/sports/today`,
        studentTodayTasksSchema,
        { signal },
      ),
  });
}

export function useStudentRecords(enabled = true) {
  const generation = useSession((s) => s.generation);
  const orgId = useSession((s) => s.currentIdentity?.orgId);
  return useInfiniteQuery({
    queryKey: ["mobile", generation, "student-records", orgId],
    enabled: enabled && Boolean(orgId),
    initialPageParam: 1,
    queryFn: ({ signal, pageParam }) =>
      apiClient.request(
        `/api/v1/schools/${orgId}/sports/records?page=${pageParam}&pageSize=20`,
        sportSubmissionListSchema,
        { signal },
      ),
    getNextPageParam: (lastPage) => {
      const loaded = lastPage.page * lastPage.pageSize;
      return loaded < lastPage.total ? lastPage.page + 1 : undefined;
    },
  });
}

export function useWeekSportDays(enabled = true) {
  const generation = useSession((s) => s.generation);
  const orgId = useSession((s) => s.currentIdentity?.orgId);
  return useQuery({
    queryKey: ["mobile", generation, "week-days", orgId],
    enabled: enabled && Boolean(orgId),
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${orgId}/sports/week-days`,
        weekSportDaysSchema,
        { signal },
      ),
  });
}

export function useSubmitSport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { deliveryId: string; value: number }) => {
      const body = submitSportRecordSchema.parse({ value: input.value });
      return apiClient.request(
        `/api/v1/schools/${schoolId()}/sports/deliveries/${input.deliveryId}/submit`,
        submitSportRecordResultSchema,
        { method: "POST", body, idempotencyKey: createIdempotencyKey() },
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["mobile"] });
    },
  });
}
