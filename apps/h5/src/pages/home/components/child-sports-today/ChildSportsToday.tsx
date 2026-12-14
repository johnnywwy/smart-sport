import { Button, Input, Spinner } from "@heroui/react";
import type { GuardianChild } from "@smart-sport/contracts";
import { useState } from "react";
import { Cell, CellGroup } from "../../../../shared/components/cell/Cell";
import {
  useClaimPersonalRope,
  usePersonalRopes,
  useUnbindPersonalRope,
} from "../../../../shared/hooks/mobile/use-personal-rope";
import { useGuardianToday } from "../../../../shared/hooks/mobile/use-teacher-sports";
import { formatShanghaiDateTime } from "../../../student/components/today-tasks/TodayTasks";
import "./ChildSportsToday.css";

/**
 * 家长看选中孩子的今日运动情况（T-223）：按绑定关系解析，只读展示
 * 项目、累计与要求、完成状态；同时支持家长代孩子绑定或解绑自购跳绳。
 */
export function ChildSportsToday({ child }: { child: GuardianChild }) {
  const query = useGuardianToday(child.schoolId, child.studentIndexId);
  const personalRopes = usePersonalRopes(true, child.schoolId);
  const claimMutation = useClaimPersonalRope(child.schoolId);
  const unbindMutation = useUnbindPersonalRope(child.schoolId);
  const [ropeCode, setRopeCode] = useState("");
  const [bindFeedback, setBindFeedback] = useState<string | null>(null);

  const handleBind = async () => {
    const code = ropeCode.trim();
    if (code.length < 2) {
      setBindFeedback("请输入或扫描跳绳编号");
      return;
    }
    setBindFeedback(null);
    try {
      await claimMutation.mutateAsync({ code });
      setRopeCode("");
      setBindFeedback(`已为 ${child.studentName} 绑定跳绳 ${code}`);
    } catch (e) {
      setBindFeedback(e instanceof Error ? e.message : "绑定失败，请重试");
    }
  };

  if (query.isLoading) {
    return (
      <p className="child-sports-today-state" role="status">
        <Spinner size="sm" /> 正在加载今日运动情况…
      </p>
    );
  }
  if (query.isError) {
    return (
      <div className="child-sports-today-state" role="alert">
        <span>{child.studentName}的今日运动情况加载失败。</span>
        <Button
          variant="secondary"
          size="sm"
          onPress={() => void query.refetch()}
        >
          重试
        </Button>
      </div>
    );
  }
  const data = query.data;
  const items = data?.items ?? [];
  const completedCount = items.filter((i) => i.completed).length;
  const pct =
    items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0;

  return (
    <section
      className="child-sports-today"
      aria-label={`${child.studentName}今日运动情况`}
    >
      <div className="child-sports-today-hero">
        <div className="child-sports-today-hero-top">
          <span>{child.studentName}今日运动进度</span>
          <span className="child-sports-today-pill">
            {completedCount}/{items.length} 项
          </span>
        </div>
        <h2>
          {items.length > 0
            ? `已完成 ${completedCount} / ${items.length} 项今日运动`
            : `${child.studentName}今日运动`}
        </h2>
        <div className="child-sports-progress-track" aria-hidden="true">
          <div
            className="child-sports-progress-fill"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="child-sports-today-hero-top">
          <span>本周已运动 {data?.weekSportDays ?? 0} 天</span>
          <span>打卡由孩子本人完成</span>
        </div>
      </div>

      <div className="child-sports-kpi-grid">
        <div className="child-sports-kpi-card">
          <span className="child-sports-kpi-label">本周运动</span>
          <strong className="child-sports-kpi-val">
            {data?.weekSportDays ?? 0} 天
          </strong>
          <span className="child-sports-kpi-sub">持续运动中</span>
        </div>
        <div className="child-sports-kpi-card">
          <span className="child-sports-kpi-label">今日任务</span>
          <strong className="child-sports-kpi-val">
            {completedCount}/{items.length}
          </strong>
          <span className="child-sports-kpi-sub">成绩可在底部「成绩」查看</span>
        </div>
      </div>

      {items.length === 0 ? (
        <p className="child-sports-today-empty">
          今天还没有下发到该班级的运动任务。
        </p>
      ) : (
        <CellGroup>
          {items.map((item) => {
            const unit = item.requirementType === "duration" ? "秒" : "次";
            return (
              <Cell
                key={item.deliveryId}
                title={item.sportItemName}
                value={item.completed ? "已完成" : "未完成"}
                description={`已交 ${item.submittedValue}${unit} / 要求 ${item.requirementValue}${unit} · ${item.className} · 截止 ${formatShanghaiDateTime(item.deadline)}`}
              />
            );
          })}
        </CellGroup>
      )}

      <div className="child-sports-rope-card">
        <h3 className="child-sports-rope-title">
          {child.studentName}的自购跳绳
        </h3>
        {(personalRopes.data?.items ?? []).length > 0 && (
          <CellGroup>
            {(personalRopes.data?.items ?? []).map((rope) => (
              <div key={rope.id} className="child-sports-rope-row">
                <Cell
                  title={rope.deviceSn}
                  value={
                    rope.battery != null ? `电量 ${rope.battery}%` : "已绑定"
                  }
                  description={
                    rope.ownerStudentName
                      ? `绑定给：${rope.ownerStudentName}`
                      : "个人专属跳绳"
                  }
                />
                {rope.allowedActions.includes("unbind") && (
                  <div className="child-sports-rope-actions">
                    <Button
                      size="sm"
                      variant="ghost"
                      isDisabled={unbindMutation.isPending}
                      onPress={() =>
                        void unbindMutation.mutateAsync({
                          deviceId: rope.id,
                          version: rope.version,
                        })
                      }
                    >
                      解绑
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </CellGroup>
        )}
        <div className="child-sports-rope-bind-row">
          <Input
            aria-label="自购跳绳编号"
            placeholder="输入或扫描绳柄编号绑定"
            value={ropeCode}
            onChange={(e) => setRopeCode(e.target.value)}
          />
          <Button
            size="sm"
            variant="primary"
            isDisabled={claimMutation.isPending}
            onPress={() => void handleBind()}
          >
            绑定跳绳
          </Button>
        </div>
        {bindFeedback && (
          <p role="status" className="child-sports-rope-feedback">
            {bindFeedback}
          </p>
        )}
      </div>
    </section>
  );
}
