import {
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Post,
} from "@nestjs/common";
import {
  type NotificationListQuery,
  notificationListQuerySchema,
  notificationListSchema,
  notificationParamsSchema,
  notificationReadAllResultSchema,
  notificationSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { NotificationsService } from "./notifications.service.js";

/** spec11：消息为身份级登录全局功能，只读本人账号，不提供跨账号代查。 */
@Controller("api/v1/notifications")
export class NotificationsController {
  constructor(
    @Inject(NotificationsService)
    private readonly service: NotificationsService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}
  @Get()
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(notificationListSchema),
    "查询本人消息与未读数",
  )
  list(
    @ZodRequest("query", notificationListQuerySchema)
    query: NotificationListQuery,
  ) {
    return this.service.list(
      this.cls.get<IdentityContext>("identityContext"),
      query,
    );
  }
  @Post("read-all")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(notificationReadAllResultSchema),
    "全部标记已读",
  )
  readAll() {
    return this.service.readAll(
      this.cls.get<IdentityContext>("identityContext"),
    );
  }
  @Post(":id/read")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(200, successResponseSchema(notificationSchema), "标记已读")
  read(@ZodRequest("params", notificationParamsSchema) params: { id: string }) {
    return this.service.read(
      this.cls.get<IdentityContext>("identityContext"),
      params.id,
    );
  }
}
