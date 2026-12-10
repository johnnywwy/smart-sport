import type { ServerResponse } from "node:http";
import type { AuthClient } from "@smart-sport/contracts";

/** Cookie 名按端区分（spec 17 第 9 节第 5 条）：后台沿用现名，H5 另起一名为 mobile_refresh_token。 */
export function refreshCookieName(client: AuthClient) {
  return client === "mobile" ? "mobile_refresh_token" : "refresh_token";
}

export function readRefreshCookie(
  header: string | undefined,
  client: AuthClient = "admin",
): string | undefined {
  const name = `${refreshCookieName(client)}=`;
  const matches = (header ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(name));
  if (matches.length !== 1) return undefined;
  const value = matches[0]?.slice(name.length);
  return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : undefined;
}

export function writeRefreshCookie(
  response: ServerResponse,
  token: string | null,
  production: boolean,
  maxAge = 604800,
  client: AuthClient = "admin",
) {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader(
    "Set-Cookie",
    `${refreshCookieName(client)}=${token ?? ""}; Path=/api/v1/auth; HttpOnly; SameSite=Strict; Max-Age=${token ? maxAge : 0}${production ? "; Secure" : ""}`,
  );
}
