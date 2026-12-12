import type { IncomingMessage } from "node:http";
import {
  Controller,
  Delete,
  Headers,
  HttpCode,
  Inject,
  type MessageEvent,
  Post,
  Query,
  Req,
  Sse,
  SseSignal,
} from "@nestjs/common";
import {
  type RopeScreenAuthorize,
  type RopeScreenRemote,
  ropePublishRequestSchema,
  ropePublishResultSchema,
  ropeScoreSyncResultSchema,
  ropeScreenAuthorizeResultSchema,
  ropeScreenAuthorizeSchema,
  ropeScreenDisconnectResultSchema,
  ropeScreenPairCodeSchema,
  ropeScreenRemoteResultSchema,
  ropeScreenRemoteSchema,
  ropeSessionParamsSchema,
  type SyncRopeScores,
  successResponseSchema,
  syncRopeScoresSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { concat, Observable } from "rxjs";
import { ApiException } from "../../../api-response.js";
import { PublicRoute } from "../../../core/auth-policy.js";
import { RequirePermissions } from "../../../core/permission.guard.js";
import { SchoolScoped } from "../../../core/school-scoped.js";
import { Idempotent } from "../../../idempotency.js";
import { SkipRateLimit } from "../../../rate-limit.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { RopeScreenStore } from "./rope-screen.store.js";
import { RopeSessionService } from "./rope-session.service.js";

const schoolIdem =
  (prefix: string) =>
  (context: {
    switchToHttp: () => {
      getRequest: () => {
        auth: { identityId: string };
        params: { schoolId: string; sessionId?: string };
      };
    };
  }) => {
    const r = context.switchToHttp().getRequest();
    return `${prefix}:${r.auth.identityId}:${r.params.schoolId.toLowerCase()}:${(r.params.sessionId ?? "new").toLowerCase()}`;
  };

@Controller("api/v1/schools/:schoolId/rope")
@SchoolScoped()
export class RopeScreenController {
  constructor(
    @Inject(RopeSessionService) private readonly sessions: RopeSessionService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}
  private actor() {
    return this.cls.get<IdentityContext>("identityContext");
  }
  private meta(req: IncomingMessage) {
    return {
      traceId: this.cls.getId(),
      ip: req.socket.remoteAddress ?? "unknown",
      userAgent: req.headers["user-agent"] ?? "",
    };
  }

  @Post("sessions/:sessionId/screen/authorize")
  @HttpCode(201)
  @RequirePermissions("rope:session:control")
  @Idempotent("rope.screen.authorize", schoolIdem("rope.screen.authorize"))
  @ApiZodResponse(
    201,
    successResponseSchema(ropeScreenAuthorizeResultSchema),
    "授权大屏",
  )
  authorize(
    @ZodRequest("params", ropeSessionParamsSchema) p: {
      schoolId: string;
      sessionId: string;
    },
    @ZodRequest("body", ropeScreenAuthorizeSchema) input: RopeScreenAuthorize,
    @Req() req: IncomingMessage,
  ) {
    return this.sessions.authorizeScreen(
      p.schoolId,
      p.sessionId,
      input.pairCode,
      this.actor(),
      this.meta(req),
    );
  }

  @Delete("sessions/:sessionId/screen")
  @RequirePermissions("rope:session:control")
  @ApiZodResponse(
    200,
    successResponseSchema(ropeScreenDisconnectResultSchema),
    "断开投屏",
  )
  disconnect(
    @ZodRequest("params", ropeSessionParamsSchema) p: {
      schoolId: string;
      sessionId: string;
    },
    @Req() req: IncomingMessage,
  ) {
    return this.sessions.disconnectScreen(
      p.schoolId,
      p.sessionId,
      this.actor(),
      this.meta(req),
    );
  }

  @Post("sessions/:sessionId/screen/remote")
  @HttpCode(200)
  @RequirePermissions("rope:session:control")
  @ApiZodResponse(
    200,
    successResponseSchema(ropeScreenRemoteResultSchema),
    "大屏遥控",
  )
  remote(
    @ZodRequest("params", ropeSessionParamsSchema) p: {
      schoolId: string;
      sessionId: string;
    },
    @ZodRequest("body", ropeScreenRemoteSchema) input: RopeScreenRemote,
    @Req() req: IncomingMessage,
  ) {
    return this.sessions.remoteScreen(
      p.schoolId,
      p.sessionId,
      input,
      this.actor(),
      this.meta(req),
    );
  }

  @Post("sessions/:sessionId/sync-scores")
  @HttpCode(200)
  @RequirePermissions("rope:session:sync_score")
  @Idempotent(
    "rope.session.sync-scores",
    schoolIdem("rope.session.sync-scores"),
  )
  @ApiZodResponse(
    200,
    successResponseSchema(ropeScoreSyncResultSchema),
    "转存成绩",
  )
  syncScores(
    @ZodRequest("params", ropeSessionParamsSchema) p: {
      schoolId: string;
      sessionId: string;
    },
    @ZodRequest("body", syncRopeScoresSchema) input: SyncRopeScores,
    @Req() req: IncomingMessage,
  ) {
    return this.sessions.syncScores(
      p.schoolId,
      p.sessionId,
      input,
      this.actor(),
      this.meta(req),
    );
  }

  @Post("sessions/:sessionId/publish")
  @HttpCode(200)
  @RequirePermissions("rope:session:sync_score")
  @ApiZodResponse(
    200,
    successResponseSchema(ropePublishResultSchema),
    "发布锁定",
  )
  publish(
    @ZodRequest("params", ropeSessionParamsSchema) p: {
      schoolId: string;
      sessionId: string;
    },
    @ZodRequest("body", ropePublishRequestSchema) input: { version?: number },
    @Req() req: IncomingMessage,
  ) {
    return this.sessions.publishSession(
      p.schoolId,
      p.sessionId,
      input,
      this.actor(),
      this.meta(req),
    );
  }
}

@Controller("api/v1/screen")
export class RopeScreenPublicController {
  constructor(
    @Inject(RopeSessionService) private readonly sessions: RopeSessionService,
    @Inject(RopeScreenStore) private readonly screenStore: RopeScreenStore,
  ) {}

  @PublicRoute()
  @SkipRateLimit()
  @Post("pair-code")
  @HttpCode(201)
  @ApiZodResponse(
    201,
    successResponseSchema(ropeScreenPairCodeSchema),
    "申请投屏码",
  )
  async pairCode() {
    return this.sessions.issueScreenPairCode();
  }

  @PublicRoute()
  @SkipRateLimit()
  @Sse("stream")
  async stream(
    @Query("screen_token") screenToken: string | undefined,
    @Headers("x-screen-token") headerToken: string | undefined,
    @SseSignal() signal: AbortSignal,
  ): Promise<MessageEvent[]> {
    const token = (screenToken ?? headerToken ?? "").trim();
    if (!token) {
      const issued = await this.sessions.issueScreenPairCode();
      const waiting = {
        type: "waiting" as const,
        pairCode: issued.pairCode,
        expiresAt: issued.expiresAt,
        serverTime: new Date().toISOString(),
      };
      return [{ data: waiting, type: "waiting" } as MessageEvent];
    }
    const binding = await this.screenStore.resolveToken(token);
    if (!binding) throw new ApiException(20705);
    const snapshot = await this.sessions.screenSnapshotByToken(
      binding.schoolId,
      binding.sessionId,
      binding,
    );
    const live = new Observable<MessageEvent>((subscriber) => {
      if (signal.aborted) {
        subscriber.complete();
        return;
      }
      const onAbort = () => subscriber.complete();
      signal.addEventListener("abort", onAbort, { once: true });
      const inner = this.sessions
        .screenLiveStream(binding.schoolId, binding.sessionId)
        .subscribe({
          next: (event) => {
            subscriber.next({
              data: event,
              type: (event as { type: string }).type,
            } as MessageEvent);
            if ((event as { type: string }).type === "revoked")
              subscriber.complete();
          },
          error: (err) => subscriber.error(err),
          complete: () => subscriber.complete(),
        });
      return () => {
        signal.removeEventListener("abort", onAbort);
        inner.unsubscribe();
      };
    });
    return concat(
      [{ data: snapshot, type: "snapshot" } as MessageEvent],
      live,
    ) as unknown as MessageEvent[];
  }
}
