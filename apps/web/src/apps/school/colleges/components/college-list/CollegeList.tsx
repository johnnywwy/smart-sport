import { Button, Input, Spinner } from "@heroui/react";
import type { College } from "@smart-sport/contracts";
import { useState } from "react";
import type { DataTableProps } from "../../../../../shared/components/data-table/types";
import type { CollegeTarget } from "../../college-state";
import "./CollegeList.css";

export function CollegeList({
  selectedId,
  canCreate,
  canImport,
  canExport,
  onSelect,
  onOpen,
  onImport,
  onExport,
  onRestore,
  data,
  query,
  onQueryChange,
  status,
}: Omit<DataTableProps<College>, "config"> & {
  selectedId: string | null;
  canCreate: boolean;
  canImport: boolean;
  canExport: boolean;
  onSelect: (college: College) => void;
  onOpen: (target: CollegeTarget) => void;
  onImport: () => void;
  onExport: () => void;
  onRestore: (
    kind: "college" | "major",
    id: string,
    version: number,
    label: string,
  ) => void;
}) {
  const [keyword, setKeyword] = useState(query.keyword);
  const totalPages = Math.max(1, Math.ceil(data.total / query.pageSize));
  const submitSearch = (nextKeyword: string) => {
    onQueryChange({ ...query, keyword: nextKeyword.trim(), page: 1 });
  };

  return (
    <aside className="college-sidebar" aria-label="学院列表">
      <div
        className="college-sidebar-tabs"
        role="tablist"
        aria-label="学院视图"
      >
        <Button
          size="sm"
          variant="ghost"
          className="college-sidebar-tab"
          data-active={!query.deleted}
          onPress={() => onQueryChange({ ...query, deleted: false, page: 1 })}
        >
          全部学院
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="college-sidebar-tab"
          data-active={Boolean(query.deleted)}
          onPress={() => onQueryChange({ ...query, deleted: true, page: 1 })}
        >
          回收站
        </Button>
      </div>

      <Input
        aria-label="搜索学院名称"
        className="college-sidebar-search"
        maxLength={100}
        placeholder="搜索学院名称"
        value={keyword}
        onChange={(e) => {
          const val = e.target.value;
          setKeyword(val);
          if (val === "" && query.keyword !== "") submitSearch("");
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") submitSearch(keyword);
        }}
      />

      {status?.loading ? (
        <div className="college-sidebar-state" role="status">
          <Spinner size="sm" />
          <span>正在加载学院…</span>
        </div>
      ) : status?.error ? (
        <div className="college-sidebar-state" role="alert">
          <span>加载失败</span>
          {status.onRetry && (
            <Button size="sm" variant="secondary" onPress={status.onRetry}>
              重试
            </Button>
          )}
        </div>
      ) : data.items.length === 0 ? (
        <p className="college-sidebar-empty">
          {query.deleted ? "回收站暂无已删除学院" : "暂无学院，可从下方新增"}
        </p>
      ) : (
        <div className="college-sidebar-items" role="listbox" aria-label="学院">
          {data.items.map((row) => {
            const active = selectedId === row.id && !query.deleted;
            const canUpdate = row.allowedActions.includes("update");
            const canDelete = row.allowedActions.includes("delete");
            const canRestore = row.allowedActions.includes("restore");
            return (
              <div
                key={row.id}
                className="college-sidebar-row"
                data-selected={active}
              >
                <Button
                  variant="ghost"
                  className="college-sidebar-item"
                  aria-label={`查看${row.name}的专业`}
                  aria-pressed={active}
                  onPress={() => onSelect(row)}
                >
                  <span className="college-sidebar-name" title={row.name}>
                    {row.name}
                  </span>
                </Button>
                <span className="college-sidebar-row-actions">
                  {query.deleted ? (
                    canRestore && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="college-sidebar-action"
                        onPress={() =>
                          onRestore("college", row.id, row.version, row.name)
                        }
                      >
                        恢复
                      </Button>
                    )
                  ) : (
                    <>
                      {canUpdate && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="college-sidebar-action"
                          aria-label={`编辑${row.name}`}
                          onPress={() =>
                            onOpen({
                              kind: "college",
                              mode: "update",
                              id: row.id,
                            })
                          }
                        >
                          编辑
                        </Button>
                      )}
                      {canDelete && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="college-sidebar-action college-sidebar-action-danger"
                          aria-label={`删除${row.name}`}
                          onPress={() =>
                            onOpen({
                              kind: "college",
                              mode: "delete",
                              id: row.id,
                            })
                          }
                        >
                          删除
                        </Button>
                      )}
                    </>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div className="college-sidebar-pager">
          <Button
            size="sm"
            variant="ghost"
            isDisabled={query.page <= 1}
            onPress={() => onQueryChange({ ...query, page: query.page - 1 })}
          >
            上一页
          </Button>
          <span>
            {query.page} / {totalPages}
          </span>
          <Button
            size="sm"
            variant="ghost"
            isDisabled={query.page >= totalPages}
            onPress={() => onQueryChange({ ...query, page: query.page + 1 })}
          >
            下一页
          </Button>
        </div>
      )}

      {!query.deleted && canCreate && (
        <Button
          variant="secondary"
          className="college-sidebar-create"
          onPress={() => onOpen({ kind: "college", mode: "create" })}
        >
          新增学院
        </Button>
      )}

      {!query.deleted && (canImport || canExport) && (
        <div className="college-sidebar-io">
          {canImport && (
            <Button
              size="sm"
              variant="ghost"
              className="college-sidebar-io-btn"
              onPress={onImport}
            >
              导入
            </Button>
          )}
          {canExport && (
            <Button
              size="sm"
              variant="ghost"
              className="college-sidebar-io-btn"
              onPress={onExport}
            >
              导出
            </Button>
          )}
        </div>
      )}
    </aside>
  );
}
