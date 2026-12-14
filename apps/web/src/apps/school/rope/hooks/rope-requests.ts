import {
  administrativeClassListSchema,
  type ClaimPersonalRope,
  type CreateRopeBox,
  type CreateRopeDevice,
  type CreateRopeSession,
  claimPersonalRopeSchema,
  classCalendarQuerySchema,
  createRopeBoxSchema,
  createRopeDeviceSchema,
  createRopeSessionSchema,
  type DockRopeDevice,
  deleteRopeDeviceSchema,
  dockRopeDeviceSchema,
  type PersonalBindRopeDevice,
  personalBindRopeDeviceSchema,
  type RopeControl,
  type RopeControlResult,
  ropeAttendanceListSchema,
  ropeBoxListQuerySchema,
  ropeBoxListSchema,
  ropeBoxMutationResultSchema,
  ropeControlResultSchema,
  ropeDeviceListQuerySchema,
  ropeDeviceListSchema,
  ropeDeviceMutationResultSchema,
  ropeOverviewSchema,
  ropePublishResultSchema,
  ropeRecordListSchema,
  ropeScoreSyncResultSchema,
  ropeSessionListQuerySchema,
  ropeSessionListSchema,
  ropeSessionMutationResultSchema,
  ropeSessionSchema,
  type SyncRopeScores,
  studentListQuerySchema,
  studentListSchema,
  syncRopeScoresSchema,
  teachingClassListSchema,
  type UnbindRopeDevice,
  type UpdateRopeBox,
  type UpdateRopeDevice,
  type UpdateRopeSession,
  unbindRopeDeviceSchema,
  updateRopeBoxSchema,
  updateRopeDeviceSchema,
  updateRopeSessionSchema,
} from "@smart-sport/contracts";
import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { apiClient } from "../../../../shared/api/client";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import type { DeleteRopeDevice } from "../rope-state";

export type RopeScope = {
  identityId: string;
  schoolId: string;
  period: { academicYearId: string; semesterId: string };
};

export const ropeKey = (scope: RopeScope) =>
  [scope.identityId, "rope", scope.schoolId, scope.period] as const;

const defaults = { retry: false, staleTime: 0, refetchOnWindowFocus: true };
const base = (scope: RopeScope) => `/api/v1/schools/${scope.schoolId}/rope`;
const queryString = (input: Record<string, unknown>) =>
  new URLSearchParams(
    Object.entries(input)
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([key, value]) => [key, String(value)]),
  ).toString();

export function ropeOverviewOptions(identityId: string, schoolId: string) {
  return queryOptions({
    ...defaults,
    queryKey: [identityId, "rope-overview", schoolId],
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${schoolId}/rope/overview`,
        ropeOverviewSchema,
        { signal, notify: false },
      ),
  });
}

export function ropeSessionAttendanceOptions(
  scope: RopeScope,
  sessionId: string,
  enabled: boolean,
) {
  return queryOptions({
    ...defaults,
    enabled,
    queryKey: [...ropeKey(scope), "attendance", sessionId],
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${scope.schoolId}/rope/sessions/${sessionId}/attendance`,
        ropeAttendanceListSchema,
        { signal, notify: false },
      ),
  });
}

export function initialRopeQuery(): TableQuery {
  return { page: 1, pageSize: 20, keyword: "", filters: {}, deleted: false };
}

/* ---------------- 箱与设备台账 ---------------- */

export function ropeBoxesOptions(scope: RopeScope, query: TableQuery) {
  const input = ropeBoxListQuerySchema.parse({
    page: query.page,
    pageSize: query.pageSize,
    keyword: query.keyword.trim() || undefined,
  });
  return queryOptions({
    ...defaults,
    queryKey: [...ropeKey(scope), "boxes", input],
    queryFn: ({ signal }) =>
      apiClient.request(
        `${base(scope)}/boxes?${queryString(input)}`,
        ropeBoxListSchema,
        {
          signal,
          notify: false,
        },
      ),
  });
}

