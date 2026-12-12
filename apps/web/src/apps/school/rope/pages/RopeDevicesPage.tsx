import { Button, Spinner, Tabs } from "@heroui/react";
import type { RopeBox, RopeDevice } from "@smart-sport/contracts";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useState } from "react";
import { useAcademicSelection } from "../../../../shared/hooks/use-academic-selection";
import { RopeBoxForm } from "../components/rope-box-form/RopeBoxForm";
import { RopeBoxList } from "../components/rope-box-list/RopeBoxList";
import { RopeDeviceForm } from "../components/rope-device-form/RopeDeviceForm";
import { RopeDeviceList } from "../components/rope-device-list/RopeDeviceList";
import {
  initialRopeQuery,
  type RopeScope,
  ropeStudentOptions,
} from "../hooks/rope-requests";
import { useRopeMutations } from "../hooks/use-rope-mutations";
import { useRopeLedger } from "../hooks/use-ropes";
import type { RopeDeviceTarget } from "../rope-state";
import "./RopeDevicesPage.css";

/**
 * Web 后台跳绳设备台账（T-236）：充电箱与跳绳 DataTable 台账，
 * 增改删、故障状态、个人绑定与回箱都走真实接口（allowedActions 按行点亮）；
 * 二维码以确定性方块图展示 qrToken 明文，不新增 QR 依赖。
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
              <Spinner size="sm" /> 正在加载学年学期…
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
  const [activeTab, setActiveTab] = useState<"devices" | "boxes">("devices");
  const [boxesQuery, setBoxesQuery] = useState(initialRopeQuery);
  const [devicesQuery, setDevicesQuery] = useState(initialRopeQuery);
  const [target, setTarget] = useState<RopeDeviceTarget | null>(null);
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

  const studentOptionsQuery = useQuery(ropeStudentOptions(scope));
  const studentOptions = studentOptionsQuery.data ?? [];

  return (
    <section className="rope-devices-page">
      <Tabs
        selectedKey={activeTab}
        onSelectionChange={(key) =>
          setActiveTab(key === "boxes" ? "boxes" : "devices")
        }
      >
        <Tabs.ListContainer>
          <Tabs.List aria-label="跳绳台账视图">
            <Tabs.Tab id="devices">
              跳绳设备
              <Tabs.Indicator />
            </Tabs.Tab>
            <Tabs.Tab id="boxes">
              充电箱
              <Tabs.Indicator />
            </Tabs.Tab>
          </Tabs.List>
        </Tabs.ListContainer>
        <Tabs.Panel id="devices">
          <RopeDeviceList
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
        </Tabs.Panel>
        <Tabs.Panel id="boxes">
          <RopeBoxList
            scopeKey={JSON.stringify([scope, "boxes"])}
            data={
              data.boxes.data ?? {
                items: [],
                total: 0,
                page: boxesQuery.page,
                pageSize: boxesQuery.pageSize,
              }
            }
            query={boxesQuery}
            onQueryChange={setBoxesQuery}
            status={{
              loading: data.boxes.isPending,
              error: data.boxes.isError,
              onRetry: () => void data.boxes.refetch(),
            }}
            onOpen={setTarget}
          />
        </Tabs.Panel>
      </Tabs>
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
    </section>
  );
}
