import type {
  CreateOrganizationRequest,
  Organization,
  UpdateOrganizationRequest,
} from "@smart-sport/contracts";
import { useState } from "react";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import { RegionPicker } from "../../../../../shared/components/region-picker/RegionPicker";
import type { FormSubmissionContext } from "../../../../../shared/components/schema-form/types";
import { useRegionTree } from "../../../../../shared/hooks/use-region-tree";
import { organizationFormSchema } from "../../organization-state";
import "./OrganizationForm.css";

type Props = {
  identityId: string;
  onClose: () => void;
} & (
  | {
      mode: "create";
      row?: undefined;
      onCreate: (
        input: CreateOrganizationRequest,
        context: FormSubmissionContext,
      ) => Promise<unknown>;
      onUpdate?: undefined;
      onReload?: undefined;
    }
  | {
      mode: "update";
      row: Organization;
      onUpdate: (
        id: string,
        input: UpdateOrganizationRequest,
        context: FormSubmissionContext,
      ) => Promise<unknown>;
      onReload: () => Promise<Organization>;
      onCreate?: undefined;
    }
);

export function OrganizationForm(props: Props) {
  const { identityId, onClose } = props;
  const [loaded, setLoaded] = useState(props.row);
  const [expanded, setExpanded] = useState<string[]>(
    props.row?.regionCode
      ? [
          `${props.row.regionCode.slice(0, 2)}0000`,
          `${props.row.regionCode.slice(0, 4)}00`,
        ]
      : [],
  );
  const regions = useRegionTree(identityId, expanded);
  const nameField = {
    name: "name",
    label: "机构名称",
    placeholder: "请输入机构全称",
    validationMessage: "请填写机构名称，2 到 128 字",
  };
  const regionField = {
    name: "regionCode",
    label: "负责范围",
    required: false,
    description: "教育局必须选择管辖区划；代理商可留空表示不限定注册地。",
    type: "custom" as const,
    render: (state: {
      value: unknown;
      disabled: boolean;
      invalid: boolean;
      errorId: string;
      onChange: (value: unknown) => void;
    }) => (
      <RegionPicker
        value={typeof state.value === "string" ? state.value : null}
        {...regions}
        selectedLabel={loaded?.regionName ?? ""}
        expandedCodes={expanded}
        onExpandedChange={setExpanded}
        onChange={state.onChange}
        onRetry={regions.retry}
        disabled={state.disabled}
        invalid={state.invalid}
        errorId={state.errorId}
      />
    ),
  };
  if (props.mode === "create")
    return (
      <FormDialog
        isOpen
        scopeKey={`${identityId}:organization:create`}
        dialogClassName="organization-form"
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        title="新增机构"
        description="新增教育局或代理商；学校请走学校开通向导。"
        schema={organizationFormSchema(false)}
        fields={[
          {
            name: "type",
            label: "机构类型",
            type: "select" as const,
            required: true,
            options: [
              { value: "bureau", label: "教育局" },
              { value: "agent", label: "代理商" },
            ],
            validationMessage: "请选择教育局或代理商",
          },
          nameField,
          regionField,
        ]}
        initialValues={{ type: "bureau", name: "" }}
        columns={2}
        submitLabel="保存"
        rule="新增后立即生效；教育局缺少管辖区划会被拒绝。"
        onSubmit={async (values, context) => {
          await props.onCreate(values, context);
        }}
      />
    );
  const row = props.row;
  if (!loaded) return null;
  return (
    <FormDialog
      isOpen
      scopeKey={`${identityId}:organization:${row.id}:${row.version}`}
      dialogClassName="organization-form"
      version={row.version}
      disabled={!loaded.allowedActions.includes("update")}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={`编辑机构 · ${loaded.name}`}
      description="机构类型不可修改；教育局必须保留管辖区划。"
      schema={organizationFormSchema(true)}
      fields={[nameField, regionField]}
      initialValues={{ name: row.name, regionCode: row.regionCode }}
      columns={2}
      submitLabel="保存"
      onSubmit={async (values, context) => {
        await props.onUpdate(row.id, values, context);
      }}
      onReload={async () => {
        const next = await props.onReload();
        setLoaded(next);
        return {
          values: { name: next.name, regionCode: next.regionCode },
          version: next.version,
        };
      }}
    />
  );
}
