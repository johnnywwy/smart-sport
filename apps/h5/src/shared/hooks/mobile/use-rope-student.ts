import {
  ropeGuardianRecordsSchema,
  ropeRecordSchema,
  ropeStreamEventSchema,
  ropeStudentRecordsSchema,
  ropeStudentSessionsSchema,
} from "@smart-sport/contracts";
import { useQuery } from "@tanstack/react-query";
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

export function useStudentRopeSessions(enabled = true) {
  const [generation, identityId, orgId] = keys();
  return useQuery({
    queryKey: [
      "mobile",
      generation,
      identityId,
      "rope-student-sessions",
      orgId,
    ],
    enabled: enabled && Boolean(identityId && orgId),
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${orgId}/rope/student/sessions`,
        ropeStudentSessionsSchema,
        { signal },
      ),
  });
}

export function useStudentRopeRecords(page = 1, enabled = true) {
  const [generation, identityId, orgId] = keys();
  return useQuery({
    queryKey: [
      "mobile",
      generation,
      identityId,
      "rope-student-records",
      orgId,
      page,
    ],
    enabled: enabled && Boolean(identityId && orgId),
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${orgId}/rope/student/records?page=${page}&pageSize=20`,
        ropeStudentRecordsSchema,
        { signal, notify: false },
      ),
  });
}

/** 家长只读查询已绑定孩子的跳绳记录。 */
export function useGuardianRopeRecords(
  schoolId: string,
  studentIndexId: string,
  enabled = true,
) {
  const [generation, identityId] = keys();
  return useQuery({
    queryKey: [
      "mobile",
      generation,
      identityId,
      "rope-guardian-records",
      schoolId,
      studentIndexId,
    ],
    enabled: enabled && Boolean(identityId && schoolId && studentIndexId),
    queryFn: ({ signal }) =>
      apiClient.request(
        `/api/v1/schools/${schoolId}/rope/guardian/records?studentIndexId=${studentIndexId}&page=1&pageSize=20`,
        ropeGuardianRecordsSchema,
        { signal, notify: false },
      ),
  });
}

export function useReportRopeTelemetry() {
  return async (input: {
    schoolId: string;
    sessionId: string;
    studentId: string;
    jumps: number;
    trips: number;
    durationSec: number;
    clientSeq?: number;
  }) => {
    return apiClient.request(
      `/api/v1/schools/${input.schoolId}/rope/sessions/${input.sessionId}/telemetry`,
      ropeRecordSchema,
      {
        method: "POST",
        body: {
          studentId: input.studentId,
          jumps: input.jumps,
          trips: input.trips,
          durationSec: input.durationSec,
          ...(input.clientSeq !== undefined
            ? { clientSeq: input.clientSeq }
            : {}),
        },
      },
    );
  };
}

/** 订阅场次 SSE（control 发令）；返回取消订阅函数。EventSource 不能带 Authorization 头，
 * 因此用 fetch + ReadableStream 解析 data 行，与 web 大屏同口径由后端鉴权（移动端走 api-client 刷新后的 token 通过 query 不可行）——
 * 这里使用带 header 的 fetch，长连接随 abort 关闭。 */
export function subscribeRopeSession(input: {
  schoolId: string;
  sessionId: string;
  onEvent: (event: unknown) => void;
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
            // 只接受契约事件；未知事件忽略，不抛错中断遥控。
            if (ropeStreamEventSchema.safeParse(parsed).success)
              input.onEvent(parsed);
          } catch {
            // 半包由 buffer 继续拼，忽略解析失败行。
          }
        }
      }
    } catch {
      // abort 或断网：由上层决定是否重连（EventSource 语义由浏览器处理，这里静默收尾）。
    } finally {
      input.onDone?.();
    }
  })();
  return () => controller.abort();
}
