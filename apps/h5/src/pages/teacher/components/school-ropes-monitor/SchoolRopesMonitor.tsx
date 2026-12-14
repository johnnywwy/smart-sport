import { Button, Drawer, Input, Spinner } from "@heroui/react";
import { useState } from "react";
import { useSchoolPoolRopes } from "../../../../shared/hooks/mobile/use-mobile-extras";
import { useTeacherRopeActions } from "../../../../shared/hooks/mobile/use-teacher-rope";
import { useApiEvents } from "../../../../shared/stores/api-events";
import "./SchoolRopesMonitor.css";

type FilterKind = "all" | "idle" | "leased" | "issue";
type RopeDeviceItem = ReturnType<typeof useSchoolPoolRopes>["data"] extends
  | { items: (infer T)[] }
  | undefined
  ? T
  : never;

/**
 * 公用跳绳管理（1:1 还原设计稿方案 B deviceMonitor，接真实设备台账 + 领绳接口）：
 * 顶部告警横幅（低电/故障数 + 一键唤醒说明）、四段筛选、双列绳卡；
 * 点绳卡开底部抽屉：离线可「重新唤醒检测」（回箱充电通道 dock）、借用中可回箱归还、
 * 在箱空闲可选学生临时代绑（需先选一场次经 leases/auto；无场次时引导先去群控选场）。
 * 唤醒按钮不伪造设备状态：对离线绳批量提示需现场插箱充电后由设备心跳上线。
 */