export function ropeDevicesOptions(scope: RopeScope, query: TableQuery) {
  const input = ropeDeviceListQuerySchema.parse({
    page: query.page,
    pageSize: query.pageSize,
    keyword: query.keyword.trim() || undefined,
    ...(query.filters.status ? { status: query.filters.status } : {}),
    ...(query.filters.boxId ? { boxId: query.filters.boxId } : {}),
    ...(query.filters.ownership ? { ownership: query.filters.ownership } : {}),
    ...(query.filters.dockStatus
      ? { dockStatus: query.filters.dockStatus }
      : {}),
    ...(query.deleted ? { deleted: "true" } : {}),
  });
  return queryOptions({
    ...defaults,
    queryKey: [...ropeKey(scope), "devices", input],
    queryFn: ({ signal }) =>
      apiClient.request(
        `${base(scope)}/devices?${queryString(input)}`,
        ropeDeviceListSchema,
        { signal, notify: false },
      ),
  });
}

export function createRopeBox(
  scope: RopeScope,
  input: CreateRopeBox,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `${base(scope)}/boxes`,
    ropeBoxMutationResultSchema,
    {
      method: "POST",
      body: createRopeBoxSchema.parse(input),
      ...context,
    },
  );
}

export function updateRopeBox(
  scope: RopeScope,
  id: string,
  input: UpdateRopeBox,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `${base(scope)}/boxes/${id}`,
    ropeBoxMutationResultSchema,
    { method: "PATCH", body: updateRopeBoxSchema.parse(input), ...context },
  );
}

export function createRopeDevice(
  scope: RopeScope,
  input: CreateRopeDevice,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `${base(scope)}/devices`,
    ropeDeviceMutationResultSchema,
    { method: "POST", body: createRopeDeviceSchema.parse(input), ...context },
  );
}

export function updateRopeDevice(
  scope: RopeScope,
  id: string,
  input: UpdateRopeDevice,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `${base(scope)}/devices/${id}`,
    ropeDeviceMutationResultSchema,
    {
      method: "PATCH",
      body: updateRopeDeviceSchema.parse(input),
      ...context,
    },
  );
}

export function deleteRopeDevice(
  scope: RopeScope,
  id: string,
  input: DeleteRopeDevice,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `${base(scope)}/devices/${id}`,
    ropeDeviceMutationResultSchema,
    { method: "DELETE", body: deleteRopeDeviceSchema.parse(input), ...context },
  );
}

export function personalBindRopeDevice(
  scope: RopeScope,
  id: string,
  input: PersonalBindRopeDevice,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `${base(scope)}/devices/${id}/personal-bind`,
    ropeDeviceMutationResultSchema,
    {
      method: "POST",
      body: personalBindRopeDeviceSchema.parse(input),
      ...context,
    },
  );
}

export function unbindRopeDevice(
  scope: RopeScope,
  id: string,
  input: UnbindRopeDevice,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `${base(scope)}/devices/${id}/personal-bind`,
    ropeDeviceMutationResultSchema,
    {
      method: "DELETE",
      body: unbindRopeDeviceSchema.parse(input),
      ...context,
    },
  );
}

export function dockRopeDevice(
  scope: RopeScope,
  id: string,
  input: DockRopeDevice,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `${base(scope)}/devices/${id}/dock`,
    ropeDeviceMutationResultSchema,
    {
      method: "POST",
      body: dockRopeDeviceSchema.parse(input),
      ...context,
    },
  );
}

/* ---------------- 场次历史与详情 ---------------- */

export function ropeSessionsOptions(scope: RopeScope, query: TableQuery) {
  const input = ropeSessionListQuerySchema.parse({
    ...scope.period,
    page: query.page,
    pageSize: query.pageSize,
    keyword: query.keyword.trim() || undefined,
    ...(query.filters.status ? { status: query.filters.status } : {}),
  });
  return queryOptions({
    ...defaults,
    queryKey: [...ropeKey(scope), "sessions", input],
    queryFn: ({ signal }) =>
      apiClient.request(
        `${base(scope)}/sessions?${queryString(input)}`,
        ropeSessionListSchema,
        { signal, notify: false },
      ),
  });
}

export function ropeSessionOptions(
  scope: RopeScope,
  id: string | null,
  enabled = true,
) {
  return queryOptions({
    ...defaults,
    enabled: enabled && Boolean(id),
    queryKey: [...ropeKey(scope), "session", id],
    queryFn: ({ signal }) =>
      apiClient.request(`${base(scope)}/sessions/${id}`, ropeSessionSchema, {
        signal,
        notify: false,
      }),
  });
}

export function ropeSessionRecordsOptions(
  scope: RopeScope,
  id: string | null,
  enabled = true,
) {
  return queryOptions({
    ...defaults,
    enabled: enabled && Boolean(id),
    queryKey: [...ropeKey(scope), "session-records", id],
    queryFn: ({ signal }) =>
      apiClient.request(
        `${base(scope)}/sessions/${id}/records?page=1&pageSize=100`,
        ropeRecordListSchema,
        { signal, notify: false },
      ),
  });
}

