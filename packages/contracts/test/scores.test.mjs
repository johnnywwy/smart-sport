import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createScoreRecordSchema,
  createScoreStandardSchema,
  scoreLevelForScore,
  studentScoreSummarySchema,
  updateScoreRecordSchema,
} from "../dist/index.js";

const yearId = "01900000-0000-7000-8000-000000000004";
const semesterId = "01900000-0000-7000-8000-000000000005";
const studentId = "01900000-0000-7000-8000-000000000006";

describe("成绩契约（T-225）", () => {
  it("等级按得分区间：90优秀、80良好、60及格", () => {
    assert.equal(scoreLevelForScore(95), "excellent");
    assert.equal(scoreLevelForScore(85), "good");
    assert.equal(scoreLevelForScore(60), "pass");
    assert.equal(scoreLevelForScore(59), "fail");
  });

  it("录入原始成绩必须非负且带学年学期", () => {
    assert.equal(
      createScoreRecordSchema.safeParse({
        studentId,
        academicYearId: yearId,
        semesterId,
        sportItemCode: "rope-skipping",
        rawValue: 120,
      }).success,
      true,
    );
    assert.equal(
      createScoreRecordSchema.safeParse({
        studentId,
        academicYearId: yearId,
        semesterId,
        sportItemCode: "rope-skipping",
        rawValue: -1,
      }).success,
      false,
    );
  });

  it("修改成绩至少改一项", () => {
    assert.equal(
      updateScoreRecordSchema.safeParse({ version: 1 }).success,
      false,
    );
    assert.equal(
      updateScoreRecordSchema.safeParse({ version: 1, rawValue: 100 }).success,
      true,
    );
  });

  it("评分标准区间上限必须大于下限", () => {
    assert.equal(
      createScoreStandardSchema.safeParse({
        sportItemCode: "rope-skipping",
        gender: 0,
        stageLabel: "小学",
        segments: [{ minRaw: 100, maxRaw: 50, score: 80 }],
      }).success,
      false,
    );
    assert.equal(
      createScoreStandardSchema.safeParse({
        sportItemCode: "rope-skipping",
        gender: 1,
        stageLabel: "小学",
        segments: [
          { minRaw: null, maxRaw: 50, score: 60 },
          { minRaw: 50, maxRaw: null, score: 90 },
        ],
      }).success,
      true,
    );
  });

  it("学生汇总无已测项目时总分为 null，不编造分数", () => {
    const parsed = studentScoreSummarySchema.parse({
      academicYearId: yearId,
      testedCount: 0,
      totalScore: null,
      level: null,
      items: [],
    });
    assert.equal(parsed.totalScore, null);
  });
});
