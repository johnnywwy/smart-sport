import { Button } from "@heroui/react";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  ToggleForm,
  type ToggleFormTarget,
} from "../components/toggle-form/ToggleForm";
import {
  ToggleList,
  type ToggleListQuery,
} from "../components/toggle-list/ToggleList";
import { featureToggleListOptions } from "../hooks/feature-toggle-requests";
import { useFeatureToggleMutations } from "../hooks/use-feature-toggle-mutations";
import "./FeatureTogglesPage.css";

export function FeatureTogglesPage({ identityId }: { identityId: string }) {
  const [query, setQuery] = useState<ToggleListQuery>({
    page: 1,
    pageSize: 20,
    keyword: "",
    filters: {},
    deleted: false,
  });
  const [target, setTarget] = useState<ToggleFormTarget | null>(null);
  const list = useQuery(featureToggleListOptions(identityId));
  const mutations = useFeatureToggleMutations(identityId);
  const items = useMemo(() => list.data?.items ?? [], [list.data]);

  return (
    <div className="feature-toggles-page">
      <header className="feature-toggles-header">
        <div>
          <h1>功能开关</h1>
          <p>
            按全局、学校、组织三级关停功能。最具体层级优先，无行默认开启；关闭后导航隐藏且接口返回
            13007。
          </p>
        </div>
        <Button variant="primary" onPress={() => setTarget({ kind: "create" })}>
          新增开关
        </Button>
      </header>
      {list.isError ? (
        <div className="feature-toggles-error">
          <p>开关列表加载失败，请刷新重试。</p>
          <Button variant="secondary" onPress={() => void list.refetch()}>
            重试
          </Button>
        </div>
      ) : (
        <ToggleList
          identityId={identityId}
          items={items}
          query={query}
          onQueryChange={setQuery}
          onToggle={(row) => setTarget({ kind: "toggle", row })}
          onDelete={(row) => setTarget({ kind: "delete", row })}
        />
      )}
      {target ? (
        <ToggleForm
          identityId={identityId}
          target={target}
          onClose={() => setTarget(null)}
          onSet={async (input, context) => {
            await mutations.set(input, context);
          }}
          onDelete={async (id, version, context) => {
            await mutations.remove(id, version, context);
          }}
        />
      ) : null}
    </div>
  );
}
