import type { IdentitySummary } from "@smart-sport/contracts";
import { useEffect, useState } from "react";
import { CurrentSchoolPicker } from "../../../../shared/components/current-school-picker/CurrentSchoolPicker";
import { useCurrentSchool } from "../../../../shared/hooks/use-current-school";
import {
  type SchoolPermissions,
  useMenuSchools,
} from "../../../../shared/hooks/use-menu-schools";
import "./GlobalSchoolSwitcher.css";

const MULTI_SCHOOL_IDENTITIES = new Set(["company", "bureau", "agent"]);
const BASE_PERMISSIONS: SchoolPermissions = ["ops:school:view"];
const ROPE_PERMISSIONS: SchoolPermissions = [
  "rope:device:view",
  "ops:school:view",
];

/**
 * 顶栏全局当前学校切换器：仅对公司、教育局、代理商等跨校/多校身份显示；
 * 学校管理员与教师本身归属本校，不渲染此入口。
 */
export function GlobalSchoolSwitcher({
  identity,
  moduleCode,
}: {
  identity: IdentitySummary;
  moduleCode: string;
}) {
  if (!MULTI_SCHOOL_IDENTITIES.has(identity.type)) return null;
  return (
    <GlobalSchoolSwitcherInner
      identityId={identity.id}
      permissions={moduleCode === "rope" ? ROPE_PERMISSIONS : BASE_PERMISSIONS}
    />
  );
}

function GlobalSchoolSwitcherInner({
  identityId,
  permissions,
}: {
  identityId: string;
  permissions: SchoolPermissions;
}) {
  const [query, setQuery] = useState({ keyword: "", page: 1 });
  const schools = useMenuSchools(
    identityId,
    { ...query, pageSize: 20 },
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

  return (
    <div className="global-school-switcher">
      <CurrentSchoolPicker
        name={context.selected?.name}
        selectedId={context.selected?.id}
        data={schools.isFetching ? undefined : schools.data}
        query={query}
        onQueryChange={setQuery}
        recent={context.recent}
        onSelect={context.select}
        status={{
          loading: schools.isPending || schools.isFetching || context.checking,
          error: schools.isError,
          retry: () => void schools.refetch(),
        }}
      />
    </div>
  );
}
