import { teacherExample } from "@smart-sport/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { initialTeacherQuery } from "../../hooks/teacher-requests";
import { TeacherList } from "./TeacherList";

it("教师列表展示脱敏号码且不伪造写操作", () => {
  const html = renderToStaticMarkup(
    <TeacherList
      scopeKey="actor:school"
      data={{ items: [teacherExample], total: 1, page: 1, pageSize: 20 }}
      query={initialTeacherQuery()}
      onQueryChange={() => {}}
    />,
  );
  expect(html).toContain("138****0000");
  expect(html).toContain("教师管理");
  expect(html).not.toContain("新增教师");
  expect(html).not.toContain("设置任课");
  expect(html).not.toContain("编辑");
});

it("教师列表按 allowedActions 显示编辑和停用按钮", () => {
  const html = renderToStaticMarkup(
    <TeacherList
      scopeKey="actor:school"
      data={{
        items: [{ ...teacherExample, allowedActions: ["update", "delete"] }],
        total: 1,
        page: 1,
        pageSize: 20,
      }}
      query={initialTeacherQuery()}
      onQueryChange={() => {}}
    />,
  );
  expect(html).toContain("设置任课");
  expect(html).toContain("编辑");
  expect(html).toContain("停用");
});
