import "./ListEmptyState.css";

/**
 * 列表空状态：区分「尚无数据」与「筛选后无结果」，避免用户误判为数据丢失。
 * 纯展示组件，不读取数据层；视觉与门户空状态一致（图标块加标题与说明）。
 */
export function ListEmptyState({
  filtered = false,
}: {
  /** 当前查询带关键字或筛选条件 */
  filtered?: boolean;
}) {
  return (
    <div className="list-empty-state" role="status">
      <span className="list-empty-symbol" aria-hidden="true">
        ○
      </span>
      <p>{filtered ? "没有符合条件的数据" : "暂无数据"}</p>
      <span>
        {filtered
          ? "请尝试调整搜索词或筛选条件。"
          : "这里还没有记录，新增后将显示在列表中。"}
      </span>
    </div>
  );
}
