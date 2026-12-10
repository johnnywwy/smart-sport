import { Button, Spinner } from "@heroui/react";
import type { SchoolIdentityVisible } from "@smart-sport/contracts";
import "./SchoolVisiblePanel.css";

/** 校内成员实际可见面板：按所选动作显示命中行政班与学生数，不编造过程明细。 */
export function SchoolVisiblePanel({
  data,
  loading,
  error,
  onRetry,
}: {
  data: SchoolIdentityVisible | undefined;
  loading: boolean;
  error: Error | null;
  onRetry: () => void;
}) {
  return (
    <section className="school-visible-panel" aria-label="校内实际可见范围">
      {loading ? (
        <div role="status">
          <Spinner size="sm" />
          正在计算实际可见范围…
        </div>
      ) : error ? (
        <div role="alert">
          <p>实际可见范围读取失败。</p>
          <Button size="sm" variant="secondary" onPress={onRetry}>
            重新计算
          </Button>
        </div>
      ) : data ? (
        <>
          <p className="school-visible-panel-total">
            {data.permissionName}：实际可见 <strong>{data.classCount}</strong>{" "}
            个行政班、 <strong>{data.studentCount}</strong> 名学生
          </p>
          {data.roles.length ? (
            <p className="school-visible-panel-roles">
              贡献角色：{data.roles.map((r) => r.name).join("、")}
            </p>
          ) : (
            <p className="school-visible-panel-roles">
              没有角色授予此操作，实际可见为空。
            </p>
          )}
          <p className="school-visible-panel-note">
            按当前学年真实范围计算；调整部门、角色或负责范围后重新计算。
          </p>
        </>
      ) : null}
    </section>
  );
}
