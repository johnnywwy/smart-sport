import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { RolloverAssignments } from "./RolloverAssignments";

it("任课安排展示跟班走与清空两种方式", () => {
  const html = renderToStaticMarkup(
    <RolloverAssignments value="follow" onChange={() => {}} />,
  );
  expect(html).toContain("新学年的任课安排");
  expect(html).toContain("教师跟班走");
  expect(html).toContain("全部清空，重新安排");
});
