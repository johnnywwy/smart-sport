import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TablePagination } from "./components/table-pagination/TablePagination";
import { TableRowActions } from "./components/table-row-actions/TableRowActions";
import { DataTable } from "./DataTable";
import type { DataTableProps, TableRecord } from "./types";

const props: DataTableProps<TableRecord & { name: string }> = {
  scopeKey: "identity:school",
  config: {
    title: "成员账号",
    permissions: ["org:member:view"],
    columns: [{ id: "name", label: "姓名", render: (item) => item.name }],
    rowLabel: (item) => item.name,
    actions: [
      {
        id: "create",
        label: "新增成员",
        permission: "org:member:create",
        onPress: () => {},
      },
      {
        id: "export",
        label: "导出",
        permission: "org:member:export",
        onPress: () => {},
      },
    ],
    recycleBin: true,
    batchDelete: {
      permission: "org:member:delete",
      onPress: () => {},
    },
  },
  data: { items: [], page: 1, pageSize: 20, total: 0 },
  query: {
    page: 1,
    pageSize: 20,
    keyword: "",
    filters: {},
    deleted: false,
  },
  onQueryChange: () => {},
};
describe("通用列表渲染", () => {
  it("只读权限不显示新增、导出和批量删除", () => {
    const markup = renderToStaticMarkup(<DataTable {...props} />);
    expect(markup).not.toContain("新增成员");
    expect(markup).not.toContain(">导出<");
    expect(markup).not.toContain("批量删除");
    expect(markup).toContain("回收站");
    expect(markup).toContain("暂无数据");
  });
  it("按具体权限显示顶部操作", () => {
    const markup = renderToStaticMarkup(
      <DataTable
        {...props}
        config={{
          ...props.config,
          permissions: ["org:member:create", "org:member:delete"],
        }}
      />,
    );
    expect(markup).toContain("新增成员");
    expect(markup).toContain("选择本页可删除记录");
    expect(markup).not.toContain(">导出<");
  });
  it("接口不支持关键字查询时关闭搜索框并保留状态筛选", () => {
    const markup = renderToStaticMarkup(
      <DataTable
        {...props}
        config={{
          ...props.config,
          searchable: false,
          filters: [
            {
              id: "status",
              label: "开通进度",
              options: [{ id: "draft", label: "草稿" }],
            },
          ],
        }}
      />,
    );
    expect(markup).not.toContain('type="search"');
    expect(markup).toContain("开通进度");
    expect(markup).toContain("查询");
  });
  it("行操作只显示该行 allowedActions 授予的动作", () => {
    const markup = renderToStaticMarkup(
      <TableRowActions
        item={{ id: "row", allowedActions: ["view"] }}
        disabled={false}
        actions={[
          { action: "view", label: "查看", onPress: () => {} },
          { action: "update", label: "编辑", onPress: () => {} },
          { action: "delete", label: "删除", onPress: () => {} },
        ]}
      />,
    );
    expect(markup).toContain("查看");
    expect(markup).not.toContain("编辑");
    expect(markup).not.toContain("删除");
  });
  it("回收站不显示新增或批量删除，恢复由行权限控制", () => {
    const markup = renderToStaticMarkup(
      <DataTable
        {...props}
        query={{ ...props.query, deleted: true }}
        config={{
          ...props.config,
          permissions: ["org:member:create", "org:member:delete"],
        }}
      />,
    );
    expect(markup).not.toContain("新增成员");
    expect(markup).not.toContain("批量删除");
    expect(markup).toContain("已删除的记录");
  });
  it("加载与错误状态不误显示为空列表", () => {
    const loading = renderToStaticMarkup(
      <DataTable {...props} status={{ loading: true }} />,
    );
    expect(loading).toContain("正在加载");
    expect(loading).not.toContain("暂无数据");
    const error = renderToStaticMarkup(
      <DataTable {...props} status={{ error: true, onRetry: () => {} }} />,
    );
    expect(error).toContain("加载失败");
    expect(error).toContain("重新加载");
    expect(error).not.toContain("暂无数据");
  });
  it("加载或失败时隐藏旧数据，避免继续操作过期记录", () => {
    for (const status of [{ loading: true }, { error: true }]) {
      const markup = renderToStaticMarkup(
        <DataTable
          {...props}
          data={{
            ...props.data,
            items: [{ id: "old-row", name: "过期记录", allowedActions: [] }],
          }}
          status={status}
        />,
      );
      expect(markup).not.toContain("过期记录");
    }
  });
  it("恢复操作同样按行授权，未授权的记录不显示恢复按钮", () => {
    for (const allowedActions of [[], ["restore"]]) {
      const markup = renderToStaticMarkup(
        <TableRowActions
          item={{ id: "deleted-row", allowedActions }}
          actions={[{ action: "restore", label: "恢复", onPress: () => {} }]}
          disabled={false}
        />,
      );
      expect(markup.includes("恢复")).toBe(allowedActions.includes("restore"));
    }
  });
});

describe("列表分页布局", () => {
  it("总数在左侧组外，右侧先每页条数再页码", () => {
    const markup = renderToStaticMarkup(
      <TablePagination
        query={props.query}
        total={1234}
        disabled={false}
        onChange={() => {}}
      />,
    );
    const summary = markup.indexOf("共 1,234 条");
    const controls = markup.indexOf('class="data-table-pagination-controls"');
    const pageSize = markup.indexOf('aria-label="每页条数"');
    const previous = markup.indexOf('aria-label="上一页"');
    expect(summary).toBeGreaterThan(-1);
    expect(controls).toBeGreaterThan(summary);
    expect(pageSize).toBeGreaterThan(controls);
    expect(previous).toBeGreaterThan(pageSize);
  });
});

it("侧栏布局保留统一标题筛选及分页，只读详情不会增加行写权限", () => {
  const markup = renderToStaticMarkup(
    <DataTable
      {...props}
      sidebar={<aside aria-label="字典分类">分类内容</aside>}
      config={{
        ...props.config,
        recycleBin: false,
        rowDetails: { label: "查看详情", onPress: () => {} },
      }}
      data={{
        ...props.data,
        items: [{ id: "builtin", name: "内置选项", allowedActions: [] }],
        total: 1,
      }}
    />,
  );
  expect(markup).toContain("data-table-workspace");
  expect(markup).toContain("data-table-main");
  const mainIndex = markup.indexOf("data-table-main");
  const gridIndex = markup.indexOf("data-table-grid");
  const paginationIndex = markup.indexOf("data-table-pagination");
  const summaryIndex = markup.indexOf("共 1 条");
  expect(mainIndex).toBeGreaterThan(-1);
  expect(gridIndex).toBeGreaterThan(mainIndex);
  expect(paginationIndex).toBeGreaterThan(gridIndex);
  expect(summaryIndex).toBeGreaterThan(gridIndex);
  expect(markup).toContain("分类内容");
  expect(markup).toContain("查看详情");
  expect(markup).not.toContain("批量删除");
  expect(markup).not.toContain("确认删除");
});

it("只读详情入口不要求行级写权限", () => {
  const markup = renderToStaticMarkup(
    <TableRowActions
      item={{ id: "readonly-row", allowedActions: [] }}
      actions={[]}
      details={{ label: "查看详情", onPress: () => {} }}
      disabled={false}
    />,
  );
  expect(markup).toContain("查看详情");
});
