import { expect, it } from "vitest";
import { row } from "./__tests__/fixtures";
import { classEditSchema, classEditValues, classNames } from "./class-state";

it("编辑只修改名称，忽略客户端传来的年级、班号和院系归属", () => {
  const schema = classEditSchema(row);
  const result = schema.safeParse({
    name: "  阳光班  ",
    version: 3,
    entryYear: 2000,
    stage: 4,
    classNo: 99,
  });
  expect(result.success).toBe(true);
  if (result.success)
    expect(result.data).toEqual({
      stage: row.stage,
      entryYear: row.entryYear,
      classNo: row.classNo,
      name: "阳光班",
      collegeId: null,
      majorId: null,
      status: 1,
      version: 3,
    });
  expect(classEditValues(row)).toMatchObject({
    name: "",
    gradeName: row.gradeName,
  });
});
it("清空名称恢复默认命名，超长名称及缺失版本不能提交", () => {
  const schema = classEditSchema(row);
  const parsed = schema.safeParse({ name: "   ", version: 0 });
  expect(parsed.success && parsed.data.name).toBe(null);
  expect(schema.safeParse({ name: "a".repeat(101), version: 0 }).success).toBe(
    false,
  );
  expect(schema.safeParse({ name: "测试" }).success).toBe(false);
  expect(schema.safeParse(null).success).toBe(false);
});
it("大学名称编辑保留原学院专业和停用状态", () => {
  const university = {
    ...row,
    stage: 4,
    status: 0 as const,
    college: { id: row.id, name: "体育学院" },
    major: { id: row.teachers[0]?.id ?? row.id, name: "体育教育" },
  };
  const parsed = classEditSchema(university).safeParse({
    name: "2026级体育教育",
    version: 2,
  });
  expect(parsed.success && parsed.data).toMatchObject({
    collegeId: university.college.id,
    majorId: university.major.id,
    status: 0,
  });
});
it("班主任与体育教师分别显示并去重，不混入其他任课", () => {
  const teacher = row.teachers[0];
  if (!teacher) throw new Error("缺少教师");
  const record = {
    ...row,
    teachers: [
      teacher,
      teacher,
      { ...teacher, name: "班主任", subject: "math", isHead: true },
      { ...teacher, name: "语文教师", subject: "chinese", isHead: false },
    ],
  };
  expect(classNames(record, "head")).toBe("班主任");
  expect(classNames(record, "pe")).toBe(teacher.name);
  expect(classNames({ ...record, teachers: [] }, "pe")).toBe("");
});
