import { Button, Spinner } from "@heroui/react";
import type { ClassCalendarQuery, Student } from "@smart-sport/contracts";
import { type ReactNode, useState } from "react";
import { ExportDialog } from "../../../../shared/components/export-dialog/ExportDialog";
import { ImportWizard } from "../../../../shared/components/import-wizard/ImportWizard";
import { useExportCapabilities } from "../../../../shared/hooks/export/use-export-capability";
import { useExportDownload } from "../../../../shared/hooks/export/use-export-download";
import { useImportWizard } from "../../../../shared/hooks/import/use-import-wizard";
import { useAcademicSelection } from "../../../../shared/hooks/use-academic-selection";
import { StudentAccountsDialog } from "../components/student-accounts-dialog/StudentAccountsDialog";
import { StudentDetailDialog } from "../components/student-detail/StudentDetailDialog";
import { StudentForm } from "../components/student-form/StudentForm";
import { StudentList } from "../components/student-list/StudentList";
import {
  initialStudentQuery,
  type StudentScope,
  studentExportRequest,
} from "../hooks/student-requests";
import { useStudentMutations } from "../hooks/use-student-mutations";
import { useStudents } from "../hooks/use-students";
import type { StudentTarget } from "../student-state";
import "./StudentsPage.css";

function StudentImportWizard({
  schoolId,
  calendar,
  onExit,
  onChanged,
}: {
  schoolId: string;
  calendar: ClassCalendarQuery;
  onExit: () => void;
  onChanged: () => void;
}) {
  const wizard = useImportWizard({
    feature: "student",
    schoolId,
    calendar,
    onExit,
    onChanged,
  });
  return <ImportWizard {...wizard} />;
}

