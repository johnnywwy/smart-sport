import { Button, Modal, Spinner } from "@heroui/react";
import type { DeletedDepartment } from "@smart-sport/contracts";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { TableQuery } from "../../../../../shared/components/data-table/types";
import { deletedDepartmentsOptions } from "../../hooks/use-departments";
import "./DeletedDepartmentsPanel.css";

const initialQuery = (): TableQuery => ({
  page: 1,
  pageSize: 20,
  keyword: "",
  filters: {},
  deleted: true,
});

export function DeletedDepartmentsPanel({
  identityId,
  open,
  onOpenChange,
  onRestore,
}: {
  identityId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRestore: (row: DeletedDepartment) => Promise<unknown>;
}) {
  const [query, setQuery] = useState(initialQuery);
  const data = useQuery({
    ...deletedDepartmentsOptions(identityId),
    enabled: open,
  });
  const items = data.data?.items ?? [];
  const keyword = query.keyword.trim();
  const filtered = keyword
    ? items.filter((item) => item.name.includes(keyword))
    : items;
  const total = filtered.length;
  const pageItems = filtered.slice(
    (query.page - 1) * query.pageSize,
    query.page * query.pageSize,
  );
  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) setQuery(initialQuery());
        onOpenChange(next);
      }}
    >
      <Modal.Backdrop>
        <Modal.Container size="lg" placement="center" scroll="inside">
          <Modal.Dialog className="deleted-departments-dialog">
            <Modal.Header>
              <Modal.Heading>部门回收站</Modal.Heading>
              <Modal.CloseTrigger />
            </Modal.Header>
            <Modal.Body>
              <p className="deleted-departments-note">
                只列出保留期内已删除的叶子部门。恢复时父部门须仍存在，同级同名部门存在时将提示冲突。
              </p>
              {data.isPending ? (
                <div className="deleted-departments-state" role="status">
                  <Spinner size="sm" />
                  正在加载已删部门…
                </div>
              ) : data.isError ? (
                <div className="deleted-departments-state" role="alert">
                  <p>已删部门加载失败，请稍后重试。</p>
                  <Button
                    variant="secondary"
                    onPress={() => void data.refetch()}
                  >
                    重新加载
                  </Button>
                </div>
              ) : (
                <DataTable<DeletedDepartment>
                  scopeKey={`${identityId}:departments-deleted`}
                  data={{
                    items: pageItems,
                    total,
                    page: query.page,
                    pageSize: query.pageSize,
                  }}
                  query={query}
                  onQueryChange={setQuery}
                  status={{
                    loading: data.isFetching,
                    error: false,
                  }}
                  config={{
                    title: "已删部门",
                    description: "按删除时间倒序，过期数据将由清理任务移除",
                    searchPlaceholder: "部门名称",
                    searchMaxLength: 100,
                    permissions: [],
                    recycleBin: true,
                    columns: [
                      {
                        id: "name",
                        label: "部门名称",
                        required: true,
                        render: (row) => row.name,
                      },
                      {
                        id: "parentName",
                        label: "上级部门",
                        render: (row) => row.parentName ?? "—",
                      },
                      {
                        id: "deletedAt",
                        label: "删除时间",
                        render: (row) =>
                          new Date(row.deletedAt).toLocaleString("zh-CN", {
                            hour12: false,
                          }),
                      },
                    ],
                    rowLabel: (row) => row.name,
                    rowActions: [
                      {
                        action: "restore",
                        label: "恢复",
                        confirmation:
                          "恢复后该部门将回到组织架构原位置。如同级已存在同名部门将提示冲突。",
                        onPress: (row) => {
                          void onRestore(row).catch(() => undefined);
                        },
                      },
                    ],
                  }}
                />
              )}
            </Modal.Body>
            <Modal.Footer>
              <Button variant="secondary" onPress={() => onOpenChange(false)}>
                关闭
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
