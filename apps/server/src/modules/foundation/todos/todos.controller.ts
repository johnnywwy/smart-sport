import {
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Post,
} from "@nestjs/common";
import {
  successResponseSchema,
  type TodoApprove,
  type TodoCount,
  type TodoListQuery,
  type TodoReject,
  todoApproveSchema,
  todoCountSchema,
  todoListQuerySchema,
  todoListSchema,
  todoParamsSchema,
  todoRejectSchema,
  todoSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { TodosService } from "./todos.service.js";

/**
 * spec11：待办是身份级登录全局功能，按组织 + 所需权限分发；
 * 没有平台代查或跨组织入口，也没有可配置的多级审批流。
 */
@Controller("api/v1/todos")
export class TodosController {
  constructor(
    @Inject(TodosService) private readonly service: TodosService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}
  @Get()
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(
    200,
    successResponseSchema(todoListSchema),
    "查询待办与待处理数量",
  )
  list(@ZodRequest("query", todoListQuerySchema) query: TodoListQuery) {
    return this.service.list(
      this.cls.get<IdentityContext>("identityContext"),
      query,
    );
  }
  @Get("count")
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(200, successResponseSchema(todoCountSchema), "查询待办计数")
  count(): Promise<TodoCount> {
    return this.service.count(this.cls.get<IdentityContext>("identityContext"));
  }
  @Post(":id/approve")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(200, successResponseSchema(todoSchema), "通过待办")
  approve(
    @ZodRequest("params", todoParamsSchema) params: { id: string },
    @ZodRequest("body", todoApproveSchema) input: TodoApprove,
  ) {
    return this.service.approve(
      this.cls.get<IdentityContext>("identityContext"),
      params.id,
      input,
    );
  }
  @Post(":id/reject")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiZodResponse(200, successResponseSchema(todoSchema), "驳回待办")
  reject(
    @ZodRequest("params", todoParamsSchema) params: { id: string },
    @ZodRequest("body", todoRejectSchema) input: TodoReject,
  ) {
    return this.service.reject(
      this.cls.get<IdentityContext>("identityContext"),
      params.id,
      input,
    );
  }
}
