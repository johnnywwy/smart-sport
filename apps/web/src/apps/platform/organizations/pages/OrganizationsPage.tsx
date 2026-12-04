import type { Organization } from "@smart-sport/contracts";
import { useState } from "react";
import { OrganizationForm } from "../components/organization-form/OrganizationForm";
import { OrganizationList } from "../components/organization-list/OrganizationList";
import { OrganizationToggleDialog } from "../components/organization-toggle-dialog/OrganizationToggleDialog";
import { useOrganizationMutations } from "../hooks/use-organization-mutations";
import { useOrganizations } from "../hooks/use-organizations";
import { organizationPermissions } from "../organization-state";
import "./OrganizationsPage.css";

export function OrganizationsPage({ identityId }: { identityId: string }) {
  const data = useOrganizations(identityId);
  const mutations = useOrganizationMutations(identityId);
  const [editing, setEditing] = useState<
    { mode: "create" } | { mode: "update"; row: Organization } | null
  >(null);
  const [toggling, setToggling] = useState<Organization | null>(null);

  const reload = async (id: string) => {
    const result = await data.list.refetch();
    const row = result.data?.items.find((item) => item.id === id);
    if (!row) throw new Error("机构不存在或已被删除。");
    return row;
  };

  return (
    <div className="organizations-page">
      <OrganizationList
        identityId={identityId}
        data={data.list.data?.items}
        total={data.list.data?.total ?? 0}
        query={data.query}
        permissions={organizationPermissions(data.capabilities.data)}
        onQueryChange={data.setQuery}
        onCreate={() => setEditing({ mode: "create" })}
        onEdit={(row) => setEditing({ mode: "update", row })}
        onToggle={(row) => setToggling(row)}
        status={{
          loading: data.list.isPending,
          error: data.list.isError,
          onRetry: () => {
            void data.list.refetch();
          },
        }}
      />
      {editing?.mode === "create" && (
        <OrganizationForm
          identityId={identityId}
          mode="create"
          onClose={() => setEditing(null)}
          onCreate={mutations.create}
        />
      )}
      {editing?.mode === "update" && (
        <OrganizationForm
          identityId={identityId}
          mode="update"
          row={editing.row}
          onClose={() => setEditing(null)}
          onUpdate={mutations.update}
          onReload={() => reload(editing.row.id)}
        />
      )}
      {toggling && (
        <OrganizationToggleDialog
          row={toggling}
          mutations={mutations}
          onClose={() => setToggling(null)}
        />
      )}
    </div>
  );
}
