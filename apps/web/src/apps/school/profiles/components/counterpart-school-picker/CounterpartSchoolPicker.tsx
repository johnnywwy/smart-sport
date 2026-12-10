import { Button, SearchField, Spinner } from "@heroui/react";
import { useState } from "react";
import { useCounterpartSchools } from "../../hooks/use-counterpart-schools";
import "./CounterpartSchoolPicker.css";

/**
 * 对口学校选择：搜索启用中的学校（排除本校），选中后回填表单字段。
 * 可清空表示不设对口；不设时毕业只能“只办毕业”，不生成升学转入。
 */
export function CounterpartSchoolPicker({
  identityId,
  schoolId,
  value,
  valueName,
  disabled,
  onChange,
}: {
  identityId: string;
  schoolId: string;
  value: string | null;
  valueName?: string | undefined;
  disabled?: boolean;
  onChange: (schoolId: string | null, name: string | null) => void;
}) {
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const options = useCounterpartSchools(
    identityId,
    schoolId,
    { page, pageSize: 20, ...(keyword ? { keyword } : {}) },
    !disabled,
  );
  const selectedName =
    valueName ??
    options.data?.items.find((item) => item.id === value)?.name ??
    null;

  return (
    <div className="counterpart-picker">
      <div className="counterpart-picker-current">
        <span>
          {value ? `当前对口：${selectedName ?? "已选择"}` : "尚未设置对口学校"}
        </span>
        {value && !disabled && (
          <Button
            size="sm"
            variant="ghost"
            onPress={() => onChange(null, null)}
          >
            清除
          </Button>
        )}
      </div>
      <SearchField
        aria-label="搜索对口学校"
        value={keyword}
        onChange={(next) => {
          setKeyword(next);
          setPage(1);
        }}
        isDisabled={disabled ?? false}
      >
        <SearchField.Group>
          <SearchField.SearchIcon />
          <SearchField.Input placeholder="搜索学校名称" />
          <SearchField.ClearButton />
        </SearchField.Group>
      </SearchField>
      <div className="counterpart-picker-list">
        {options.isPending ? (
          <span role="status">
            <Spinner size="sm" /> 正在加载学校…
          </span>
        ) : options.isError ? (
          <span role="alert">
            学校加载失败
            <Button
              size="sm"
              variant="secondary"
              onPress={() => void options.refetch()}
            >
              重新加载
            </Button>
          </span>
        ) : !options.data?.items.length ? (
          <span role="status">
            {keyword ? "没有找到符合条件的学校" : "暂无其他启用中的学校"}
          </span>
        ) : (
          options.data.items.map((school) => (
            <Button
              key={school.id}
              variant="ghost"
              className="counterpart-picker-option"
              isDisabled={disabled ?? false}
              onPress={() => onChange(school.id, school.name)}
            >
              <span>{school.name}</span>
              <small>{school.regionName}</small>
            </Button>
          ))
        )}
      </div>
      {options.data && !options.isError && (
        <div className="counterpart-picker-pagination">
          <span>共 {options.data.total} 所</span>
          <Button
            size="sm"
            variant="ghost"
            isDisabled={options.isPending || page <= 1}
            onPress={() => setPage((current) => current - 1)}
          >
            上一页
          </Button>
          <span>{page}</span>
          <Button
            size="sm"
            variant="ghost"
            isDisabled={
              options.isPending ||
              page * options.data.pageSize >= options.data.total
            }
            onPress={() => setPage((current) => current + 1)}
          >
            下一页
          </Button>
        </div>
      )}
    </div>
  );
}
