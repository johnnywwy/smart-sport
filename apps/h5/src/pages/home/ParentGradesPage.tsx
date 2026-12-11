import { Button, Spinner } from "@heroui/react";
import { useState } from "react";
import { MobileShell } from "../../shared/components/mobile-shell/MobileShell";
import { PullRefresh } from "../../shared/components/pull-refresh/PullRefresh";
import { useGuardianChildren } from "../../shared/hooks/mobile/use-guardian-children";
import { useSession } from "../../shared/stores/session";
import { BindChildForm } from "./components/bind-child-form/BindChildForm";
import { ChildScores } from "./components/child-scores/ChildScores";
import { ChildSwitcher } from "./components/child-switcher/ChildSwitcher";
import { MyChildren } from "./components/my-children/MyChildren";
import "./ParentGradesPage.css";

/**
 * 家长成绩页（T-213）：顶部切换孩子，选中孩子看成绩与趋势；
 * 无数据源时显示空状态，见 ChildScores。
 */
export function ParentGradesPage() {
  const identity = useSession((s) => s.currentIdentity);
  const query = useGuardianChildren();
  const children = query.data?.items ?? [];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showBind, setShowBind] = useState(false);
  const selected =
    children.find((c) => c.studentIndexId === selectedId) ?? children[0];

  return (
    <MobileShell title="成绩" identityType={identity?.type}>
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
            <p className="parent-grades-state">
              还没有绑定孩子，请先完成绑定后查看成绩。
            </p>
          ) : (
            <>
              <ChildSwitcher
                items={children}
                selectedId={selected?.studentIndexId ?? null}
                onSelect={setSelectedId}
              />
              {selected ? <ChildScores child={selected} /> : null}
            </>
          )}
          <MyChildren items={children} onAdd={() => setShowBind((v) => !v)} />
          {showBind ? (
            <BindChildForm
              onBound={() => {
                setShowBind(false);
                void query.refetch();
              }}
            />
          ) : null}
        </main>
      </PullRefresh>
    </MobileShell>
  );
}
