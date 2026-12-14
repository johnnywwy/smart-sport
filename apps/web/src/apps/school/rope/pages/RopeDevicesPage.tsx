import { Button, Modal, Spinner } from "@heroui/react";
import type { RopeBox, RopeDevice } from "@smart-sport/contracts";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { useAcademicSelection } from "../../../../shared/hooks/use-academic-selection";
import { RopeBoxForm } from "../components/rope-box-form/RopeBoxForm";
import { RopeDeviceForm } from "../components/rope-device-form/RopeDeviceForm";
import { RopeDeviceList } from "../components/rope-device-list/RopeDeviceList";
import { RopeQrCode } from "../components/rope-qr-code/RopeQrCode";
import {
  initialRopeQuery,
  type RopeScope,
  ropeOverviewOptions,
  ropeStudentOptions,
} from "../hooks/rope-requests";
import { useRopeMutations } from "../hooks/use-rope-mutations";
import { useRopeLedger } from "../hooks/use-ropes";
import type { RopeDeviceTarget } from "../rope-state";
import "./RopeDevicesPage.css";

type ContainerSelection =
  | { kind: "all" }
  | { kind: "personal" }
  | { kind: "box"; id: string };

/**
 * Web 后台跳绳设备台账（T-236）：左侧充电箱/归属窄栏 + 右侧跳绳设备主从台账。
 */
export function RopeDevicesPage({
  identityId,
  schoolId,
  schoolPicker,
}: {
  identityId: string;
  schoolId: string;
  schoolPicker?: ReactNode;
}) {
  const academic = useAcademicSelection(identityId);
  if (
    academic.status.loading ||
    academic.status.error ||
    !academic.queryPeriod
  ) {
    return (
      <section className="rope-devices-page">
        <header className="rope-devices-header">
          <h1>跳绳设备台账</h1>
          {schoolPicker}
        </header>
        <div
          className="rope-devices-state"
          role={academic.status.error ? "alert" : "status"}
        >
          {academic.status.loading ? (
            <>
              <Spinner size="sm" />
              正在加载当前学年学期…
            </>
          ) : academic.status.error ? (
            <>
              <span>学年学期加载失败。</span>
              <Button variant="secondary" onPress={academic.status.retry}>
                重试
              </Button>
            </>
          ) : (
            "尚未设置当前学年学期，请先由管理员配置。"
          )}
        </div>
      </section>
    );
  }
  return (
    <RopeDevicesWorkspace
      key={JSON.stringify([identityId, schoolId, academic.queryPeriod])}
      scope={{ identityId, schoolId, period: academic.queryPeriod }}
    />
  );
}

