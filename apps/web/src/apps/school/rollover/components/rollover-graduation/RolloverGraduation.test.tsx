import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { RolloverGraduation } from "./RolloverGraduation";

it("毕业生去向展示人数，送对口选项已开放", () => {
  const html = renderToStaticMarkup(
    <RolloverGraduation
      value="graduate"
      graduating={208}
      onChange={() => {}}
    />,
  );
  expect(html).toContain("本次共有 208 名学生毕业");
  expect(html).toContain("只办毕业");
  expect(html).toContain("毕业并送到对口初中");
  expect(html).not.toContain("暂未开放");
});
