import { Button, Spinner } from "@heroui/react";
import { useState } from "react";
import { Cell, CellGroup } from "../../../../shared/components/cell/Cell";
import { useSportItems } from "../../../../shared/hooks/mobile/use-student-sports";
import { RopeSessions } from "../rope-simulator/RopeSessions";
import { SportRecords } from "../sport-records/SportRecords";
import { TodayTasks } from "../today-tasks/TodayTasks";
import "./StudentSports.css";

type SportsTab = "rope" | "tasks" | "records";

/**
 * 学生运动页（T-222 / T-234）：顶部三段胶囊切换：智能跳绳 / 今日任务 / 运动记录。
 */
export function StudentSports() {
  const [tab, setTab] = useState<SportsTab>("rope");
  const items = useSportItems();

  return (
    <div className="student-sports">
      <div
        className="student-sports-seg"
        role="tablist"
        aria-label="学生运动切换"
      >
        {(
          [
            { id: "rope", label: "智能跳绳" },
            { id: "tasks", label: "今日任务" },
            { id: "records", label: "运动记录" },
          ] as const
        ).map((t) => (
          <Button
            key={t.id}
            variant="ghost"
            className={
              tab === t.id
                ? "student-sports-seg-btn student-sports-seg-btn--active"
                : "student-sports-seg-btn"
            }
            onPress={() => setTab(t.id)}
          >
            {t.label}
          </Button>
        ))}
      </div>

      {tab === "rope" ? (
        <section aria-label="跳绳场次">
          <RopeSessions />
        </section>
      ) : tab === "tasks" ? (
        <>
          <section aria-label="今日任务">
            <h2 className="student-sports-title">今日任务</h2>
            <TodayTasks />
          </section>
          <section aria-label="运动项目">
            <h2 className="student-sports-title">运动项目</h2>
            {items.isLoading ? (
              <p className="student-sports-state" role="status">
                <Spinner size="sm" /> 正在加载运动项目…
              </p>
            ) : items.isError ? (
              <div className="student-sports-state" role="alert">
                <span>运动项目加载失败。</span>
                <Button
                  variant="secondary"
                  size="sm"
                  onPress={() => void items.refetch()}
                >
                  重试
                </Button>
              </div>
            ) : (items.data?.length ?? 0) === 0 ? (
              <p className="student-sports-empty">学校还没有启用的运动项目。</p>
            ) : (
              <CellGroup>
                {(items.data ?? []).map((item) => (
                  <Cell key={item.code} title={item.name} value={item.unit} />
                ))}
              </CellGroup>
            )}
          </section>
        </>
      ) : (
        <section aria-label="我的运动记录">
          <h2 className="student-sports-title">我的运动记录</h2>
          <SportRecords />
        </section>
      )}
    </div>
  );
}
