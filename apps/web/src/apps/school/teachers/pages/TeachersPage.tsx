import { Button, Spinner, Tabs } from "@heroui/react";
import type { Teacher } from "@smart-sport/contracts";
import { type ReactNode, useState } from "react";
import { ExportDialog } from "../../../../shared/components/export-dialog/ExportDialog";
import { ImportWizard } from "../../../../shared/components/import-wizard/ImportWizard";
import { useExportCapabilities } from "../../../../shared/hooks/export/use-export-capability";
import { useExportDownload } from "../../../../shared/hooks/export/use-export-download";
import { useImportCapability } from "../../../../shared/hooks/import/use-import-capability";
import { useImportWizard } from "../../../../shared/hooks/import/use-import-wizard";
import { useAcademicSelection } from "../../../../shared/hooks/use-academic-selection";
import { AssignmentBatchDialog } from "../components/assignment-batch-dialog/AssignmentBatchDialog";
import { AssignmentCopyDialog } from "../components/assignment-copy-dialog/AssignmentCopyDialog";
import { AssignmentList } from "../components/assignment-list/AssignmentList";
import { TeacherDeleteDialog } from "../components/teacher-delete-dialog/TeacherDeleteDialog";
import { TeacherEditDialog } from "../components/teacher-edit-dialog/TeacherEditDialog";
import { TeacherForm } from "../components/teacher-form/TeacherForm";
import { TeacherList } from "../components/teacher-list/TeacherList";
import {
  initialTeacherQuery,
  teacherExportRequest,
} from "../hooks/teacher-requests";
import { useTeacherMutations } from "../hooks/use-teacher-mutations";
import { useTeachers } from "../hooks/use-teachers";
import type { TeacherCreateMode } from "../teacher-state";
import "./TeachersPage.css";

function TeacherImportWizard({
  schoolId,
  onExit,
  onChanged,
}: {
  schoolId: string;
  onExit: () => void;
  onChanged: () => void;
}) {
  const wizard = useImportWizard({
    feature: "teacher",
    schoolId,
    onExit,
    onChanged,
  });
  return <ImportWizard {...wizard} />;
}

