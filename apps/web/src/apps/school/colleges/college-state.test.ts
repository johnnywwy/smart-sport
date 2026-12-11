import { collegeExample } from "@smart-sport/contracts";
import { expect, it } from "vitest";
import { majorFormSchema } from "./college-state";

it("专业表单只采用当前学院归属，复用共享契约必填与版本校验", () => {
  const create = majorFormSchema(collegeExample.id, false);
  const result = create.safeParse({
    name: " 体育教育 ",
    collegeId: "伪造外校归属",
    version: 99,
  });
  expect(result).toMatchObject({
    success: true,
    data: { name: "体育教育", collegeId: collegeExample.id },
  });
  expect(create.safeParse({ name: " " }).success).toBe(false);
  expect(create.safeParse({ name: "a".repeat(101) }).success).toBe(false);
  const edit = majorFormSchema(collegeExample.id, true);
  expect(edit.safeParse({ name: "体育教育" }).success).toBe(false);
  expect(edit.safeParse({ name: "体育教育", version: 3 })).toMatchObject({
    success: true,
    data: { collegeId: collegeExample.id, version: 3 },
  });
});
