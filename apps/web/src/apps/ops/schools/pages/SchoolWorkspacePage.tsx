import { Button, Spinner } from "@heroui/react";
import { type ReactNode, useEffect, useState } from "react";
import { CurrentSchoolPicker } from "../../../../shared/components/current-school-picker/CurrentSchoolPicker";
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
  renderContent?: (school: SchoolChoice, picker: ReactNode) => ReactNode;
}) {
  const [query, setQuery] = useState({ keyword: "", page: 1 });
  const schools = useMenuSchools(
    identityId,
    {
      ...query,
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

  const options = {
    data: schools.isFetching ? undefined : schools.data,
    query,
    onQueryChange: setQuery,
    recent: context.recent,
    onSelect: context.select,
    status: {
      loading: schools.isPending || schools.isFetching,
      error: schools.isError,
      retry: () => void schools.refetch(),
    },
  };
  if (context.selected && renderContent)
    return renderContent(
      context.selected,
      <CurrentSchoolPicker name={context.selected.name} {...options} />,
    );
  const loadingInitial =
    context.checking ||
    schools.isPending ||
    (!context.selected && !schools.isError && Boolean(firstVisible));
  return (
    <section className="school-workspace">
      <header className="school-workspace-heading">
        <h1>{name}</h1>
        {context.selected && (
          <CurrentSchoolPicker name={context.selected.name} {...options} />
        )}
      </header>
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
              ? "院系专业仅适用于大学，学校类型与院系业务尚未开放。"
              : `${name}业务暂未开放。你可以在标题旁切换学校，或从侧栏选择其他菜单。`}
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
