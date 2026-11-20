import { classWorkspaceOptionsExample } from "@smart-sport/contracts";
import { expect, it } from "vitest";
import { row } from "./__tests__/fixtures";
import {
  classCreateSchema,
  classEditSchema,
  classEditValues,
  classNames,
} from "./class-state";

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

const grades = [
  { code: 15, name: "五年级", stage: 1 as const, entryYear: 2022 },
];
it("新增从授权候选推导学段和入学年份，不接受篡改或候选外年级", () => {
  const schema = classCreateSchema(grades);
  const parsed = schema.safeParse({
    grade: 15,
    classNo: 5,
    name: "  阳光班  ",
    stage: 4,
    entryYear: 2000,
    collegeId: row.id,
  });
  expect(parsed.success && parsed.data).toEqual({
    stage: 1,
    entryYear: 2022,
    classNo: 5,
    name: "阳光班",
    collegeId: null,
    majorId: null,
    status: 1,
  });
  for (const value of [
    { grade: 16, classNo: 1, name: "" },
    { grade: 15, classNo: 0, name: "" },
    { grade: 15, classNo: 1.5, name: "" },
    { grade: 15, classNo: 1, name: "字".repeat(101) },
  ])
    expect(schema.safeParse(value).success).toBe(false);
  const absent = schema.safeParse({ grade: 16, classNo: 1, name: "" });
  expect(
    !absent.success &&
      absent.error.issues.some((issue) => issue.path[0] === "grade"),
  ).toBe(true);
});
it("空名称使用默认班名，候选清空或大学候选不能绕过本期开放范围", () => {
  const result = classCreateSchema(grades).safeParse({
    grade: 15,
    classNo: 2,
    name: " ",
  });
  expect(result.success && result.data.name).toBe(null);
  expect(
    classCreateSchema([]).safeParse({ grade: 15, classNo: 1 }).success,
  ).toBe(false);
  expect(
    classCreateSchema([
      { code: 41, name: "大一", stage: 4, entryYear: 2026 },
    ]).safeParse({ grade: 41, classNo: 1 }).success,
  ).toBe(false);
});
it("大学新增绑定候选年级学院专业，不接受跨学院或拼接越权组合", () => {
  const structure = classWorkspaceOptionsExample;
  const college = structure.colleges[0],
    major = structure.majors[0];
  if (!college || !major) throw new Error("缺少院系候选");
  const schema = classCreateSchema(structure.grades, structure);
  const values = {
    grade: 41,
    collegeId: college.id,
    majorId: major.id,
    classNo: 1,
    name: "",
    entryYear: 2000,
    stage: 1,
  };
  const parsed = schema.safeParse(values);
  expect(parsed.success && parsed.data).toMatchObject({
    stage: 4,
    entryYear: 2026,
    collegeId: college.id,
    majorId: major.id,
    name: null,
  });
  for (const extra of [
    { collegeId: row.id },
    { majorId: row.id },
    { grade: 42 },
    { majorId: "" },
  ])
    expect(schema.safeParse({ ...values, ...extra }).success).toBe(false);
  expect(
    classCreateSchema(structure.grades, {
      ...structure,
      colleges: [{ ...college, gradeCodes: [42] }],
    }).safeParse(values).success,
  ).toBe(false);
  expect(
    classCreateSchema(structure.grades, {
      ...structure,
      majors: [{ ...major, collegeId: row.id }],
    }).safeParse(values).success,
  ).toBe(false);
});
