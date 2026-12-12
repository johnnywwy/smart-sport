import type { IncomingMessage } from "node:http";
import {
  Controller,
  Delete,
  Get,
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
  ropeGuardianRecordsQuerySchema,
  ropeGuardianRecordsSchema,
  ropePublishRequestSchema,
  ropePublishResultSchema,
  ropeSchoolParamsSchema,
  ropeScoreSyncResultSchema,
  ropeScreenAuthorizeResultSchema,
  ropeScreenAuthorizeSchema,
  ropeScreenDisconnectResultSchema,
  ropeScreenPairCodeSchema,
  ropeScreenRemoteResultSchema,
  ropeScreenRemoteSchema,
  ropeSessionParamsSchema,
  ropeStudentRecordsSchema,
  ropeStudentSessionsSchema,
  type SyncRopeScores,
  successResponseSchema,
  syncRopeScoresSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { concat, Observable } from "rxjs";
import { z } from "zod";
import { ApiException } from "../../../api-response.js";
import { PublicRoute } from "../../../core/auth-policy.js";
import { RequirePermissions } from "../../../core/permission.guard.js";
import { SchoolScoped } from "../../../core/school-scoped.js";
import { Idempotent } from "../../../idempotency.js";
import { SkipRateLimit } from "../../../rate-limit.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { RopePkService } from "./rope-pk.service.js";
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

  @Get("student/sessions")
  @RequirePermissions("rope:session:view")
  @ApiZodResponse(
    200,
    successResponseSchema(ropeStudentSessionsSchema),
    "学生本人场次",
  )
  studentSessions(
    @ZodRequest("params", ropeSchoolParamsSchema) p: { schoolId: string },
  ) {
    return this.sessions.studentSessions(p.schoolId, this.actor());
  }

  @Get("student/records")
  @RequirePermissions("rope:session:view")
  @ApiZodResponse(
    200,
    successResponseSchema(ropeStudentRecordsSchema),
    "学生本人跳绳记录",
  )
  studentRecords(
    @ZodRequest("params", ropeSchoolParamsSchema) p: { schoolId: string },
    @ZodRequest(
      "query",
      z.strictObject({
        page: z.coerce.number().int().positive().default(1),
        pageSize: z.coerce.number().int().positive().max(100).default(20),
      }),
    )
    q: { page: number; pageSize: number },
  ) {
    return this.sessions.studentRecords(p.schoolId, q, this.actor());
  }

  @Get("guardian/records")
  @RequirePermissions("rope:session:view")
  @ApiZodResponse(
    200,
    successResponseSchema(ropeGuardianRecordsSchema),
    "家长查看孩子跳绳记录",
  )
  guardianRecords(
    @ZodRequest("params", ropeSchoolParamsSchema) p: { schoolId: string },
    @ZodRequest("query", ropeGuardianRecordsQuerySchema) q: {
      studentIndexId: string;
      page: number;
      pageSize: number;
    },
  ) {
    return this.sessions.guardianRecords(p.schoolId, q, this.actor());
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
    @Inject(RopePkService) private readonly pk: RopePkService,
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
    @Query("pkRoomId") pkRoomId: string | undefined,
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
      // T-237：waiting 流保活，订阅本投屏码的配对频道；
      // 老师授权后经 authorized 事件把 screen_token 推回大屏，
      // 大屏随后再凭令牌重连正式流。等待期间定时重发 waiting（码过期自动换新）。
      const pairCode = issued.pairCode;
      const live = new Observable<MessageEvent>((subscriber) => {
        if (signal.aborted) {
          subscriber.complete();
          return;
        }
        const onAbort = () => subscriber.complete();
        signal.addEventListener("abort", onAbort, { once: true });
        const inner = this.sessions.screenPairStream(pairCode).subscribe({
          next: (event) => {
            subscriber.next({
              data: event,
              type: (event as { type: string }).type,
            } as MessageEvent);
            if ((event as { type: string }).type === "authorized")
              subscriber.complete();
          },
          error: (err) => subscriber.error(err),
          complete: () => subscriber.complete(),
        });
        const heartbeat = setInterval(() => {
          subscriber.next({
            data: {
              type: "waiting",
              pairCode,
              expiresAt: issued.expiresAt,
              serverTime: new Date().toISOString(),
            },
            type: "waiting",
          } as MessageEvent);
        }, 25_000);
        return () => {
          signal.removeEventListener("abort", onAbort);
          clearInterval(heartbeat);
          inner.unsubscribe();
        };
      });
      return concat(
        [{ data: waiting, type: "waiting" } as MessageEvent],
        live,
      ) as unknown as MessageEvent[];
    }
    const binding = await this.screenStore.resolveToken(token);
    if (!binding) throw new ApiException(20705);
    // T-240：带 pkRoomId 时先校验令牌绑定场次确属该房参赛席；
    // SSE 已先回 200 头，方法体内抛错改不了状态码，故校验不过时在流内
    // 发一条 pk-room 错误事件并立即关流（不泄露房间是否存在），普通单场流不受影响。
    if (pkRoomId) {
      let pkSnap: Awaited<ReturnType<RopePkService["screenRoomSnapshot"]>>;
      try {
        pkSnap = await this.pk.screenRoomSnapshot(pkRoomId, binding);
      } catch {
        const denied = new Observable<MessageEvent>((subscriber) => {
          subscriber.next({
            data: {
              type: "pk-room",
              room: null,
              errorCode: 90004,
              serverTime: new Date().toISOString(),
            },
            type: "pk-room",
          } as MessageEvent);
          subscriber.complete();
        });
        return denied as unknown as MessageEvent[];
      }
      const pkLive = new Observable<MessageEvent>((subscriber) => {
        if (signal.aborted) {
          subscriber.complete();
          return;
        }
        const onAbort = () => subscriber.complete();
        signal.addEventListener("abort", onAbort, { once: true });
        const inner = this.pk.pkStream(pkRoomId).subscribe({
          next: (event) => {
            const roomEvent = event as {
              type?: string;
              room?: unknown;
              serverTime?: string;
            };
            if (!roomEvent.room) return;
            subscriber.next({
              data: {
                type: "pk-room",
                room: roomEvent.room,
                serverTime: roomEvent.serverTime ?? new Date().toISOString(),
              },
              type: "pk-room",
            } as MessageEvent);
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
        [
          {
            data: {
              type: "pk-snapshot",
              room: pkSnap.room,
              serverTime: pkSnap.serverTime,
            },
            type: "pk-snapshot",
          } as MessageEvent,
        ],
        pkLive,
      ) as unknown as MessageEvent[];
    }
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
