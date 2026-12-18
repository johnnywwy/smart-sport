import { Tabs } from "@heroui/react";
import { useState } from "react";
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
}: {
  identityId: string;
  schoolId: string;
}) {
  return (
    <AccessorsWorkspace
      key={JSON.stringify([identityId, schoolId])}
      scope={{ identityId, schoolId }}
    />
  );
}

function AccessorsWorkspace({ scope }: { scope: AccessorScope }) {
  const [activeTab, setActiveTab] = useState<"people" | "records">("people");
  const [peopleQuery, setPeopleQuery] = useState(initialAccessorQuery);
  const [recordsQuery, setRecordsQuery] = useState(initialAccessorQuery);
  const data = useAccessors(scope, peopleQuery, recordsQuery);
  const people = data.people.data ?? {
    items: [],
    total: 0,
    page: peopleQuery.page,
    pageSize: peopleQuery.pageSize,
  };
  const records = data.records.data ?? {
    items: [],
    total: 0,
    page: recordsQuery.page,
    pageSize: recordsQuery.pageSize,
  };
  return (
    <section className="accessors-page">
      <header className="accessors-heading">
        <h1>谁能访问本校数据</h1>
      </header>
      <Tabs
        selectedKey={activeTab}
        onSelectionChange={(key) =>
          setActiveTab(key === "records" ? "records" : "people")
        }
      >
        <Tabs.ListContainer>
          <Tabs.List aria-label="本校数据访问视图">
            <Tabs.Tab id="people">
              可访问人员
              <Tabs.Indicator />
            </Tabs.Tab>
            <Tabs.Tab id="records">
              访问记录
              <Tabs.Indicator />
            </Tabs.Tab>
          </Tabs.List>
        </Tabs.ListContainer>
        <Tabs.Panel id="people">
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
            query={peopleQuery}
            onQueryChange={setPeopleQuery}
            status={{
              loading: data.people.isPending,
              error: data.people.isError,
              onRetry: () => void data.people.refetch(),
            }}
          />
        </Tabs.Panel>
        <Tabs.Panel id="records">
          <AccessRecordList
            scopeKey={`${JSON.stringify(scope)}:records`}
            data={{
              ...records,
              items: records.items.map((item) => ({
                ...item,
                allowedActions: [],
              })),
            }}
            query={recordsQuery}
            onQueryChange={setRecordsQuery}
            status={{
              loading: data.records.isPending,
              error: data.records.isError,
              onRetry: () => void data.records.refetch(),
            }}
          />
        </Tabs.Panel>
      </Tabs>
    </section>
  );
}
