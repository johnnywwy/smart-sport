import { teachingClassExample } from "@smart-sport/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { initialTeachingClassQuery } from "../../hooks/teaching-class-requests";
import { TeachingClassList } from "./TeachingClassList";

it("教学班列表按真实能力显示新增与导出按钮并渲染任课与人数", () => {
  const props = {
    scopeKey: "身份:学校",
    data: {
      items: [teachingClassExample],
      total: 1,
      page: 1,
      pageSize: 20,
    },
    query: initialTeachingClassQuery(),
    onQueryChange: () => {},
    onOpen: () => {},
    onManageStudents: () => {},
    onImport: () => {},
    onExport: () => {},
  };
  const readonlyHtml = renderToStaticMarkup(
    <TeachingClassList
      {...props}
      canCreate={false}
      canImport={false}
      canExport={false}
    />,
  );
  expect(readonlyHtml).toContain("初三篮球选修班");
  expect(readonlyHtml).toContain("示例教师");
  expect(readonlyHtml).toContain("24 人");
  expect(readonlyHtml).not.toContain("新增教学班");
  expect(readonlyHtml).not.toContain(">导入<");
  expect(readonlyHtml).not.toContain(">导出<");

  const writableHtml = renderToStaticMarkup(
    <TeachingClassList {...props} canCreate canImport canExport />,
  );
  expect(writableHtml).toContain("新增教学班");
  expect(writableHtml).toContain("导入");
  expect(writableHtml).toContain("导出");
});
