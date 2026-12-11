import type { ClientErrorReport } from "@smart-sport/contracts";
import { useSession } from "../stores/session";

const reported = new Set<string>();
let sending = false;

function fingerprint(input: ClientErrorReport) {
  const firstLine = input.stack?.split("\n")[0] ?? "";
  return [input.kind, input.message, firstLine, input.route ?? ""].join("\n");
}

/** 静默上报：任何失败都不抛、不重试、不弹窗；同会话相同错误只报一次。 */
export function reportClientError(input: ClientErrorReport) {
  const key = fingerprint(input);
  if (reported.has(key)) return;
  reported.add(key);
  if (sending) return;
  sending = true;
  const token = useSession.getState().accessToken;
  void fetch("/api/v1/client-errors", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(input),
    keepalive: true,
  })
    .catch(() => undefined)
    .finally(() => {
      sending = false;
    });
}
