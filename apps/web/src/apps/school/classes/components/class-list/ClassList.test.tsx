import { classWorkspaceOptionsExample } from "@smart-sport/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { TableRowActions } from "../../../../../shared/components/data-table/components/table-row-actions/TableRowActions";
import { row } from "../../__tests__/fixtures";
import { initialClassQuery } from "../../class-state";
import { ClassList } from "./ClassList";

it("保留设计稿列和标题旁学校，未就绪操作不伪造入口", () => {
  const markup = renderToStaticMarkup(
    <ClassList
      scopeKey="actor:school:term"
      headingAccessory={<span>当前学校：示例学校</span>}
      data={{ items: [], total: 0, page: 1, pageSize: 20 }}
      query={initialClassQuery()}
      onQueryChange={() => {}}
      onOpen={() => {}}
    />,
  );
  for (const name of [
    "班级管理",
    "当前学校：示例学校",
    "入学年份",
    "班主任",
    "体育教师",
    "学生数",
    "班级名称",
    "暂无数据",
  ])
    expect(markup).toContain(name);
  expect(markup).toMatch(/maxlength="100"/i);
  for (const name of ["新增班级", ">导入<", ">导出<", ">院系专业<"])
    expect(markup).not.toContain(name);
});
it("大学空列表仍有院系专业列和联动筛选，不因本页数据而丢列", () => {
  const markup = renderToStaticMarkup(
    <ClassList
      scopeKey="大学"
      isUniversity
      structure={classWorkspaceOptionsExample}
      data={{ items: [], total: 0, page: 1, pageSize: 20 }}
      query={initialClassQuery()}
      onQueryChange={() => {}}
      onOpen={() => {}}
    />,
  );
  for (const text of ["院系 / 专业", "全部年级", "全部学院", "全部专业"])
    expect(markup).toContain(text);
  expect(markup).not.toContain("新增班级");
});
it("行操作按服务端allowedActions显示，只读仍可查看详情", () => {
  const props = {
    details: { label: "详情", onPress: () => {} },
    actions: [
      { action: "update", label: "编辑", onPress: () => {} },
      { action: "delete", label: "删除", onPress: () => {} },
    ],
    disabled: false,
  };
  const readonly = renderToStaticMarkup(
    <TableRowActions {...props} item={row} />,
  );
  expect(readonly).toContain("详情");
  expect(readonly).not.toContain("编辑");
  expect(readonly).not.toContain("删除");
  const editing = renderToStaticMarkup(
    <TableRowActions
      {...props}
      item={{ ...row, allowedActions: ["update"] }}
    />,
  );
  expect(editing).toContain("编辑");
  expect(editing).not.toContain("删除");
});

it("新增入口由服务端能力控制，年级筛选显示真实名称", () => {
  const markup = renderToStaticMarkup(
    <ClassList
      scopeKey="school"
      data={{ items: [], total: 0, page: 1, pageSize: 20 }}
      query={initialClassQuery()}
      onQueryChange={() => {}}
      onOpen={() => {}}
      canCreate
      grades={[{ code: 15, name: "五年级", stage: 1, entryYear: 2022 }]}
    />,
  );
  expect(markup).toContain("新增班级");
  expect(markup).toContain("全部年级");
  expect(markup).not.toContain("六年级");
});
