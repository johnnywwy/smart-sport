import { Button, SearchField, Spinner } from "@heroui/react";
import type { scopeSchoolsSchema } from "@smart-sport/contracts";
import type { SchoolChoice } from "../../types/school";
import "./SchoolOptions.css";

type SchoolPage = ReturnType<typeof scopeSchoolsSchema.parse>;
export function SchoolOptions({
  data,
  query,
  status,
  recent = [],
  selectedId,
  onQueryChange,
  onSelect,
}: {
  data: SchoolPage | undefined;
  query: { keyword: string; page: number };
  status: { loading: boolean; error: boolean; retry: () => void };
  recent?: readonly SchoolChoice[];
  selectedId?: string | undefined;
  onQueryChange: (query: { keyword: string; page: number }) => void;
  onSelect: (school: SchoolChoice) => void;
}) {
  const showRecent = !query.keyword && recent.length > 0;
  const recentIds = new Set(showRecent ? recent.map((s) => s.id) : []);
  const visibleItems = (data?.items ?? []).filter(
    (row) => row.allowedActions.includes("view") && !recentIds.has(row.id),
  );
  const option = (school: SchoolChoice) => {
    const active = school.id === selectedId;
    return (
      <Button
        key={school.id}
        variant="ghost"
        className={`school-option${active ? " school-option-active" : ""}`}
        {...(active ? { "aria-current": "true" as const } : {})}
        onPress={() => onSelect(school)}
      >
        <span className="school-option-name">{school.name}</span>
        <span className="school-option-meta">
          <small>{school.regionName}</small>
          {active ? (
            <svg
              className="school-option-check"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M20 6 9 17l-5-5" />
            </svg>
          ) : null}
        </span>
      </Button>
    );
  };
  const showPagination = Boolean(
    data && !status.error && data.total > data.pageSize,
  );
  return (
    <div className="school-options">
      <SearchField
        aria-label="搜索学校名称"
        className="school-options-search"
        value={query.keyword}
        onChange={(keyword) => onQueryChange({ keyword, page: 1 })}
      >
        <SearchField.Group>
          <SearchField.SearchIcon />
          <SearchField.Input placeholder="搜索学校名称…" />
          <SearchField.ClearButton />
        </SearchField.Group>
      </SearchField>
      <div className="school-options-list">
        {showRecent && (
          <div className="school-options-group">
            <p className="school-options-caption">最近访问</p>
            {recent.map(option)}
          </div>
        )}
        <div className="school-options-group">
          <div className="school-options-caption-row">
            <p className="school-options-caption">
              {showRecent ? "其他学校" : "全部学校"}
            </p>
            {data && !status.error ? (
              <span className="school-options-count">共 {data.total} 所</span>
            ) : null}
          </div>
          {status.loading ? (
            <div className="school-options-state" role="status">
              <Spinner size="sm" />
              正在加载学校…
            </div>
          ) : status.error ? (
            <div className="school-options-state" role="alert">
              学校加载失败
              <Button size="sm" variant="secondary" onPress={status.retry}>
                重新加载
              </Button>
            </div>
          ) : !data?.items.length ? (
            <p className="school-options-state" role="status">
              {query.keyword
                ? "没有找到符合条件的学校"
                : "暂无可选学校，请联系管理员确认负责范围。"}
            </p>
          ) : visibleItems.length ? (
            visibleItems.map(option)
          ) : (
            <p className="school-options-state" role="status">
              已在上方“最近访问”中列出全部学校
            </p>
          )}
        </div>
      </div>
      {showPagination && data && (
        <div className="school-options-pagination">
          <span>
            第 {query.page} /{" "}
            {Math.max(1, Math.ceil(data.total / data.pageSize))} 页
          </span>
          <Button
            size="sm"
            variant="ghost"
            isDisabled={status.loading || query.page <= 1}
            onPress={() => onQueryChange({ ...query, page: query.page - 1 })}
          >
            上一页
          </Button>
          <Button
            size="sm"
            variant="ghost"
            isDisabled={
              status.loading || query.page * data.pageSize >= data.total
            }
            onPress={() => onQueryChange({ ...query, page: query.page + 1 })}
          >
            下一页
          </Button>
        </div>
      )}
    </div>
  );
}
