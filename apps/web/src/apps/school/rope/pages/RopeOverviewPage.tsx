import { Button, Chip, Spinner } from "@heroui/react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { ropeOverviewOptions } from "../hooks/rope-requests";
import { ropeDeviceStatusLabel } from "../rope-state";
import "./RopeOverviewPage.css";

export function RopeOverviewPage({
  identityId,
  schoolId,
}: {
  identityId: string;
  schoolId: string;
}) {
  const navigate = useNavigate();
  const query = useQuery(ropeOverviewOptions(identityId, schoolId));
  const data = query.data;

  return (
    <section className="rope-overview-page">
      <header className="rope-overview-header">
        <h1>跳绳数据看板</h1>
        <div className="rope-overview-quick-actions">
          <Button
            size="sm"
            variant="secondary"
            onPress={() => navigate("/m/rope/devices")}
          >
            设备台账
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onPress={() => navigate("/m/rope/sessions")}
          >
            课堂群控
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onPress={() => navigate("/m/rope/competitions")}
          >
            跳绳 PK
          </Button>
          <Button
            size="sm"
            variant="primary"
            onPress={() =>
              window.open("/screen", "_blank", "noopener,noreferrer")
            }
          >
            打开投屏大屏
          </Button>
        </div>
      </header>

      {query.isPending ? (
        <div className="rope-overview-state" role="status">
          <Spinner size="sm" />
          <span>正在汇总跳绳数据…</span>
        </div>
      ) : query.isError || !data ? (
        <div className="rope-overview-state" role="alert">
          <span>跳绳看板数据加载失败。</span>
          <Button
            size="sm"
            variant="secondary"
            onPress={() => void query.refetch()}
          >
            重试
          </Button>
        </div>
      ) : (
        <>
          <div className="rope-overview-kpis">
            <div className="rope-kpi-card">
              <span className="rope-kpi-label">智能跳绳总数</span>
              <strong className="rope-kpi-value">{data.devices.total}</strong>
              <span className="rope-kpi-sub">
                空闲 {data.devices.idle} · 个人 {data.devices.personal} · 预警{" "}
                {data.devices.lowBattery + data.devices.maintenance}
              </span>
            </div>
            <div className="rope-kpi-card">
              <span className="rope-kpi-label">课堂 / PK 场次</span>
              <strong className="rope-kpi-value">{data.sessions.total}</strong>
              <span className="rope-kpi-sub">
                已完赛 {data.sessions.finished} · 进行中 {data.sessions.running}
              </span>
            </div>
            <div className="rope-kpi-card">
              <span className="rope-kpi-label">全校平均 1 分钟次数</span>
              <strong className="rope-kpi-value">
                {data.sessions.avgJumps}
                <small> 次</small>
              </strong>
              <span className="rope-kpi-sub">
                累计采集 {data.sessions.totalRecords} 人次
              </span>
            </div>
            <div className="rope-kpi-card">
              <span className="rope-kpi-label">跳绳达标率（≥120次）</span>
              <strong className="rope-kpi-value">
                {data.sessions.passRate}
                <small>%</small>
              </strong>
              <span className="rope-kpi-sub">按当前学年课堂与测试汇总</span>
            </div>
          </div>

          <div className="rope-overview-grid">
            <div className="rope-panel">
              <div className="rope-panel-head">
                <h2>班级人均跳绳排行</h2>
                <span>按平均次数降序</span>
              </div>
              {data.classRankings.length === 0 ? (
                <p className="rope-panel-empty">暂无班级跳绳记录</p>
              ) : (
                <div className="rope-rank-bars">
                  {data.classRankings.map((cls, idx) => {
                    const maxVal = Math.max(
                      data.classRankings[0]?.avgJumps ?? 1,
                      1,
                    );
                    const pct = Math.min(
                      100,
                      Math.round((cls.avgJumps / maxVal) * 100),
                    );
                    return (
                      <div key={cls.classId} className="rope-rank-bar-row">
                        <span className="rope-rank-idx">{idx + 1}</span>
                        <div className="rope-rank-info">
                          <div className="rope-rank-top">
                            <strong>{cls.className}</strong>
                            <span>
                              均 {cls.avgJumps} 次 · 最高 {cls.maxJumps} · 达标{" "}
                              {cls.passRate}%
                            </span>
                          </div>
                          <div className="rope-rank-track">
                            <div
                              className="rope-rank-fill"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rope-panel">
              <div className="rope-panel-head">
                <h2>全校跳绳龙虎榜 Top 10</h2>
                <span>个人最高成绩</span>
              </div>
              {data.studentLeaderboard.length === 0 ? (
                <p className="rope-panel-empty">暂无学生成绩记录</p>
              ) : (
                <ol className="rope-leaderboard">
                  {data.studentLeaderboard.map((stu, idx) => (
                    <li key={stu.studentId} className="rope-leaderboard-row">
                      <span
                        className={
                          idx < 3 ? "rope-medal rope-medal-top" : "rope-medal"
                        }
                      >
                        {idx + 1}
                      </span>
                      <div className="rope-leaderboard-main">
                        <strong>{stu.studentName}</strong>
                        <span>{stu.className}</span>
                      </div>
                      <div className="rope-leaderboard-score">
                        <strong>{stu.bestJumps} 次</strong>
                        <span>峰值 {stu.rpmPeak}/分</span>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>

          <div className="rope-panel">
            <div className="rope-panel-head">
              <h2>低电与故障设备预警（{data.alertDevices.length}）</h2>
              <Button
                size="sm"
                variant="ghost"
                onPress={() => navigate("/m/rope/devices")}
              >
                前往设备台账处理 →
              </Button>
            </div>
            {data.alertDevices.length === 0 ? (
              <p className="rope-panel-empty">
                全部跳绳电量充足、状态良好，暂无待处理预警。
              </p>
            ) : (
              <div className="rope-alert-grid">
                {data.alertDevices.map((dev) => (
                  <div key={dev.id} className="rope-alert-item">
                    <div className="rope-alert-top">
                      <strong>{dev.deviceSn}</strong>
                      <Chip
                        size="sm"
                        color={
                          dev.status === "maintenance" ? "danger" : "warning"
                        }
                        variant="soft"
                      >
                        {ropeDeviceStatusLabel(dev.status)}
                      </Chip>
                    </div>
                    <span className="rope-alert-meta">
                      {dev.boxName
                        ? `${dev.boxName} · ${dev.slotNo ?? "-"} 号槽`
                        : "未入箱 / 个人绳"}
                      {dev.battery !== null ? ` · 电量 ${dev.battery}%` : ""}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
