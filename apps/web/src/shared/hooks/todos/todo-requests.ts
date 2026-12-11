import {
  type TodoList,
  type TodoType,
  todoListSchema,
} from "@smart-sport/contracts";
import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "../../api/client";

/** 工作台最近待办：按身份隔离，只取待处理前 5 条。 */
export function recentTodosOptions(input: { identityId: string }) {
  return queryOptions({
    queryKey: [input.identityId, "todos", "recent", 1, 5],
    queryFn: ({ signal }) =>
      apiClient.request<TodoList>(
        "/api/v1/todos?tab=pending&page=1&pageSize=5",
        todoListSchema,
        {
          signal,
          notify: false,
        },
      ),
  });
}

/**
 * 待办跳转只使用已存在的真实模块页面；没有对应页面的类型不生成按钮。
 * 基础信息模块下的转学类待办进入转学管理，订阅审核进入服务模块。
 */
export function todoHref(type: TodoType): string | undefined {
  switch (type) {
    case "transfer_confirm":
    case "promotion_confirm":
      return "/m/base/transfers";
    case "subscription_review":
      return "/m/platform-admin/subscriptions";
    case "agent_grant_renewal":
      return "/m/base/agent-grants";
    case "tenant_delivery_confirm":
      return "/m/platform-admin/school-onboarding";
    default:
      return undefined;
  }
}

export function todoTypeLabel(type: TodoType): string {
  switch (type) {
    case "transfer_confirm":
      return "转学确认";
    case "promotion_confirm":
      return "升学转入确认";
    case "subscription_review":
      return "服务申请审核";
    case "tenant_delivery_confirm":
      return "学校库交付确认";
    case "agent_grant_renewal":
      return "代理商授权续期";
    default:
      return "待办";
  }
}