export function SchoolRopesMonitor({
  sessionId,
  onGoCreate,
}: {
  sessionId?: string;
  onGoCreate?: () => void;
} = {}) {
  const [filter, setFilter] = useState<FilterKind>("all");
  const [selected, setSelected] = useState<RopeDeviceItem | null>(null);
  const [leaseStudentId, setLeaseStudentId] = useState("");
  const query = useSchoolPoolRopes();
  const actions = useTeacherRopeActions();

  const notify = (message: string) =>
    useApiEvents.getState().notifySuccess(message, "操作成功");
  const fail = (caught: unknown, fallback: string) =>
    useApiEvents
      .getState()
      .notifyError(
        caught instanceof Error ? caught.message : fallback,
        "操作失败",
      );

  if (query.isLoading) {
    return (
      <p className="school-ropes-empty" role="status">
        <Spinner size="sm" /> 正在加载公用跳绳台账…
      </p>
    );
  }
  if (query.isError) {
    return (
      <div className="school-ropes-empty" role="alert">
        <p>公用跳绳加载失败。</p>
        <Button
          size="sm"
          variant="secondary"
          onPress={() => void query.refetch()}
        >
          重试
        </Button>
      </div>
    );
  }

  const all = query.data?.items ?? [];
  const classify = (d: (typeof all)[number]) => {
    if (d.status === "offline" || d.status === "maintenance")
      return "offline" as const;
    if (d.status === "low_battery" || (d.battery != null && d.battery < 20))
      return "low" as const;
    if (d.status === "in_use") return "leased" as const;
    return "idle" as const;
  };
  const issueCnt = all.filter((d) => {
    const state = classify(d);
    return state === "low" || state === "offline";
  }).length;

  const list = all.filter((d) => {
    const state = classify(d);
    if (filter === "all") return true;
    if (filter === "idle") return state === "idle";
    if (filter === "leased") return state === "leased";
    return state === "low" || state === "offline";
  });

  const wakeHint = () =>
    notify("请把离线跳绳插回充电箱充电，设备上线后电量会自动同步");

  const dockSelected = () => {
    if (!selected) return;
    actions.dockDevice.mutate(
      {
        deviceId: selected.id,
        body: { version: selected.version, dockStatus: "docked" },
      },
      {
        onSuccess: () => {
          setSelected(null);
          notify(`${selected.deviceSn} 已回箱，活跃租约自动解绑`);
          void query.refetch();
        },
        onError: (caught) => fail(caught, "回箱失败，请确认绳已插回充电箱。"),
      },
    );
  };

  const leaseSelected = () => {
    if (!selected?.boxId || !sessionId || !leaseStudentId.trim()) {
      useApiEvents
        .getState()
        .notifySuccess(
          "临时代绑需在课堂群控台选好场次后，从学生卡进入领绳",
          "提示",
        );
      return;
    }
    actions.autoLease.mutate(
      {
        sessionId,
        body: {
          boxId: selected.boxId,
          studentId: leaseStudentId.trim(),
          expiresInMinutes: 60,
        },
      },
      {
        onSuccess: () => {
          setSelected(null);
          notify(`${selected.deviceSn} 已临时代绑，下课回箱自动解绑`);
          void query.refetch();
        },
        onError: (caught) =>
          fail(caught, "临时代绑失败，充电箱可能没有空闲绳。"),
      },
    );
  };

  const selectedState = selected ? classify(selected) : null;

  return (
    <div className="school-ropes-wrap">
      <div className="school-ropes-alert">
        <span>{issueCnt} 根低电或故障 · 点绳卡可临时代绑或归还</span>
        <Button
          variant="ghost"
          className="school-ropes-wake-btn"
          onPress={wakeHint}
        >
          一键唤醒
        </Button>
      </div>

      <div
        className="school-ropes-seg"
        role="tablist"
        aria-label="公用绳状态筛选"
      >
        {(
          [
            ["all", "全部"],
            ["idle", "在箱空闲"],
            ["leased", "课堂借用"],
            ["issue", "低电/异常"],
          ] as const
        ).map(([key, label]) => (
          <Button
            key={key}
            variant="ghost"
            aria-selected={filter === key}
            aria-pressed={filter === key}
            className={
              filter === key
                ? "school-ropes-seg-btn school-ropes-seg-btn--active"
                : "school-ropes-seg-btn"
            }
            onPress={() => setFilter(key)}
          >
            {label}
          </Button>
        ))}
      </div>

      {list.length === 0 ? (
        <p className="school-ropes-empty">当前筛选下没有公用跳绳。</p>
      ) : (
        <div className="school-ropes-grid">
          {list.map((device) => {
            const state = classify(device);
            const bat = device.battery ?? 100;
            const dotClass =
              state === "leased"
                ? "school-ropes-dot school-ropes-dot--leased"
                : state === "low"
                  ? "school-ropes-dot school-ropes-dot--low"
                  : state === "offline"
                    ? "school-ropes-dot school-ropes-dot--offline"
                    : "school-ropes-dot";
            const label =
              state === "leased"
                ? "借用中"
                : state === "low"
                  ? "低电量"
                  : state === "offline"
                    ? "异常"
                    : "在箱空闲";
            return (
              <Button
                key={device.id}
                variant="ghost"
                className="school-ropes-card"
                aria-label={`${device.deviceSn}，${label}，点按查看与处理`}
                onPress={() => {
                  setLeaseStudentId("");
                  setSelected(device);
                }}
              >
                <span className="school-ropes-card-inner">
                  <span className="school-ropes-card-top">
                    <strong>
                      {device.boxId ? "充电箱" : "公用绳"} · {device.deviceSn}
                    </strong>
                    <span className="school-ropes-chip">
                      <span className={dotClass} aria-hidden="true" />
                      {label}
                    </span>
                  </span>
                  <span className="school-ropes-sub">
                    {device.slotNo != null ? `槽位 #${device.slotNo} · ` : ""}
                    {state === "leased"
                      ? "课堂动态租用中"
                      : state === "offline"
                        ? "故障或离线"
                        : "在箱充电 · 未绑定学生"}
                  </span>
                  <span className="school-ropes-bat-block">
                    <span className="school-ropes-bat-row">
                      <span>
                        电量{" "}
                        {device.battery != null ? `${device.battery}%` : "—"}
                      </span>
                      <span>
                        {state === "leased"
                          ? "点击归还"
                          : state === "offline"
                            ? "点击唤醒检测"
                            : "点击代绑"}
                      </span>
                    </span>
                    <span className="school-ropes-bar-track" aria-hidden="true">
                      <span
                        className={
                          bat < 20
                            ? "school-ropes-bar-fill school-ropes-bar-fill--low"
                            : "school-ropes-bar-fill"
                        }
                        style={{ width: `${Math.min(100, Math.max(0, bat))}%` }}
                      />
                    </span>
                  </span>
                </span>
              </Button>
            );
          })}
        </div>
      )}

      <Drawer
        isOpen={selected != null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <Drawer.Backdrop>
          <Drawer.Content placement="bottom">
            <Drawer.Dialog className="school-ropes-sheet">
              <Drawer.Handle />
              {selected ? (
                <>
                  <Drawer.Header>
                    <Drawer.Heading className="school-ropes-sheet-title">
                      {selected.boxId ? "充电箱" : "公用绳"} · 公用跳绳{" "}
                      {selected.deviceSn}
                    </Drawer.Heading>
                    <p className="school-ropes-sheet-sub">
                      电量{" "}
                      {selected.battery != null ? `${selected.battery}%` : "--"}{" "}
                      ·{" "}
                      {selectedState === "leased"
                        ? "当前借用中（课堂租约）"
                        : selectedState === "offline"
                          ? "设备故障/离线"
                          : "在箱空闲 · 未绑定学生"}
                    </p>
                  </Drawer.Header>
                  <Drawer.Body className="school-ropes-sheet-body">
                    {selectedState === "offline" ? (
                      <Button
                        variant="primary"
                        className="school-ropes-sheet-action"
                        isDisabled={actions.dockDevice.isPending}
                        onPress={dockSelected}
                      >
                        重新唤醒检测（插回充电箱）
                      </Button>
                    ) : selectedState === "leased" ? (
                      <Button
                        variant="primary"
                        className="school-ropes-sheet-action"
                        isDisabled={actions.dockDevice.isPending}
                        onPress={dockSelected}
                      >
                        归还入箱并解绑
                      </Button>
                    ) : (
                      <div className="school-ropes-sheet-lease">
                        <p>选择本班学生临时代绑（下课回箱自动解绑）</p>
                        <div className="school-ropes-lease-row">
                          <Input
                            aria-label="临时代绑学生编号"
                            placeholder="粘贴学生编号（学生 id）"
                            value={leaseStudentId}
                            onChange={(e) => setLeaseStudentId(e.target.value)}
                          />
                          <Button
                            variant="primary"
                            isDisabled={actions.autoLease.isPending}
                            onPress={leaseSelected}
                          >
                            代绑
                          </Button>
                        </div>
                        {!sessionId ? (
                          <Button
                            variant="ghost"
                            className="school-ropes-sheet-ghost"
                            onPress={() => {
                              setSelected(null);
                              onGoCreate?.();
                            }}
                          >
                            先新建/选一场次，再回此处代绑 →
                          </Button>
                        ) : null}
                      </div>
                    )}
                  </Drawer.Body>
                </>
              ) : null}
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>
    </div>
  );
}
