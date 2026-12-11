import { Button, Form, Input, TextField } from "@heroui/react";
import type { ClassWorkspaceOptions } from "@smart-sport/contracts";
import { useState } from "react";
import type { TableQuery } from "../../../../../shared/components/data-table/types";
import { ClassFilterSelect } from "../class-filter-select/ClassFilterSelect";
import "./ClassFilters.css";

export function ClassFilters({
  query,
  candidates,
  disabled,
  onChange,
}: {
  query: TableQuery;
  candidates: ClassWorkspaceOptions;
  disabled: boolean;
  onChange: (query: TableQuery) => void;
}) {
  const [keyword, setKeyword] = useState(query.keyword);
  const [filters, setFilters] = useState(query.filters);
  return (
    <Form
      className="data-table-filters class-filters"
      onSubmit={(event) => {
        event.preventDefault();
        onChange({ ...query, page: 1, keyword: keyword.trim(), filters });
      }}
    >
      <ClassFilterSelect
        label="全部年级"
        value={filters.grade ?? ""}
        disabled={disabled}
        options={candidates.grades.map((g) => ({
          id: String(g.code),
          name: g.name,
        }))}
        onChange={(grade) => setFilters((current) => ({ ...current, grade }))}
      />
      <ClassFilterSelect
        label="全部学院"
        value={filters.collegeId ?? ""}
        disabled={disabled}
        options={candidates.colleges}
        onChange={(collegeId) =>
          setFilters((current) => ({ ...current, collegeId, majorId: "" }))
        }
      />
      <ClassFilterSelect
        label="全部专业"
        value={filters.majorId ?? ""}
        disabled={disabled}
        options={candidates.majors.filter(
          (m) => !filters.collegeId || m.collegeId === filters.collegeId,
        )}
        onChange={(majorId) =>
          setFilters((current) => ({ ...current, majorId }))
        }
      />
      <TextField
        aria-label="班级名称"
        value={keyword}
        onChange={setKeyword}
        isDisabled={disabled}
        className="data-table-search"
      >
        <Input type="search" placeholder="班级名称" maxLength={100} />
      </TextField>
      <Button
        type="submit"
        className="data-table-button data-table-query"
        isDisabled={disabled}
      >
        查询
      </Button>
      <Button
        className="data-table-button data-table-secondary"
        isDisabled={disabled}
        onPress={() => {
          setKeyword("");
          setFilters({});
          onChange({ ...query, page: 1, keyword: "", filters: {} });
        }}
      >
        重置
      </Button>
    </Form>
  );
}
