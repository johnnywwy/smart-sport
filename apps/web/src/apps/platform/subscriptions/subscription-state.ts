import {
  type SubscriptionRequestCreate,
  type SubscriptionRequestStatus,
  type SubscriptionRequestType,
  type SubscriptionStatus,
  subscriptionRequestCreateSchema,
} from "@smart-sport/contracts";
import type { TableQuery } from "../../../shared/components/data-table/types";
import type { FormSchema } from "../../../shared/components/schema-form/types";

export const subscriptionStatusNames: Record<SubscriptionStatus, string> = {
  trial: "试用",
  active: "服务中",
  grace: "宽限期",
  suspended: "已停用",
};

export const subscriptionStatusFilters = (
  Object.keys(subscriptionStatusNames) as SubscriptionStatus[]
).map((id) => ({ id, label: subscriptionStatusNames[id] }));

export const subscriptionRequestTypeNames: Record<
  SubscriptionRequestType,
  string
> = {
  open: "开通",
  renew: "续约",
  change: "变更应用",
};

export const subscriptionRequestStatusNames: Record<
  SubscriptionRequestStatus,
  string
> = {
  pending: "待审核",
  approved: "已通过",
  rejected: "已驳回",
  cancelled: "已取消",
};

export const initialSubscriptionQuery: TableQuery = {
  page: 1,
  pageSize: 20,
  keyword: "",
  filters: {},
  deleted: false,
};

export function subscriptionQueryString(query: TableQuery) {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  });
  if (query.keyword) params.set("keyword", query.keyword);
  const status = query.filters.status;
  if (typeof status === "string" && status) params.set("status", status);
  const expiringInDays = query.filters.expiringInDays;
  if (typeof expiringInDays === "string" && expiringInDays)
    params.set("expiringInDays", expiringInDays);
  return params.toString();
}

/** 服务期与申请都按上海日期展示，空值统一显示为占位符。 */
export function formatShanghaiDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    dateStyle: "medium",
  }).format(new Date(value));
}

export function formatShanghaiDateTime(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

/** 日期输入需要 YYYY-MM-DD，不能用本地化展示格式。 */
export function dateInputValue(value: string | null) {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));
}

export type SubscriptionRequestFormValues = {
  type: SubscriptionRequestType;
  contractNo: string;
  serviceStart: string;
  serviceEnd: string;
  graceDays: number;
};

/**
 * 表单只收集目标配置；基础应用随服务期自动带上，
 * 当前版本学校可售应用只有基础应用，暂不提供额外应用勾选。
 */
export function subscriptionRequestFormSchema(
  salesIdentityId: string | null,
): FormSchema<SubscriptionRequestCreate> {
  return {
    safeParse: (input) => {
      const raw = (input ?? {}) as Record<string, unknown>;
      const serviceStart =
        typeof raw.serviceStart === "string" ? raw.serviceStart : "";
      const serviceEnd =
        typeof raw.serviceEnd === "string" ? raw.serviceEnd : "";
      const contractNo =
        typeof raw.contractNo === "string" && raw.contractNo.trim()
          ? raw.contractNo.trim()
          : null;
      const source = contractNo ? ("contract" as const) : ("trial" as const);
      return subscriptionRequestCreateSchema.safeParse({
        type: raw.type,
        contractNo,
        serviceStart,
        serviceEnd,
        graceDays: Number(raw.graceDays),
        salesIdentityId,
        apps: [
          {
            code: "school",
            startDate: serviceStart,
            endDate: serviceEnd,
            source,
          },
          {
            code: "org",
            startDate: serviceStart,
            endDate: serviceEnd,
            source,
          },
        ],
      });
    },
  };
}
