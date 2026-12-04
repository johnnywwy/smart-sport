import type { Organization } from "@smart-sport/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { initialOrganizationQuery } from "../../organization-state";
import { OrganizationList } from "./OrganizationList";

const base = {
  identityId: "身份甲",
  total: 0,
  query: initialOrganizationQuery,
  onQueryChange: () => {},
  onCreate: () => {},
  onEdit: () => {},
  onToggle: () => {},
  status: { loading: false, error: false, onRetry: () => {} },
};

it("新增机构入口只在真实新增能力下出现", () => {
  const without = renderToStaticMarkup(
    <OrganizationList {...base} data={[]} permissions={[]} />,
  );
  expect(without).toContain("机构管理");
  expect(without).not.toContain("新增机构");
  const withCreate = renderToStaticMarkup(
    <OrganizationList
      {...base}
      data={[]}
      permissions={["platform:org:create"]}
    />,
  );
  expect(withCreate).toContain("新增机构");
});

it("行操作由行能力决定，不向只读行下发点不开的按钮", () => {
  const row: Organization = {
    id: "019a9a40-0000-7000-8000-000000000001",
    type: "bureau",
    name: "杭州市教育局",
    regionCode: "330100",
    regionName: "杭州市",
    status: 1,
    version: 0,
    allowedActions: ["update", "toggle"],
  };
  const editable = renderToStaticMarkup(
    <OrganizationList
      {...base}
      data={[row]}
      permissions={["platform:org:update"]}
    />,
  );
  expect(editable).toContain("教育局");
  expect(editable).toContain("杭州市");
  expect(editable).toContain("编辑");
  expect(editable).toContain("启用 / 停用");

  const readOnly = renderToStaticMarkup(
    <OrganizationList
      {...base}
      data={[{ ...row, allowedActions: [] }]}
      permissions={["platform:org:update"]}
    />,
  );
  expect(readOnly).not.toContain("启用 / 停用");
});
