import { Button } from "@heroui/react";
import type { GuardianChild } from "@smart-sport/contracts";
import { useState } from "react";
import { useUnbindChild } from "../../../../shared/hooks/mobile/use-guardian-children";
import { useApiEvents } from "../../../../shared/stores/api-events";
import "./MyChildren.css";

const RELATION_NAMES: Record<GuardianChild["relation"], string> = {
  father: "父亲",
  mother: "母亲",
  other: "其他",
};

/** 我的孩子列表与解绑（T-213）：解绑需二次确认，解绑后只保留只读记录展示。 */
export function MyChildren({
  items,
  onAdd,
}: {
  items: readonly GuardianChild[];
  onAdd: () => void;
}) {
  const unbind = useUnbindChild();
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const doUnbind = async (child: GuardianChild) => {
    try {
      await unbind.mutateAsync(child.studentIndexId);
      useApiEvents
        .getState()
        .notifySuccess(`已解绑与${child.studentName}的关联。`, "解绑成功");
      setConfirmId(null);
    } catch {
      // 失败提示由统一右上角提示承担
    }
  };

  return (
    <section aria-label="我的孩子">
      <div className="my-children-head">
        <h2>我的孩子</h2>
        <Button variant="secondary" size="sm" onPress={onAdd}>
          添加绑定
        </Button>
      </div>
      {items.length === 0 ? (
        <p className="my-children-empty">还没有绑定孩子，点“添加绑定”开始。</p>
      ) : (
        <div className="my-children-list">
          {items.map((child) => (
            <div key={child.studentIndexId} className="my-children-item">
              <div className="my-children-main">
                <span className="my-children-name">{child.studentName}</span>
                <span className="my-children-meta">
                  {child.schoolName} · {RELATION_NAMES[child.relation]} · 绑定于{" "}
                  {child.boundAt.slice(0, 10)}
                </span>
              </div>
              {confirmId === child.studentIndexId ? (
                <div className="my-children-confirm">
                  <Button
                    variant="danger-soft"
                    size="sm"
                    isDisabled={unbind.isPending}
                    onPress={() => void doUnbind(child)}
                  >
                    确认解绑
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onPress={() => setConfirmId(null)}
                  >
                    取消
                  </Button>
                </div>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  className="my-children-unbind"
                  onPress={() => setConfirmId(child.studentIndexId)}
                >
                  解绑
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