export function createRopeSession(
  scope: RopeScope,
  input: CreateRopeSession,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `${base(scope)}/sessions`,
    ropeSessionMutationResultSchema,
    {
      method: "POST",
      body: createRopeSessionSchema.parse(input),
      ...context,
    },
  );
}

export function updateRopeSession(
  scope: RopeScope,
  id: string,
  input: UpdateRopeSession,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `${base(scope)}/sessions/${id}`,
    ropeSessionMutationResultSchema,
    {
      method: "PATCH",
      body: updateRopeSessionSchema.parse(input),
      ...context,
    },
  );
}

export function controlRopeSession(
  scope: RopeScope,
  id: string,
  input: RopeControl,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `${base(scope)}/sessions/${id}/control`,
    ropeControlResultSchema,
    { method: "POST", body: input, ...context },
  );
}

export function syncRopeScores(
  scope: RopeScope,
  id: string,
  input: SyncRopeScores,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `${base(scope)}/sessions/${id}/sync-scores`,
    ropeScoreSyncResultSchema,
    {
      method: "POST",
      body: syncRopeScoresSchema.parse(input),
      ...context,
    },
  );
}

export function publishRopeSession(
  scope: RopeScope,
  id: string,
  version: number | undefined,
  context: FormSubmissionContext,
) {
  return apiClient.request(
    `${base(scope)}/sessions/${id}/publish`,
    ropePublishResultSchema,
    {
      method: "POST",
      body: version !== undefined ? { version } : {},
      ...context,
    },
  );
}

export type { RopeControlResult };

export function claimPersonalRope(scope: RopeScope, input: ClaimPersonalRope) {
  return apiClient.request(
    `${base(scope)}/devices/claim-personal`,
    ropeDeviceMutationResultSchema,
    {
      method: "POST",
      body: claimPersonalRopeSchema.parse(input),
      idempotencyKey: crypto.randomUUID(),
    },
  );
}

/** 个人绑定的学生选项：支持按姓名搜索全校学生（后端按范围收窄）。 */
export function ropeStudentOptions(
  scope: RopeScope,
  keyword = "",
  enabled = true,
) {
  const trimmed = keyword.trim();
  const input = studentListQuerySchema.parse({
    ...scope.period,
    page: 1,
    pageSize: 50,
    ...(trimmed ? { keyword: trimmed } : {}),
  });
  return queryOptions({
    ...defaults,
    enabled,
    queryKey: [...ropeKey(scope), "student-options", input],
    queryFn: async ({ signal }) => {
      const data = await apiClient.request(
        `/api/v1/schools/${scope.schoolId}/students?${queryString(input)}`,
        studentListSchema,
        { signal, notify: false },
      );
      return data.items.map((s) => ({
        id: s.id,
        label: `${s.name} · ${s.studentNo}`,
      }));
    },
  });
}

/** 建场班级选项：行政班与教学班合并（后端按范围收窄），多选以 id 提交。 */
export function ropeClassOptions(scope: RopeScope, enabled = true) {
  const input = classCalendarQuerySchema.parse(scope.period);
  return queryOptions({
    ...defaults,
    enabled,
    queryKey: [...ropeKey(scope), "class-options", input],
    queryFn: async ({ signal }) => {
      const [admin, teaching] = await Promise.all([
        apiClient.request(
          `/api/v1/schools/${scope.schoolId}/classes?${queryString({ ...input, page: 1, pageSize: 100 })}`,
          administrativeClassListSchema,
          { signal, notify: false },
        ),
        apiClient.request(
          `/api/v1/schools/${scope.schoolId}/teaching-classes?${queryString({ ...input, page: 1, pageSize: 100 })}`,
          teachingClassListSchema,
          { signal, notify: false },
        ),
      ]);
      return [
        ...admin.items.map((c) => ({
          id: c.id,
          label: `${c.displayName}（行政班）`,
        })),
        ...teaching.items.map((c) => ({
          id: c.id,
          label: `${c.name}（教学班）`,
        })),
      ];
    },
  });
}

export async function refreshRope(client: QueryClient, scope: RopeScope) {
  await client.invalidateQueries({ queryKey: ropeKey(scope) });
}