export function TeachersPage({
  identityId,
  schoolId,
  schoolPicker,
}: {
  identityId: string;
  schoolId: string;
  schoolPicker?: ReactNode;
}) {
  const academic = useAcademicSelection(identityId);
  if (academic.status.loading || academic.status.error || !academic.queryPeriod)
    return (
      <section className="teachers-page">
        <header>
          <h1>教师管理</h1>
          {schoolPicker}
        </header>
        <div role={academic.status.error ? "alert" : "status"}>
          {academic.status.loading ? (
            <>
              <Spinner size="sm" /> 正在加载学年学期…
            </>
          ) : academic.status.error ? (
            <>
              <span>学年学期加载失败。</span>
              <Button variant="secondary" onPress={academic.status.retry}>
                重试
              </Button>
            </>
          ) : (
            "尚未设置当前学年学期，请先由管理员配置。"
          )}
        </div>
      </section>
    );
  return (
    <TeacherWorkspace
      identityId={identityId}
      schoolId={schoolId}
      period={academic.queryPeriod}
    />
  );
}
function TeacherWorkspace({
  identityId,
  schoolId,
  period,
}: {
  identityId: string;
  schoolId: string;
  period: NonNullable<ReturnType<typeof useAcademicSelection>["queryPeriod"]>;
}) {
  const [teacherQuery, setTeacherQuery] = useState(initialTeacherQuery);
  const [assignmentQuery, setAssignmentQuery] = useState(initialTeacherQuery);
  const [createMode, setCreateMode] = useState<TeacherCreateMode | null>(null);
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);
  const [deletingTeacher, setDeletingTeacher] = useState<Teacher | null>(null);
  const [assigningTeacher, setAssigningTeacher] = useState<Teacher | null>(
    null,
  );
  const [copyingAssignments, setCopyingAssignments] = useState(false);
  const [importing, setImporting] = useState(false);
  const scope = { identityId, schoolId, period };
  const data = useTeachers(scope, teacherQuery, assignmentQuery);
  const mutations = useTeacherMutations(scope);
  const canImport = useImportCapability(identityId, schoolId, "teacher");
  const exportCaps = useExportCapabilities(identityId, schoolId, "teacher");
  const exporter = useExportDownload({
    schoolId,
    request: (includeSensitive) =>
      teacherExportRequest(scope, teacherQuery, includeSensitive),
  });
  const teacherPage = data.teachers.data ?? {
    items: [],
    total: 0,
    page: teacherQuery.page,
    pageSize: teacherQuery.pageSize,
  };
  const assignmentPage = data.assignments.data ?? {
    items: [],
    total: 0,
    page: assignmentQuery.page,
    pageSize: assignmentQuery.pageSize,
  };
  const [activeTab, setActiveTab] = useState<"teachers" | "assignments">(
    "teachers",
  );
  if (importing) {
    return (
      <section className="teachers-page">
        <TeacherImportWizard
          schoolId={schoolId}
          onExit={() => setImporting(false)}
          onChanged={() => {
            void data.teachers.refetch();
          }}
        />
      </section>
    );
  }
  return (
    <section className="teachers-page">
      <header className="teachers-heading">
        <h1>教师管理</h1>
      </header>
      <Tabs
        selectedKey={activeTab}
        onSelectionChange={(key) =>
          setActiveTab(key === "assignments" ? "assignments" : "teachers")
        }
      >
        <Tabs.ListContainer>
          <Tabs.List aria-label="教师管理视图">
            <Tabs.Tab id="teachers">
              教师档案
              <Tabs.Indicator />
            </Tabs.Tab>
            <Tabs.Tab id="assignments">
              任课安排
              <Tabs.Indicator />
            </Tabs.Tab>
          </Tabs.List>
        </Tabs.ListContainer>
        <Tabs.Panel id="teachers">
          <TeacherList
            scopeKey={JSON.stringify([scope, "teachers"])}
            data={teacherPage}
            query={teacherQuery}
            onQueryChange={setTeacherQuery}
            status={{
              loading: data.teachers.isPending,
              error: data.teachers.isError,
              onRetry: () => void data.teachers.refetch(),
            }}
            canCreate
            canImport={canImport}
            canExport={exportCaps.canExport}
            onCreate={() => setCreateMode("new")}
            onAppend={() => setCreateMode("existing")}
            onImport={() => setImporting(true)}
            onExport={() => exporter.setOpen(true)}
            onAssign={setAssigningTeacher}
            onEdit={setEditingTeacher}
            onDelete={setDeletingTeacher}
            onRestore={(row) => {
              void mutations.restore(
                row.id,
                { version: row.version },
                {
                  idempotencyKey: crypto.randomUUID(),
                  signal: new AbortController().signal,
                },
              );
            }}
          />
        </Tabs.Panel>
        <Tabs.Panel id="assignments">
          <AssignmentList
            scopeKey={JSON.stringify([scope, "assignments"])}
            data={assignmentPage}
            query={assignmentQuery}
            onQueryChange={setAssignmentQuery}
            onCopyLastYear={() => setCopyingAssignments(true)}
            status={{
              loading: data.assignments.isPending,
              error: data.assignments.isError,
              onRetry: () => void data.assignments.refetch(),
            }}
          />
        </Tabs.Panel>
      </Tabs>
      <ExportDialog
        open={exporter.open}
        label="教师"
        canViewSensitive={exportCaps.canViewSensitive}
        includeSensitive={exporter.includeSensitive}
        busy={exporter.busy}
        onIncludeSensitiveChange={exporter.setIncludeSensitive}
        onOpenChange={exporter.setOpen}
        onConfirm={() => void exporter.requestExport()}
      />
      {createMode && (
        <TeacherForm
          mode={createMode}
          scopeKey={JSON.stringify([scope, createMode])}
          mutations={mutations}
          onClose={() => setCreateMode(null)}
        />
      )}
      {editingTeacher && (
        <TeacherEditDialog
          teacher={editingTeacher}
          scopeKey={JSON.stringify([scope, "edit"])}
          mutations={mutations}
          onClose={() => setEditingTeacher(null)}
        />
      )}
      {deletingTeacher && (
        <TeacherDeleteDialog
          teacher={deletingTeacher}
          mutations={mutations}
          onClose={() => setDeletingTeacher(null)}
        />
      )}
      {assigningTeacher && (
        <AssignmentBatchDialog
          teacher={assigningTeacher}
          scope={scope}
          mutations={mutations}
          onClose={() => setAssigningTeacher(null)}
        />
      )}
      {copyingAssignments && (
        <AssignmentCopyDialog
          mutations={mutations}
          onClose={() => setCopyingAssignments(false)}
        />
      )}
    </section>
  );
}
