import { Button, Spinner } from "@heroui/react";
import { useState } from "react";
import { MobileShell } from "../../shared/components/mobile-shell/MobileShell";
import { PullRefresh } from "../../shared/components/pull-refresh/PullRefresh";
import { useGuardianChildren } from "../../shared/hooks/mobile/use-guardian-children";
import { useUnreadCount } from "../../shared/hooks/mobile/use-notifications";
import { useSession } from "../../shared/stores/session";
import { BindChildForm } from "./components/bind-child-form/BindChildForm";
import { ChildScores } from "./components/child-scores/ChildScores";
import { ChildSwitcher } from "./components/child-switcher/ChildSwitcher";
import "./ParentGradesPage.css";

/**
 * 家长「记录」Tab（1:1 还原设计稿方案 B · 智能跳绳定稿）：
 * 顶部切换孩子白卡 + 孩子跳绳成长统计 Hero + 全部跳绳记录列表。
 */
export function ParentGradesPage() {
  const identity = useSession((s) => s.currentIdentity);
  const unread = useUnreadCount();
  const query = useGuardianChildren();
  const children = query.data?.items ?? [];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showBind, setShowBind] = useState(false);
  const selected =
    children.find((c) => c.studentIndexId === selectedId) ?? children[0];

  if (showBind) {
    return (
      <MobileShell
        title="绑定孩子"
        identityType={identity?.type}
        onBack={() => setShowBind(false)}
      >
        <main className="parent-grades-page">
          <BindChildForm
            onBound={() => {
              setShowBind(false);
              void query.refetch();
            }}
          />
        </main>
      </MobileShell>
    );
  }

  return (
    <MobileShell title="记录" identityType={identity?.type} unread={unread}>
      <PullRefresh
        onRefresh={async () => {
          await query.refetch();
        }}
      >
        <main className="parent-grades-page">
          {query.isLoading ? (
            <p className="parent-grades-state" role="status">
              <Spinner size="sm" /> 正在加载孩子信息…
            </p>
          ) : query.isError ? (
            <div className="parent-grades-state" role="alert">
              <span>孩子信息加载失败。</span>
              <Button
                variant="secondary"
                size="sm"
                onPress={() => void query.refetch()}
              >
                重试
              </Button>
            </div>
          ) : children.length === 0 ? (
            <div className="parent-grades-empty-card">
              <p>还没有绑定孩子，请先完成绑定后查看跳绳记录。</p>
              <Button variant="primary" onPress={() => setShowBind(true)}>
                + 绑定孩子
              </Button>
            </div>
          ) : (
            <>
              <ChildSwitcher
                items={children}
                selectedId={selected?.studentIndexId ?? null}
                onSelect={setSelectedId}
                onAddChild={() => setShowBind(true)}
              />
              {selected ? <ChildScores child={selected} /> : null}
            </>
          )}
        </main>
      </PullRefresh>
    </MobileShell>
  );
}
