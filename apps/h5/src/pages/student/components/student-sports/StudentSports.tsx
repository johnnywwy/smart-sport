import { Button, Spinner } from "@heroui/react";
import { Cell, CellGroup } from "../../../../shared/components/cell/Cell";
import { useSportItems } from "../../../../shared/hooks/mobile/use-student-sports";
import { RopeSessions } from "../rope-simulator/RopeSessions";
import { SportRecords } from "../sport-records/SportRecords";
import { TodayTasks } from "../today-tasks/TodayTasks";
import "./StudentSports.css";

/**
 * 学生运动页（T-222）：运动项目取学校字典真实数据；今日任务可直接打卡；
 * 下方为本人运动记录流水。字典失败时保留重试与空状态，不写死示例项目。
 */
export function StudentSports() {
  const items = useSportItems();
  return (
    <div className="student-sports">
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
      <section aria-label="跳绳场次">
        <RopeSessions />
      </section>
      <section aria-label="我的运动记录">
        <h2 className="student-sports-title">我的运动记录</h2>
        <SportRecords />
      </section>
    </div>
  );
}
