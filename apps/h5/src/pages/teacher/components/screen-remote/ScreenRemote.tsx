import { Button, Input, Spinner } from "@heroui/react";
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
 * 大屏遥控器（1:1 还原设计稿方案 B screenRemote，接真实 T-237 接口）：
 * 翡翠绿 Hero 卡内含连接状态、深色大屏预览（条形示意/颁奖台）、输码换绑与触发颁奖台；
 * 下方五种实时视图列表点击即经 screen/remote 的 LAYOUT_SWITCH 下发到教室大屏 /screen。
 * 未建场次时先选一场现有场次再配对（服务端按场次授权），无场次时引导去新建。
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
  const [layout, setLayout] = useState<RopeScreenLayout>("bubble");
  const [podium, setPodium] = useState(false);
  const [error, setError] = useState("");

  const notify = (message: string) =>
    useApiEvents.getState().notifySuccess(message, "操作成功");
  const fail = (caught: unknown, fallback: string) =>
    setError(caught instanceof Error ? caught.message : fallback);

  const pickSession = (id: string) => {
    setSessionId(id);
    setPairedCode("");
    setPodium(false);
  };

  const authorize = () => {
    setError("");
    const code = pairInput.replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) {
      setError("请输入 6 位数字投屏码");
      return;
    }
    if (!activeId) {
      setError("先选一场跳绳场次，大屏配对是按场次授权的。");
      return;
    }
    actions.authorizeScreen.mutate(
      { sessionId: activeId, pairCode: code },
      {
        onSuccess: () => {
          setPairedCode(code);
          setPairInput("");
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
      useApiEvents.getState().notifySuccess("请先绑定大屏", "提示");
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
    }
    notify(`大屏已切换为：${name}`);
  };

  const togglePodium = () => {
    if (!pairedCode) {
      useApiEvents.getState().notifySuccess("请先绑定大屏", "提示");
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
          {pairedCode ? (
            <Button
              variant="ghost"
              className="screen-remote-state-btn"
              isDisabled={actions.disconnectScreen.isPending}
              onPress={disconnect}
            >
              ● 断开
            </Button>
          ) : (
            <span className="screen-remote-state-btn screen-remote-state-btn--static">
              去绑定
            </span>
          )}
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

        <div className="screen-remote-bind-row">
          <Input
            aria-label="输码换绑大屏"
            inputMode="numeric"
            placeholder="输码换绑大屏"
            value={pairInput}
            onChange={(e) => setPairInput(e.target.value)}
          />
          <Button
            variant="ghost"
            className="screen-remote-bind-btn"
            isDisabled={actions.authorizeScreen.isPending}
            onPress={authorize}
          >
            {actions.authorizeScreen.isPending ? <Spinner size="sm" /> : null}
            绑定
          </Button>
        </div>

        <Button
          variant="ghost"
          className="screen-remote-podium-btn"
          onPress={togglePodium}
        >
          {podium ? "返回竞赛视图" : "🏆 触发颁奖台"}
        </Button>
      </div>

      {sessions.length > 0 ? (
        <section className="screen-remote-card" aria-label="选择配对场次">
          <h3>配对场次</h3>
          <p className="screen-remote-hint">
            投屏码按场次授权：先选一场，大屏打开 /screen 显示 6 位码后在此绑定。
          </p>
          <div className="screen-remote-session-row">
            {sessions.map((s) => (
              <Button
                key={s.id}
                variant={s.id === activeId ? "primary" : "outline"}
                size="sm"
                aria-pressed={s.id === activeId}
                onPress={() => pickSession(s.id)}
              >
                {s.title}
              </Button>
            ))}
          </div>
        </section>
      ) : (
        <section className="screen-remote-card" aria-label="新建场次后配对">
          <p className="screen-remote-hint">
            还没有跳绳场次，先新建一场再回来绑定大屏。
          </p>
          <Button variant="primary" onPress={onGoCreate}>
            去新建场次
          </Button>
        </section>
      )}

      {error ? (
        <p className="screen-remote-error" role="alert">
          {error}
        </p>
      ) : null}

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
    </div>
  );
}
