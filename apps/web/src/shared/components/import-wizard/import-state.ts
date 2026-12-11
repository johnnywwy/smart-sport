import type {
  ImportFeature,
  ImportPreview,
  ImportPreviewRow,
} from "@smart-sport/contracts";

export const IMPORT_MAX_BYTES = 20 * 1024 * 1024;
export const IMPORT_ACCEPT = ".xlsx";

export type ImportFeatureMeta = {
  key: ImportFeature;
  title: string;
  permission: string;
  templateColumns: readonly string[];
  optionalColumns: readonly string[];
  rules: readonly string[];
  /** 学生、行政班、教学班与成绩导入必须带学年学期上下文。 */
  requiresCalendar: boolean;
};

export const importFeatureMeta: Record<ImportFeature, ImportFeatureMeta> = {
  student: {
    key: "student",
    title: "批量导入学生",
    permission: "school:student:import",
    templateColumns: [
      "学号",
      "姓名",
      "性别",
      "出生日期",
      "证件类型",
      "证件号",
      "班级显示名",
    ],
    optionalColumns: [],
    rules: [
      "按班级显示名匹配行政班；也可用“学段 + 入学年份 + 班号”替代。",
      "学号或证件号在本校已存在的学生不会重复建档。",
      "在其他学校在读的学生不能直接导入，需要先发起转学。",
    ],
    requiresCalendar: true,
  },
  class: {
    key: "class",
    title: "批量导入行政班",
    permission: "school:class:import",
    templateColumns: ["学段", "入学年份", "班号"],
    optionalColumns: ["名称", "学院ID", "专业ID"],
    rules: [
      "学段使用 1 小学、2 初中、3 高中、4 大学。",
      "同一学段与入学年份下，班号不能重复。",
      "大学行政班可填写学院ID、专业ID，二者需匹配。",
    ],
    requiresCalendar: true,
  },
  teacher: {
    key: "teacher",
    title: "批量导入教师",
    permission: "school:teacher:import",
    templateColumns: ["姓名", "性别", "手机号", "任教班级"],
    optionalColumns: ["用户名", "职务"],
    rules: [
      "手机号用于加密存储与生成默认登录账号 teacher_手机号。",
      "任教班级按显示名匹配，未匹配的班级行会被跳过。",
      "已有账号的手机号会追加本校教师身份，不会新建账号。",
    ],
    requiresCalendar: false,
  },
  "teaching-class": {
    key: "teaching-class",
    title: "批量导入教学班",
    permission: "school:teaching-class:import",
    templateColumns: ["教学班名称"],
    optionalColumns: ["运动项目"],
    rules: [
      "教学班归属当前学年与学期，名称不能为空。",
      "运动项目可留空，例如 basketball、football。",
    ],
    requiresCalendar: true,
  },
  college: {
    key: "college",
    title: "批量导入学院",
    permission: "school:college:import",
    templateColumns: ["学院名称"],
    optionalColumns: ["排序"],
    rules: ["学院名称在本校内不能重复，排序留空时默认为 0。"],
    requiresCalendar: false,
  },
  score: {
    key: "score",
    title: "批量导入成绩",
    permission: "school:score:import",
    templateColumns: ["学号", "姓名", "项目编码", "原始成绩"],
    optionalColumns: ["是否发布"],
    rules: [
      "按学号定位学生并核对姓名，姓名不一致整行失败。",
      "必须填写当前学年学期；同一学生同一项目在文件内不能重复。",
      "原始成绩必须为非负数；是否发布只能填“是”或“否”，留空按未发布。",
      "导入复用任教、启用项目与评分标准算分，非任教学生整行失败。",
    ],
    requiresCalendar: true,
  },
  major: {
    key: "major",
    title: "批量导入专业",
    permission: "school:college:import",
    templateColumns: ["专业名称", "所属学院"],
    optionalColumns: [],
    rules: ["所属学院按名称匹配本校已有学院，专业名称在学院内不能重复。"],
    requiresCalendar: false,
  },
};

export type ImportStep = "upload" | "preview" | "result";

export function nextStep(step: ImportStep): ImportStep {
  if (step === "upload") return "preview";
  if (step === "preview") return "result";
  return "result";
}

export function previousStep(step: ImportStep): ImportStep {
  if (step === "result") return "preview";
  return "upload";
}

export function validateImportFile(file: {
  name: string;
  size: number;
}): string | null {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xls"))
    return "不再支持 .xls 老格式，请另存为 .xlsx 后重新上传。";
  if (!name.endsWith(".xlsx")) return "仅支持 .xlsx 文件。";
  if (file.size > IMPORT_MAX_BYTES) return "单个文件不能超过 20 MB。";
  if (file.size === 0) return "文件内容为空。";
  return null;
}

/** 服务端要求错误与重复行为 0 才允许确认，前端按同一规则禁用按钮。 */
export function canConfirm(preview: ImportPreview): boolean {
  return preview.valid > 0 && preview.invalid === 0 && preview.duplicate === 0;
}

export function confirmBlockedReason(preview: ImportPreview): string | null {
  if (preview.valid === 0) return "没有可导入的行，请修正后重新上传。";
  if (preview.invalid > 0 || preview.duplicate > 0)
    return `有 ${preview.invalid + preview.duplicate} 行需要修正，请修改后重新上传。`;
  return null;
}

export function previewRowStatusLabel(
  status: ImportPreviewRow["status"],
): string {
  switch (status) {
    case "valid":
      return "可导入";
    case "duplicate":
      return "文件内重复";
    case "skipped":
      return "跳过";
    default:
      return "有问题";
  }
}

export function templateHeaderLine(meta: ImportFeatureMeta): string {
  return [...meta.templateColumns, ...meta.optionalColumns].join("\t");
}
