import {
  type CreateOrganizationRequest,
  createOrganizationRequestSchema,
  type Organization,
  type OrganizationCapabilities,
  type PermissionCode,
  type UpdateOrganizationRequest,
  updateOrganizationRequestSchema,
} from "@smart-sport/contracts";
import type { TableQuery } from "../../../shared/components/data-table/types";
import type { FormSchema } from "../../../shared/components/schema-form/types";

export const organizationTypeNames: Record<Organization["type"], string> = {
  company: "平台公司",
  bureau: "教育局",
  agent: "代理商",
  school: "学校",
};

export const organizationStatusNames: Record<Organization["status"], string> = {
  0: "已停用",
  1: "启用",
};

/** 机构管理只维护教育局与代理商，其他组织类型不在筛选里出现。 */
export const organizationTypeFilters = (["bureau", "agent"] as const).map(
  (id) => ({ id, label: organizationTypeNames[id] }),
);

export const initialOrganizationQuery: TableQuery = {
  page: 1,
  pageSize: 20,
  keyword: "",
  filters: {},
  deleted: false,
};

export function organizationQueryString(query: TableQuery) {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  });
  if (query.keyword) params.set("keyword", query.keyword);
  const type = query.filters.type;
  if (type === "bureau" || type === "agent") params.set("type", type);
  const regionCode = query.filters.regionCode;
  if (regionCode) params.set("regionCode", regionCode);
  return params.toString();
}

/** 新增与修改能力来自服务端真实权限，查看范围不推断写权限。 */
export function organizationPermissions(
  capabilities?: OrganizationCapabilities,
): PermissionCode[] {
  return (capabilities?.allowedActions ?? []).map(
    (action) => `platform:org:${action}` as PermissionCode,
  );
}

export function organizationRegionLabel(row: Organization) {
  return row.regionName ?? "未限定";
}

/**
 * 新增使用判别联合（教育局必填区划、代理商可空），
 * 编辑沿用更新契约；客户端只做映射，规则仍来自共享契约。
 */
export function organizationFormSchema(
  editing: true,
): FormSchema<UpdateOrganizationRequest>;
export function organizationFormSchema(
  editing: false,
): FormSchema<CreateOrganizationRequest>;
export function organizationFormSchema(
  editing: boolean,
): FormSchema<CreateOrganizationRequest | UpdateOrganizationRequest> {
  return {
    safeParse(input: unknown) {
      const values =
        typeof input === "object" && input !== null
          ? (input as Record<string, unknown>)
          : {};
      const regionCode =
        typeof values.regionCode === "string" && values.regionCode
          ? values.regionCode
          : null;
      if (editing)
        return updateOrganizationRequestSchema.safeParse({
          name: values.name,
          regionCode,
          version: values.version,
        });
      return createOrganizationRequestSchema.safeParse({
        type: values.type,
        name: values.name,
        regionCode,
      });
    },
  };
}
