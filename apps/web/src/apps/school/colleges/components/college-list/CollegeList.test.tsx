import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { initialSchoolQuery } from "../../../../../shared/hooks/school-navigation";
import { MajorList } from "../major-list/MajorList";
import { CollegeList } from "./CollegeList";

it("左右学院专业列表使用各自真实新增能力，无权限不显示新增入口", () => {
  const props = {
    scopeKey: "身份:学校",
    data: { items: [], total: 0, page: 1, pageSize: 20 },
    query: initialSchoolQuery(),
    onQueryChange: () => {},
    onOpen: () => {},
    canImport: false,
    canExport: false,
    onImport: () => {},
    onExport: () => {},
    onRestore: () => {},
  };
  const left = renderToStaticMarkup(
    <CollegeList
      {...props}
      selectedId={null}
      onSelect={() => {}}
      canCreate={false}
    />,
  );
  expect(left).toContain("学院名称");
  expect(left).not.toContain("新增学院");
  expect(
    renderToStaticMarkup(
      <CollegeList
        {...props}
        selectedId={null}
        onSelect={() => {}}
        canCreate
      />,
    ),
  ).toContain("新增学院");
  const right = renderToStaticMarkup(
    <MajorList {...props} collegeName="体育学院" canCreate={false} />,
  );
  expect(right).toContain("所属学院");
  expect(right).toContain("体育学院");
  expect(right).not.toContain("新增专业");
  expect(
    renderToStaticMarkup(
      <MajorList {...props} collegeName="体育学院" canCreate />,
    ),
  ).toContain("新增专业");
});
