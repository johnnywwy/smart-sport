import { Button, Spinner } from "@heroui/react";
import { type ReactNode, useEffect } from "react";
import { useCurrentSchool } from "../../../../shared/hooks/use-current-school";
import type { SchoolPermissions } from "../../../../shared/hooks/use-menu-schools";
import { useMenuSchools } from "../../../../shared/hooks/use-menu-schools";
import type { SchoolChoice } from "../../../../shared/types/school";
import "./SchoolWorkspacePage.css";

export function SchoolWorkspacePage({
  identityId,
  name,
  permissions,
  renderContent,
}: {
  identityId: string;
  name: string;
  permissions: SchoolPermissions;
  renderContent?: (school: SchoolChoice) => ReactNode;
}) {
  const schools = useMenuSchools(
    identityId,
    {
      keyword: "",
      page: 1,
      pageSize: 20,
    },
    permissions,
  );
  const context = useCurrentSchool(identityId, permissions);
  const firstVisible =
    context.recent[0] ??
    schools.data?.items.find((row) => row.allowedActions.includes("view"));

  useEffect(() => {
    if (
      !context.selected &&
      !context.checking &&
      !context.error &&
      !schools.isPending &&
      firstVisible
    ) {
      context.select(firstVisible);
    }
  }, [
    context.selected,
    context.checking,
    context.error,
    schools.isPending,
    firstVisible,
    context.select,
  ]);

  if (context.selected && renderContent) return renderContent(context.selected);
  const loadingInitial =
    context.checking ||
    schools.isPending ||
    (!context.selected && !schools.isError && Boolean(firstVisible));
  return (
    <section className="school-workspace">
      {loadingInitial ? (
        <div className="school-workspace-notice" role="status">
          <Spinner size="sm" />
          正在加载学校数据…
        </div>
      ) : context.error ? (
        <div className="school-workspace-notice" role="alert">
          学校访问权限校验失败，请重试。
          <Button variant="secondary" onPress={context.retry}>
            重新校验
          </Button>
        </div>
      ) : schools.isError ? (
        <div className="school-workspace-notice" role="alert">
          学校列表加载失败，请重试。
          <Button variant="secondary" onPress={() => void schools.refetch()}>
            重新加载
          </Button>
        </div>
      ) : context.selected ? (
        <div className="school-workspace-notice" role="status">
          <strong>{context.selected.name}</strong>
          <span>{context.selected.regionName}</span>
          <p>
            {name === "院系专业"
              ? "院系专业仅适用于大学学段。"
              : `${name}业务暂未开放。你可以在顶部切换学校，或从左侧选择其他菜单。`}
          </p>
        </div>
      ) : (
        <div className="school-workspace-notice" role="status">
          暂无可选学校，请联系管理员确认负责范围。
        </div>
      )}
    </section>
  );
}
