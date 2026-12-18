import { Button, Drawer, Input, Spinner } from "@heroui/react";
import { useState } from "react";
import { useTeacherRopeActions } from "../../../../shared/hooks/mobile/use-teacher-rope";
import { useApiEvents } from "../../../../shared/stores/api-events";
import "./ScreenRemote.css";
import {
  ROPE_SCREEN_LAYOUTS,
  type RopeScreenLayout,
  SCREEN_PREVIEW_BARS,
} from "../rope-console/rope-console-logic";

/**
 * 大屏遥控器（1:1 还原设计稿方案 B screenRemote + openScreenBindSheet，接真实 T-237 接口）：
 * 1. 顶部纯翠绿 Hero 卡：连接状态、右侧断开/去绑定胶囊、深色大屏实时预览、下方双列按钮（输码换绑大屏 | 🏆 触发颁奖台）；
 * 2. 下方白卡：切换大屏实时视图（50人气泡升空 / 50柱频谱墙 / 50人蜂窝阵 / 2班红蓝 PK / 多班火箭赛道）；
 * 3. 点击「输码换绑大屏」或「去绑定」弹出毛玻璃底部抽屉：6 位投屏码输入 + 绑定 + 扫码绑定大屏（敬请期待）。
 */
export function ScreenRemote({
  sessions,
  onGoCreate,
}: {
  sessions: { id: string; title: string; status: string }[];
  onGoCreate: () => void;
}) {
  const actions = useTeacherRopeActions();
  const [sessionId, setSessionId] = useState("");
  const activeId = sessionId || sessions[0]?.id || "";
  const [pairedCode, setPairedCode] = useState("");
  const [pairInput, setPairInput] = useState("");
  const [bindSheetOpen, setBindSheetOpen] = useState(false);
  const [layout, setLayout] = useState<RopeScreenLayout>("bubble");
  const [podium, setPodium] = useState(false);
  const [error, setError] = useState("");

  const notify = (message: string, title = "操作成功") =>
    useApiEvents.getState().notifySuccess(message, title);
  const fail = (caught: unknown, fallback: string) =>
    setError(caught instanceof Error ? caught.message : fallback);

  const openBindSheet = () => {
    setError("");
    setPairInput(pairedCode);
    setBindSheetOpen(true);
  };

  const authorize = () => {
    setError("");
    const code = pairInput.replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) {
      setError("请输入 6 位数字投屏码");
      return;
    }
    if (!activeId) {
      setError("请先新建一场跳绳场次，大屏配对按场次授权。");
      return;
    }
    actions.authorizeScreen.mutate(
      { sessionId: activeId, pairCode: code },
      {
        onSuccess: () => {
          setPairedCode(code);
          setPairInput("");
          setBindSheetOpen(false);
          notify(`已绑定教室大屏 ${code}`);
        },
        onError: (caught) => fail(caught, "配对失败，投屏码可能已过期。"),
      },
    );
  };

  const disconnect = () => {
    if (!activeId) return;
    actions.disconnectScreen.mutate(activeId, {
      onSuccess: () => {
        setPairedCode("");
        setPodium(false);
        notify("已断开大屏");
      },
      onError: (caught) => fail(caught, "断开失败。"),
    });
  };

  const remote = (
    body: Parameters<typeof actions.remoteScreen.mutate>[0]["body"],
  ) => {
    if (!pairedCode) {
      notify("请先绑定大屏", "提示");
      return;
    }
    actions.remoteScreen.mutate(
      { sessionId: activeId, body },
      {
        onSuccess: () => notify("遥控指令已下发大屏"),
        onError: (caught) => fail(caught, "遥控失败，大屏可能已断开。"),
      },
    );
  };

  const switchLayout = (value: RopeScreenLayout, name: string) => {
    setLayout(value);
    setPodium(false);
    if (pairedCode) {
      remote({ command: "LAYOUT_SWITCH", layout: value });
    } else {
      notify(`大屏视图已预设为：${name}`);
    }
  };

  const togglePodium = () => {
    if (!pairedCode) {
      notify("请先绑定大屏", "提示");
      openBindSheet();
      return;
    }
    const next = !podium;
    setPodium(next);
    remote({ command: "VIEW_SWITCH", view: next ? "podium" : "live" });
    notify(next ? "大屏已切换至冠军颁奖台 🏆" : "已切回竞赛视图");
  };

  const activeLayout =
    ROPE_SCREEN_LAYOUTS.find((l) => l.value === layout) ??
    ROPE_SCREEN_LAYOUTS[0];

  return (
    <div className="screen-remote">
      <div className="screen-remote-hero">
        <div className="screen-remote-hero-top">
          <div>
            <p>教室大屏遥控（/screen）</p>
            <h2>
              {pairedCode ? `已连接 · 投屏码 ${pairedCode}` : "未绑定大屏"}
            </h2>
          </div>
          <Button
            variant="ghost"
            className="screen-remote-state-btn"
            isDisabled={pairedCode ? actions.disconnectScreen.isPending : false}
            onPress={pairedCode ? disconnect : openBindSheet}
          >
            {pairedCode ? "● 断开" : "去绑定"}
          </Button>
        </div>

        <div className="screen-remote-preview">
          <div className="screen-remote-preview-head">
            <span>大屏实时画面</span>
            <span className="screen-remote-preview-title">
              {pairedCode
                ? podium
                  ? "🏆 冠军颁奖台"
                  : activeLayout?.name
                : "待机配对页"}
            </span>
          </div>
          {podium && pairedCode ? (
            <div className="screen-remote-podium">
              <span className="screen-remote-podium-step screen-remote-podium-step--2">
                🥈 2nd
              </span>
              <span className="screen-remote-podium-step screen-remote-podium-step--1">
                🥇 冠军
              </span>
              <span className="screen-remote-podium-step screen-remote-podium-step--3">
                🥉 3rd
              </span>
            </div>
          ) : (
            <div className="screen-remote-bars" aria-hidden="true">
              {SCREEN_PREVIEW_BARS.map((h, i) => (
                <span
                  key={h}
                  className={
                    layout === "cards" && i >= 4
                      ? "screen-remote-bar screen-remote-bar--blue"
                      : layout === "cards"
                        ? "screen-remote-bar screen-remote-bar--rose"
                        : "screen-remote-bar"
                  }
                  style={{ height: `${h}%` }}
                />
              ))}
            </div>
          )}
        </div>

        <div className="screen-remote-hero-actions">
          <Button
            variant="ghost"
            className="screen-remote-action-primary"
            onPress={openBindSheet}
          >
            输码换绑大屏
          </Button>
          <Button
            variant="ghost"
            className="screen-remote-action-ghost"
            onPress={togglePodium}
          >
            {podium ? "返回竞赛视图" : "🏆 触发颁奖台"}
          </Button>
        </div>
      </div>

      <section className="screen-remote-card" aria-label="切换大屏实时视图">
        <h3>切换大屏实时视图</h3>
        <div className="screen-remote-layouts">
          {ROPE_SCREEN_LAYOUTS.map((item) => {
            const active = layout === item.value && !podium;
            return (
              <Button
                key={item.value}
                variant="ghost"
                aria-pressed={active}
                className={
                  active
                    ? "screen-remote-layout screen-remote-layout--active"
                    : "screen-remote-layout"
                }
                onPress={() => switchLayout(item.value, item.name)}
              >
                <span className="screen-remote-layout-text">
                  <strong>{item.name}</strong>
                  <span>{item.desc}</span>
                </span>
                <span
                  className={
                    active
                      ? "screen-remote-layout-state screen-remote-layout-state--active"
                      : "screen-remote-layout-state"
                  }
                >
                  {active ? "展示中" : "切换"}
                </span>
              </Button>
            );
          })}
        </div>
      </section>

      <Drawer isOpen={bindSheetOpen} onOpenChange={setBindSheetOpen}>
        <Drawer.Backdrop variant="blur">
          <Drawer.Content placement="bottom">
            <Drawer.Dialog className="screen-remote-sheet">
              <Drawer.Handle />
              <Drawer.Header className="screen-remote-sheet-head">
                <div className="screen-remote-sheet-head-row">
                  <div>
                    <Drawer.Heading className="screen-remote-sheet-title">
                      输入 6 位投屏码绑定大屏
                    </Drawer.Heading>
                    <p className="screen-remote-sheet-sub">
                      对应教室大屏 /screen 展示的 6 位数字码
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    className="screen-remote-sheet-close"
                    onPress={() => setBindSheetOpen(false)}
                  >
                    关闭
                  </Button>
                </div>
              </Drawer.Header>
              <Drawer.Body className="screen-remote-sheet-body">
                {sessions.length > 1 ? (
                  <div className="screen-remote-sheet-sessions">
                    <span className="screen-remote-sheet-label">配对场次</span>
                    <div className="screen-remote-session-row">
                      {sessions.slice(0, 4).map((s) => (
                        <Button
                          key={s.id}
                          variant="ghost"
                          aria-pressed={s.id === activeId}
                          className={
                            s.id === activeId
                              ? "screen-remote-session-pill screen-remote-session-pill--active"
                              : "screen-remote-session-pill"
                          }
                          onPress={() => setSessionId(s.id)}
                        >
                          {s.title}
                        </Button>
                      ))}
                    </div>
                  </div>
                ) : sessions.length === 0 ? (
                  <div className="screen-remote-sheet-empty">
                    <span>还没有跳绳场次，先新建一场再绑定大屏。</span>
                    <Button
                      variant="ghost"
                      className="screen-remote-sheet-create"
                      onPress={() => {
                        setBindSheetOpen(false);
                        onGoCreate();
                      }}
                    >
                      去新建场次 →
                    </Button>
                  </div>
                ) : null}

                <div className="screen-remote-sheet-input-row">
                  <Input
                    aria-label="输入 6 位投屏码"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="输入 6 位投屏码"
                    className="screen-remote-sheet-input"
                    value={pairInput}
                    onChange={(e) => setPairInput(e.target.value)}
                  />
                  <Button
                    variant="ghost"
                    className="screen-remote-sheet-bind"
                    isDisabled={actions.authorizeScreen.isPending}
                    onPress={authorize}
                  >
                    {actions.authorizeScreen.isPending ? (
                      <Spinner size="sm" />
                    ) : (
                      "绑定"
                    )}
                  </Button>
                </div>

                {error ? (
                  <p className="screen-remote-error" role="alert">
                    {error}
                  </p>
                ) : null}

                <Button
                  variant="ghost"
                  className="screen-remote-sheet-scan"
                  onPress={() =>
                    notify(
                      "「摄像头扫码绑定大屏」正在开发中，敬请期待",
                      "敬请期待",
                    )
                  }
                >
                  📷 扫码绑定大屏（敬请期待）
                </Button>
              </Drawer.Body>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>
    </div>
  );
}
