import {
  type CreateScoreRecord,
  type CreateScoreStandard,
  createScoreRecordSchema,
  createScoreStandardSchema,
  type ScoreLevel,
  type ScoreRecordListItem,
  scoreLevelLabels,
  type UpdateScoreRecord,
  updateScoreRecordSchema,
} from "@smart-sport/contracts";

export type ScoreTarget =
  | { mode: "create-record" }
  | { mode: "create-standard" }
  | { mode: "update-record"; id: string }
  | { mode: "publish"; id: string };

export function scoreLevelLabel(level: ScoreLevel | null | undefined) {
  return level ? scoreLevelLabels[level] : "—";
}

/** 录入/修改表单校验：直接复用 contracts schema，不另造前端规则。 */
export function createScoreRecordFormSchema() {
  return createScoreRecordSchema;
}
export function updateScoreRecordFormSchema() {
  return updateScoreRecordSchema;
}
export function createScoreStandardFormSchema() {
  return createScoreStandardSchema;
}

export type ScoreStudentOption = {
  id: string;
  label: string;
};

export function studentOptionLabel(row: {
  id: string;
  studentNo: string;
  name: string;
}) {
  return `${row.name}（${row.studentNo}）`;
}

export function recordRowLabel(row: ScoreRecordListItem) {
  return `${row.studentName} · ${row.sportItemName}`;
}

export function genderLabel(gender: 0 | 1 | 2) {
  return gender === 0 ? "不分性别" : gender === 1 ? "男" : "女";
}

/** 标准区间行与校验无关：表单把每行 min/max/score 收集后统一走契约校验。 */
export type StandardSegmentDraft = {
  minRaw: string;
  maxRaw: string;
  score: string;
};

export function parseSegments(drafts: StandardSegmentDraft[]) {
  return drafts.map((d) => ({
    minRaw: d.minRaw === "" ? null : Number(d.minRaw),
    maxRaw: d.maxRaw === "" ? null : Number(d.maxRaw),
    score: d.score === "" ? Number.NaN : Number(d.score),
  }));
}

export type { CreateScoreRecord, CreateScoreStandard, UpdateScoreRecord };
