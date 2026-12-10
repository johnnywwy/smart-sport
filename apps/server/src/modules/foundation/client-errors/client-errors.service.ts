import { Inject, Injectable, Logger } from "@nestjs/common";
import type { ClientErrorReport } from "@smart-sport/contracts";
import { clientErrorAcceptedSchema } from "@smart-sport/contracts";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import {
  ClientErrorsRepository,
  clientErrorFingerprint,
} from "./client-errors.repository.js";

const sensitivePatterns: [RegExp, string][] = [
  [/Bearer\s+[A-Za-z0-9._\-+/=]+/gi, "Bearer [已脱敏]"],
  [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[已脱敏]"],
  [/\b1[3-9]\d{9}\b/g, "[手机号已脱敏]"],
  [/\b\d{15,18}[\dXx]\b/g, "[证件已脱敏]"],
  [/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[邮箱已脱敏]"],
  [
    /\b(password|passwd|pwd|token|secret|authorization)\b\s*[:=]\s*\S+/gi,
    "$1=[已脱敏]",
  ],
];

/** 服务端二次脱敏：客户端可能把表单片段拼进消息，落库与日志只留摘要。 */
export function redactClientErrorText(value: string) {
  return sensitivePatterns.reduce(
    (text, [pattern, replacement]) => text.replace(pattern, replacement),
    value,
  );
}

/** 栈只保留前 20 行：完整文件路径细节足够定位版本，不需要整段倾倒。 */
function trimStack(stack?: string) {
  if (!stack) return null;
  const text = redactClientErrorText(stack).split("\n").slice(0, 20).join("\n");
  return text.slice(0, 4000) || null;
}

@Injectable()
export class ClientErrorsService {
  private readonly logger = new Logger(ClientErrorsService.name);

  constructor(
    @Inject(ClientErrorsRepository)
    private readonly repository: ClientErrorsRepository,
  ) {}

  async report(input: ClientErrorReport, actor: IdentityContext | undefined) {
    const message = redactClientErrorText(input.message.trim()).slice(0, 500);
    const stack = trimStack(input.stack);
    const route = input.route
      ? redactClientErrorText(input.route).slice(0, 200)
      : null;
    const fingerprint = clientErrorFingerprint({
      kind: input.kind,
      message,
      stack,
      route,
    });
    const result = await this.repository.record({
      fingerprint,
      kind: input.kind,
      message,
      stack,
      route,
      userAgent: input.userAgent?.slice(0, 300) ?? null,
      identityId: actor?.identityId ?? null,
      orgId: actor?.orgId ?? null,
      schoolId: actor?.orgType === "school" ? actor.orgId : null,
      traceId: null,
    });
    // 只记类型、路由与去重标记，消息正文不进常规日志，避免敏感片段二次扩散。
    this.logger.warn(
      { kind: input.kind, route, deduplicated: result.deduplicated },
      "前端错误已上报",
    );
    return clientErrorAcceptedSchema.parse(result);
  }
}
