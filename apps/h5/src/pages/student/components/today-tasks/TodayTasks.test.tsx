import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SportSubmitDialog } from "../sport-submit-dialog/SportSubmitDialog";
import { formatShanghaiDateTime, unitOf } from "./TodayTasks";

describe("学生今日任务展示（T-222）", () => {
  it("时长单位为秒，次数单位为次", () => {
    expect(unitOf({ requirementType: "duration" })).toBe("秒");
    expect(unitOf({ requirementType: "count" })).toBe("次");
  });

  it("截止时间按上海时区显示", () => {
    const text = formatShanghaiDateTime("2026-12-11T02:00:00.000Z");
    expect(text).toContain("12/11");
    expect(text).toContain("10:00");
  });

  it("打卡弹层关闭时不渲染输入内容", () => {
    const markup = renderToString(
      <SportSubmitDialog
        open={false}
        title="跳绳打卡"
        unit="次"
        pending={false}
        error={null}
        onClose={() => {}}
        onSubmit={() => {}}
      />,
    );
    expect(markup).not.toContain("确认打卡");
  });
});
