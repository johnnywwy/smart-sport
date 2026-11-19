import { SearchField } from "@heroui/react";
import type { ScopeOption } from "@smart-sport/contracts";
import { TablePagination } from "../../../data-table/components/table-pagination/TablePagination";
import { scopeKey } from "../../scope-selection";
import type { ScopeListCandidates } from "../../types";
import { ScopeLoadState } from "../scope-load-state/ScopeLoadState";
import { ScopeOptionCheck } from "../scope-option-check/ScopeOptionCheck";
import "./ScopeLocalOptions.css";

export function ScopeLocalOptions({
  kind,
  data,
  value,
  disabled,
  onToggle,
}: {
  kind: "grade" | "college";
  data: ScopeListCandidates;
  value: readonly ScopeOption[];
  disabled: boolean;
  onToggle: (item: ScopeOption, checked: boolean) => void;
}) {
  const noun = kind === "grade" ? "年级" : "学院";
  const groups =
    kind === "grade"
      ? (["小学", "初中", "高中", "大学"] as const)
          .map((name, index) => ({
            name,
            items: data.items.filter(
              (item) => Math.floor(Number(item.value) / 10) === index + 1,
            ),
          }))
          .filter((group) => group.items.length > 0)
      : [{ name: "本校学院", items: data.items }];
  return (
    <div className="scope-local-options">
      {kind === "college" && (
        <SearchField
          aria-label="搜索学院名称"
          value={data.keyword}
          onChange={data.onKeywordChange}
          maxLength={100}
        >
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input placeholder="搜索学院名称" />
            <SearchField.ClearButton aria-label="清空学院搜索" />
          </SearchField.Group>
        </SearchField>
      )}
      <ScopeLoadState
        state={data}
        empty={data.items.length === 0}
        noun={noun}
      />
      {!data.loading && !data.error && (
        <>
          <div className="scope-local-options-list" data-kind={kind}>
            {groups.map((group) => (
              <section key={group.name} aria-label={group.name}>
                <h4>{group.name}</h4>
                <div className="scope-local-options-items">
                  {group.items.map((item) => (
                    <ScopeOptionCheck
                      key={scopeKey(item)}
                      item={item}
                      selected={value.some(
                        (entry) => scopeKey(entry) === scopeKey(item),
                      )}
                      disabled={disabled}
                      onChange={(checked) => onToggle(item, checked)}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
          {kind === "college" && (
            <TablePagination
              query={{
                page: data.page,
                pageSize: data.pageSize,
                keyword: data.keyword,
                filters: {},
                deleted: false,
              }}
              total={data.total}
              disabled={false}
              onChange={(patch) => data.onPageChange(patch.page ?? 1)}
              pageSizes={false}
            />
          )}
        </>
      )}
      <p className="scope-picker-hint">
        {kind === "grade"
          ? "按本校各学段的实际学制列出年级，不包含已毕业年级。"
          : "仅显示本校有效学院；搜索和翻页不会清空已选项。"}
      </p>
    </div>
  );
}
