import type { Transfer } from "@smart-sport/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { initialTransferQuery } from "../../hooks/transfers-requests";
import { TransferList } from "./TransferList";

const base: Transfer = {
  id: "0193a000-0000-7000-8000-000000000001",
  no: "ZX-2026-000007",
  status: "pending",
  direction: "out",
  studentName: "孙浩然",
  maskedIdNo: "330***********9753",
  fromSchoolName: "西湖第一小学",
  toSchoolName: "滨江第二小学",
  createdAt: "2026-11-08T00:00:00.000Z",
  decidedAt: null,
  comment: null,
  version: 0,
  allowedActions: ["approve", "reject"],
};

const inbound: Transfer = {
  ...base,
  id: "0193a000-0000-7000-8000-000000000002",
  no: "ZX-2026-000005",
  direction: "in",
  studentName: "李思琪",
  allowedActions: ["cancel"],
};

const approved: Transfer = {
  ...base,
  id: "0193a000-0000-7000-8000-000000000003",
  no: "ZX-2026-000002",
  status: "approved",
  direction: "in",
  studentName: "周一鸣",
  decidedAt: "2026-11-10T00:00:00.000Z",
  comment: "同意",
  allowedActions: [],
};

function render(canCreate: boolean) {
  return renderToStaticMarkup(
    <TransferList
      scopeKey="身份:学校"
      data={{
        items: [base, inbound, approved],
        total: 3,
        page: 1,
        pageSize: 20,
      }}
      query={initialTransferQuery()}
      onQueryChange={() => {}}
      canCreate={canCreate}
      onCreate={() => {}}
      onOpen={() => {}}
    />,
  );
}

it("转学列表按行状态给出同意、拒绝、撤回与查看", () => {
  const html = render(true);
  expect(html).toContain("ZX-2026-000007");
  expect(html).toContain("滨江第二小学");
  expect(html).toContain("待本校确认");
  expect(html).toContain("等待对方确认");
  expect(html).toContain("同意");
  expect(html).toContain("拒绝");
  expect(html).toContain("撤回");
  expect(html).toContain("查看");
  expect(html).toContain(">发起转入<");
});

it("只读角色不显示发起转入", () => {
  const html = render(false);
  expect(html).not.toContain(">发起转入<");
  expect(html).toContain("ZX-2026-000005");
});
