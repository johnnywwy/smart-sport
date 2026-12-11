import { type ReactNode, useState } from "react";
import { AccessRecordList } from "../components/access-record-list/AccessRecordList";
import { AccessorList } from "../components/accessor-list/AccessorList";
import {
  type AccessorScope,
  initialAccessorQuery,
} from "../hooks/accessor-requests";
import { useAccessors } from "../hooks/use-accessors";
import "./AccessorsPage.css";

export function AccessorsPage({
  identityId,
  schoolId,
  schoolPicker,
}: {
  identityId: string;
  schoolId: string;
  schoolPicker?: ReactNode;
}) {
  return (
    <AccessorsWorkspace
      key={`${identityId}:${schoolId}`}
      scope={{ identityId, schoolId }}
      schoolPicker={schoolPicker}
    />
  );
}

function AccessorsWorkspace({
  scope,
  schoolPicker,
}: {
  scope: AccessorScope;
  schoolPicker?: ReactNode;
}) {
  const [query, setQuery] = useState(initialAccessorQuery);
  const data = useAccessors(scope, query);
  const people = data.people.data ?? {
    items: [],
    total: 0,
    page: query.page,
    pageSize: query.pageSize,
  };
  const records = data.records.data ?? {
    items: [],
    total: 0,
    page: query.page,
    pageSize: query.pageSize,
  };
  return (
    <section className="accessors-page">
      {schoolPicker && <div className="accessors-picker">{schoolPicker}</div>}
      <div className="accessors-stack">
        <AccessorList
          scopeKey={JSON.stringify(scope)}
          data={{
            ...people,
            items: people.items.map((item) => ({
              ...item,
              id: item.identityId,
              allowedActions: [],
            })),
          }}
          query={query}
          onQueryChange={setQuery}
          status={{
            loading: data.people.isPending,
            error: data.people.isError,
            onRetry: () => void data.people.refetch(),
          }}
        />
        <AccessRecordList
          scopeKey={`${JSON.stringify(scope)}:records`}
          data={{
            ...records,
            items: records.items.map((item) => ({
              ...item,
              allowedActions: [],
            })),
          }}
          query={query}
          onQueryChange={setQuery}
          status={{
            loading: data.records.isPending,
            error: data.records.isError,
            onRetry: () => void data.records.refetch(),
          }}
        />
      </div>
    </section>
  );
}