export function StudentsPage({
  identityId,
  schoolId,
  schoolPicker,
}: {
  identityId: string;
  schoolId: string;
  schoolPicker?: ReactNode;
}) {
  const academic = useAcademicSelection(identityId);
  if (
    academic.status.loading ||
    academic.status.error ||
    !academic.queryPeriod
  ) {
    return (
      <section className="students-page">
        <header className="students-heading">
          <h1>学生管理</h1>
          {schoolPicker}
        </header>
        <div
          className="students-state"
          role={academic.status.error ? "alert" : "status"}
        >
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
  }
  return (
    <StudentWorkspace
      key={JSON.stringify([identityId, schoolId, academic.queryPeriod])}
      scope={{ identityId, schoolId, period: academic.queryPeriod }}
      schoolPicker={schoolPicker}
    />
  );
}

function StudentWorkspace({
  scope,
  schoolPicker,
}: {
  scope: StudentScope;
  schoolPicker?: ReactNode;
}) {
  const [query, setQuery] = useState(initialStudentQuery);
  const [target, setTarget] = useState<StudentTarget | null>(null);
  const [inspectTarget, setInspectTarget] = useState<Student | null>(null);
  const [importing, setImporting] = useState(false);
  const [generatedAccounts, setGeneratedAccounts] = useState<{
    accounts: import("@smart-sport/contracts").GeneratedStudentAccount[];
    pendingCount: number;
  } | null>(null);
  const [resetting, setResetting] = useState(false);
  const data = useStudents(scope, query);
  const mutations = useStudentMutations(scope);
  const exportCaps = useExportCapabilities(
    scope.identityId,
    scope.schoolId,
    "student",
  );
  const exporter = useExportDownload({
    schoolId: scope.schoolId,
    request: (includeSensitive) =>
      studentExportRequest(scope, query, includeSensitive),
  });
  const page = data.list.data ?? {
    items: [],
    total: 0,
    page: query.page,
    pageSize: query.pageSize,
  };
  const documentTypes = data.capabilities.data?.documentTypes ?? [];
  const docLabel = (value: string) =>
    documentTypes.find((item) => item.value === value)?.label ?? value;

  if (importing) {
    return (
      <section className="students-page">
        {schoolPicker && (
          <div className="students-import-picker">{schoolPicker}</div>
        )}
        <StudentImportWizard
          schoolId={scope.schoolId}
          calendar={scope.period}
          onExit={() => setImporting(false)}
          onChanged={() => {
            void data.list.refetch();
            void data.capabilities.refetch();
          }}
        />
      </section>
    );
  }

  return (
    <section className="students-page">
      <StudentList
        scopeKey={JSON.stringify(scope)}
        headingAccessory={schoolPicker}
        data={page}
        query={query}
        onQueryChange={setQuery}
        status={{
          loading: data.list.isPending,
          error: data.list.isError,
          onRetry: () => void data.list.refetch(),
        }}
        canCreate={data.capabilities.data?.canCreate ?? false}
        canImport={data.capabilities.data?.canImport ?? false}
        canExport={exportCaps.canExport}
        canResetPassword={data.capabilities.data?.canResetPassword ?? false}
        classOptions={data.classes.data ?? []}
        teachingClassOptions={data.teachingClasses.data ?? []}
        onOpen={setTarget}
        onRestore={(id, version) => {
          void mutations.restore(
            id,
            { version },
            {
              idempotencyKey: crypto.randomUUID(),
              signal: new AbortController().signal,
            },
          );
        }}
        onImport={() => setImporting(true)}
        onExport={() => exporter.setOpen(true)}
        onGenerateAccounts={() => {
          void (async () => {
            const result = await mutations.generateAccounts(
              {},
              {
                idempotencyKey: crypto.randomUUID(),
                signal: new AbortController().signal,
              },
            );
            setGeneratedAccounts({
              accounts: result.generated,
              pendingCount: result.pendingCount,
            });
          })();
        }}
        onResetPassword={(row) => {
          void (async () => {
            setResetting(true);
            try {
              const result = await mutations.resetPassword(
                row.id,
                { version: row.version },
                {
                  idempotencyKey: crypto.randomUUID(),
                  signal: new AbortController().signal,
                },
              );
              setGeneratedAccounts({
                accounts: [
                  {
                    studentId: result.studentId,
                    studentNo: row.studentNo,
                    name: row.name,
                    username: result.username,
                    initialPassword: result.initialPassword,
                  },
                ],
                pendingCount: 0,
              });
            } finally {
              setResetting(false);
            }
          })();
        }}
        onInspect={setInspectTarget}
      />
      <ExportDialog
        open={exporter.open}
        label="学生"
        canViewSensitive={exportCaps.canViewSensitive}
        includeSensitive={exporter.includeSensitive}
        busy={exporter.busy}
        onIncludeSensitiveChange={exporter.setIncludeSensitive}
        onOpenChange={exporter.setOpen}
        onConfirm={() => void exporter.requestExport()}
      />
      {generatedAccounts && (
        <StudentAccountsDialog
          accounts={generatedAccounts.accounts}
          pendingCount={generatedAccounts.pendingCount}
          onClose={() => setGeneratedAccounts(null)}
        />
      )}
      {resetting && (
        <p className="students-state" role="status">
          <Spinner size="sm" /> 正在重置学生密码…
        </p>
      )}
      {target && (
        <StudentForm
          scope={scope}
          scopeKey={JSON.stringify([
            scope,
            target.mode,
            target.mode === "create" ? "create" : target.row.id,
          ])}
          target={target}
          classOptions={data.classes.data ?? []}
          documentTypes={documentTypes}
          mutations={mutations}
          onClose={() => setTarget(null)}
        />
      )}
      {inspectTarget && (
        <StudentDetailDialog
          student={inspectTarget}
          scope={scope}
          canViewSensitive={data.capabilities.data?.canViewSensitive ?? false}
          documentTypeLabel={docLabel(inspectTarget.idType)}
          onClose={() => setInspectTarget(null)}
        />
      )}
    </section>
  );
}