function RopeDevicesWorkspace({ scope }: { scope: RopeScope }) {
  const [boxesQuery] = useState(() => ({
    ...initialRopeQuery(),
    pageSize: 50,
  }));
  const [devicesQuery, setDevicesQuery] = useState(initialRopeQuery);
  const [selection, setSelection] = useState<ContainerSelection>({
    kind: "all",
  });
  const [target, setTarget] = useState<RopeDeviceTarget | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const overviewQuery = useQuery(
    ropeOverviewOptions(scope.identityId, scope.schoolId),
  );
  const stats = overviewQuery.data?.devices;
  const data = useRopeLedger(scope, boxesQuery, devicesQuery);
  const mutations = useRopeMutations(scope);
  const boxes = data.boxes.data?.items ?? [];
  const devices = data.devices.data?.items ?? [];
  const scopeKey = JSON.stringify([scope, target]);

  const findBox = (id: string) => boxes.find((b) => b.id === id);
  const findDevice = (id: string) => devices.find((d) => d.id === id);
  const reloadBox = async (): Promise<RopeBox> => {
    await data.boxes.refetch();
    const freshId = target && "id" in target ? target.id : "";
    const fresh = findBox(freshId);
    if (!fresh) throw new Error("充电箱加载失败");
    return fresh;
  };
  const reloadDevice = async (): Promise<RopeDevice> => {
    await data.devices.refetch();
    const freshId = target && "id" in target ? target.id : "";
    const fresh = findDevice(freshId);
    if (!fresh) throw new Error("设备加载失败");
    return fresh;
  };

  const selectContainer = (next: ContainerSelection) => {
    setSelection(next);
    setDevicesQuery((prev) => {
      const nextFilters = { ...prev.filters };
      delete nextFilters.boxId;
      delete nextFilters.ownership;
      if (next.kind === "personal") {
        nextFilters.ownership = "personal";
      } else if (next.kind === "box") {
        nextFilters.boxId = next.id;
      }
      return { ...prev, page: 1, filters: nextFilters };
    });
  };

  const selectedBox =
    selection.kind === "box" ? findBox(selection.id) : undefined;
  const listTitle =
    selection.kind === "personal"
      ? "学生个人绳"
      : selectedBox
        ? selectedBox.name
        : "全部跳绳设备";

  const studentOptionsQuery = useQuery(ropeStudentOptions(scope));
  const studentOptions = studentOptionsQuery.data ?? [];

  const setStatusFilter = (statusVal: string) => {
    setDevicesQuery((prev) => {
      const nextFilters = { ...prev.filters };
      if (!statusVal) delete nextFilters.status;
      else nextFilters.status = statusVal;
      return { ...prev, page: 1, filters: nextFilters };
    });
  };
  const currentStatus = devicesQuery.filters.status ?? "";

  return (
    <section className="rope-devices-page">
      <header className="rope-devices-header">
        <h1>跳绳设备台账</h1>
        <Button
          size="sm"
          variant="secondary"
          isDisabled={devices.length === 0}
          onPress={() => setPrintOpen(true)}
        >
          批量打印二维码贴纸（{devices.length}）
        </Button>
      </header>
      {stats && (
        <div className="rope-status-strip">
          {[
            { id: "", label: "全部", value: stats.total, tone: "neutral" },
            {
              id: "idle",
              label: "在箱空闲",
              value: stats.idle,
              tone: "neutral",
            },
            {
              id: "in_use",
              label: "使用中",
              value: stats.inUse,
              tone: "accent",
            },
            {
              id: "low_battery",
              label: "低电预警",
              value: stats.lowBattery,
              tone: "warning",
            },
            {
              id: "maintenance",
              label: "故障报修",
              value: stats.maintenance,
              tone: "danger",
            },
          ].map((item) => (
            <Button
              key={item.id || "all"}
              size="sm"
              variant="ghost"
              className={`rope-status-pill rope-status-pill-${item.tone}`}
              data-active={currentStatus === item.id}
              onPress={() => setStatusFilter(item.id)}
            >
              <span>{item.label}</span>
              <strong>{item.value}</strong>
            </Button>
          ))}
        </div>
      )}
      <div className="rope-devices-workspace">
        <aside className="rope-box-sidebar" aria-label="充电箱与归属筛选">
          <div className="rope-box-items">
            <div
              className="rope-box-row"
              data-selected={selection.kind === "all"}
            >
              <Button
                variant="ghost"
                className="rope-box-item"
                onPress={() => selectContainer({ kind: "all" })}
              >
                <span className="rope-box-name">全部设备</span>
              </Button>
            </div>
            <div
              className="rope-box-row"
              data-selected={selection.kind === "personal"}
            >
              <Button
                variant="ghost"
                className="rope-box-item"
                onPress={() => selectContainer({ kind: "personal" })}
              >
                <span className="rope-box-name">学生个人绳</span>
              </Button>
            </div>
          </div>

          <div className="rope-box-divider" />
          <div className="rope-box-section-label">充电箱（{boxes.length}）</div>

          {data.boxes.isPending ? (
            <div className="rope-box-state" role="status">
              <Spinner size="sm" />
              <span>加载充电箱…</span>
            </div>
          ) : data.boxes.isError ? (
            <div className="rope-box-state" role="alert">
              <span>充电箱加载失败</span>
              <Button
                size="sm"
                variant="secondary"
                onPress={() => void data.boxes.refetch()}
              >
                重试
              </Button>
            </div>
          ) : boxes.length === 0 ? (
            <p className="rope-box-empty">暂无充电箱</p>
          ) : (
            <div className="rope-box-items">
              {boxes.map((box) => {
                const active =
                  selection.kind === "box" && selection.id === box.id;
                const canUpdate = box.allowedActions.includes("update");
                return (
                  <div
                    key={box.id}
                    className="rope-box-row"
                    data-selected={active}
                  >
                    <Button
                      variant="ghost"
                      className="rope-box-item"
                      onPress={() =>
                        selectContainer({ kind: "box", id: box.id })
                      }
                    >
                      <span className="rope-box-name" title={box.name}>
                        {box.name}
                      </span>
                      <span className="rope-box-cap">{box.capacity}槽</span>
                    </Button>
                    {canUpdate && (
                      <span className="rope-box-actions">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="rope-box-action"
                          onPress={() =>
                            setTarget({ mode: "update-box", id: box.id })
                          }
                        >
                          编辑
                        </Button>
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <Button
            variant="secondary"
            className="rope-box-create"
            onPress={() => setTarget({ mode: "create-box" })}
          >
            新增充电箱
          </Button>
        </aside>

        <div className="rope-devices-main">
          <RopeDeviceList
            title={listTitle}
            scopeKey={JSON.stringify([scope, "devices"])}
            boxes={boxes}
            data={
              data.devices.data ?? {
                items: [],
                total: 0,
                page: devicesQuery.page,
                pageSize: devicesQuery.pageSize,
              }
            }
            query={devicesQuery}
            onQueryChange={setDevicesQuery}
            status={{
              loading: data.devices.isPending,
              error: data.devices.isError,
              onRetry: () => void data.devices.refetch(),
            }}
            onOpen={setTarget}
          />
        </div>
      </div>

      {target?.mode === "create-box" || target?.mode === "update-box" ? (
        <RopeBoxForm
          scopeKey={scopeKey}
          target={target}
          {...(target.mode === "update-box" && findBox(target.id)
            ? { row: findBox(target.id) }
            : {})}
          onClose={() => setTarget(null)}
          mutations={mutations}
          onReload={reloadBox}
        />
      ) : target ? (
        <RopeDeviceForm
          scopeKey={scopeKey}
          target={target}
          {...(target.mode !== "create-device" && findDevice(target.id)
            ? { row: findDevice(target.id) }
            : {})}
          boxes={boxes}
          studentOptions={studentOptions}
          onClose={() => setTarget(null)}
          mutations={mutations}
          onReload={reloadDevice}
        />
      ) : null}

      <Modal isOpen={printOpen} onOpenChange={setPrintOpen}>
        <Modal.Backdrop isDismissable>
          <Modal.Container size="lg" placement="center" scroll="inside">
            <Modal.Dialog className="rope-qr-print-dialog">
              <Modal.Header>
                <Modal.Heading>
                  批量打印跳绳二维码贴纸（{listTitle} · {devices.length} 根）
                </Modal.Heading>
              </Modal.Header>
              <Modal.Body>
                <div className="rope-qr-print-grid">
                  {devices.map((dev) => {
                    const box = boxes.find((b) => b.id === dev.boxId);
                    return (
                      <div key={dev.id} className="rope-qr-sticker">
                        <RopeQrCode value={dev.qrToken} size={116} />
                        <strong>{dev.deviceSn}</strong>
                        <span>
                          {box
                            ? `${box.name} · ${dev.slotNo ?? "-"}号槽`
                            : "学生个人绳"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </Modal.Body>
              <Modal.Footer>
                <Button variant="secondary" onPress={() => setPrintOpen(false)}>
                  关闭
                </Button>
                <Button variant="primary" onPress={() => window.print()}>
                  立即打印 A4 贴纸
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </section>
  );
}
