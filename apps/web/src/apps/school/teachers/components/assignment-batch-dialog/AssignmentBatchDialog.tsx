import { Button, Checkbox, Label, Modal, Spinner } from "@heroui/react";
import type {
  AdministrativeClass,
  AssignmentInputItem,
  Teacher,
} from "@smart-sport/contracts";
import { useEffect, useState } from "react";
import {
  assignmentEditorOptions,
  type TeacherScope,
} from "../../hooks/teacher-requests";
import type { useTeacherMutations } from "../../hooks/use-teacher-mutations";
import "./AssignmentBatchDialog.css";

type SelectionState = Record<
  string,
  {
    selected: boolean;
    isHead: boolean;
    classKind: "admin" | "teaching";
    subject: string;
  }
>;

const itemKey = (kind: "admin" | "teaching", id: string) => `${kind}:${id}`;

export function AssignmentBatchDialog({
  teacher,
  scope,
  mutations,
  onClose,
}: {
  teacher: Teacher;
  scope: TeacherScope;
  mutations: ReturnType<typeof useTeacherMutations>;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [classes, setClasses] = useState<AdministrativeClass[]>([]);
  const [teachings, setTeachings] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const [selection, setSelection] = useState<SelectionState>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    if (reloadCount < 0) return;
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    assignmentEditorOptions(scope, teacher.id, controller.signal)
      .then(({ assignments, classes: classRows, teachingClasses }) => {
        const next: SelectionState = {};
        const teachingItems = new Map<string, { id: string; name: string }>();
        for (const cls of classRows) {
          next[itemKey("admin", cls.id)] = {
            selected: false,
            isHead: false,
            classKind: "admin",
            subject: "pe",
          };
        }
        for (const tc of teachingClasses) {
          teachingItems.set(tc.id, { id: tc.id, name: tc.name });
          next[itemKey("teaching", tc.id)] = {
            selected: false,
            isHead: false,
            classKind: "teaching",
            subject: "pe",
          };
        }
        for (const row of assignments) {
          if (row.classKind === "teaching" && !teachingItems.has(row.classId)) {
            teachingItems.set(row.classId, {
              id: row.classId,
              name: row.className,
            });
          }
          next[itemKey(row.classKind, row.classId)] = {
            selected: true,
            isHead: row.classKind === "admin" ? row.isHead : false,
            classKind: row.classKind,
            subject: row.subject,
          };
        }
        setClasses(classRows);
        setTeachings(Array.from(teachingItems.values()));
        setSelection(next);
      })
      .catch((caught) => {
        if (controller.signal.aborted) return;
        setLoadError(
          caught instanceof Error ? caught.message : "加载任课选项失败。",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [scope, teacher.id, reloadCount]);

  const toggleClass = (
    kind: "admin" | "teaching",
    classId: string,
    checked: boolean,
  ) => {
    const key = itemKey(kind, classId);
    setSelection((prev) => ({
      ...prev,
      [key]: {
        selected: checked,
        isHead: checked ? (prev[key]?.isHead ?? false) : false,
        classKind: kind,
        subject: prev[key]?.subject ?? "pe",
      },
    }));
  };

  const toggleHead = (classId: string, checked: boolean) => {
    const key = itemKey("admin", classId);
    setSelection((prev) => ({
      ...prev,
      [key]: {
        selected: true,
        isHead: checked,
        classKind: "admin",
        subject: prev[key]?.subject ?? "pe",
      },
    }));
  };

  const submit = async () => {
    setSaving(true);
    setSaveError(null);
    const controller = new AbortController();
    const items: AssignmentInputItem[] = [];
    for (const [key, value] of Object.entries(selection)) {
      if (!value.selected) continue;
      const [, classId] = key.split(":");
      if (!classId) continue;
      items.push({
        classKind: value.classKind,
        classId,
        subject: value.subject,
        isHead: value.classKind === "admin" ? value.isHead : false,
      });
    }
    try {
      await mutations.batchSetAssignments(
        { teacherId: teacher.id, items },
        { idempotencyKey: crypto.randomUUID(), signal: controller.signal },
      );
      onClose();
    } catch (caught) {
      setSaveError(
        caught instanceof Error ? caught.message : "保存任课失败，请稍后重试。",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <Modal.Backdrop
        isDismissable={!saving}
        isKeyboardDismissDisabled={saving}
      >
        <Modal.Container size="md" placement="center">
          <Modal.Dialog className="assignment-batch-dialog">
            <Modal.Header>
              <Modal.Heading>设置任课 · {teacher.name}</Modal.Heading>
            </Modal.Header>
            <Modal.Body className="assignment-batch-body">
              <p className="assignment-batch-hint">
                勾选当前学年学期该教师任教的班级；仅保留本人管理范围内的班级变更。
              </p>
              {loading ? (
                <div className="assignment-batch-state" role="status">
                  <Spinner size="sm" /> 正在加载班级与当前任课…
                </div>
              ) : loadError ? (
                <div className="assignment-batch-state" role="alert">
                  <span>{loadError}</span>
                  <Button
                    size="sm"
                    variant="secondary"
                    onPress={() => setReloadCount((c) => c + 1)}
                  >
                    重试
                  </Button>
                </div>
              ) : classes.length === 0 && teachings.length === 0 ? (
                <p className="assignment-batch-hint">当前无可分配的班级。</p>
              ) : (
                <div className="assignment-batch-list">
                  {classes.map((cls) => {
                    const state = selection[itemKey("admin", cls.id)];
                    const selected = state?.selected ?? false;
                    return (
                      <div key={cls.id} className="assignment-batch-row">
                        <Checkbox
                          isSelected={selected}
                          isDisabled={saving}
                          onChange={(checked) =>
                            toggleClass("admin", cls.id, checked)
                          }
                        >
                          <Checkbox.Content>
                            <Checkbox.Control>
                              <Checkbox.Indicator />
                            </Checkbox.Control>
                            <Label>{cls.displayName}</Label>
                          </Checkbox.Content>
                        </Checkbox>
                        <Checkbox
                          isSelected={state?.isHead ?? false}
                          isDisabled={saving || !selected}
                          onChange={(checked) => toggleHead(cls.id, checked)}
                        >
                          <Checkbox.Content>
                            <Checkbox.Control>
                              <Checkbox.Indicator />
                            </Checkbox.Control>
                            <Label>班主任</Label>
                          </Checkbox.Content>
                        </Checkbox>
                      </div>
                    );
                  })}
                  {teachings.map((row) => {
                    const state = selection[itemKey("teaching", row.id)];
                    return (
                      <div key={row.id} className="assignment-batch-row">
                        <Checkbox
                          isSelected={state?.selected ?? false}
                          isDisabled={saving}
                          onChange={(checked) =>
                            toggleClass("teaching", row.id, checked)
                          }
                        >
                          <Checkbox.Content>
                            <Checkbox.Control>
                              <Checkbox.Indicator />
                            </Checkbox.Control>
                            <Label>{row.name}（教学班）</Label>
                          </Checkbox.Content>
                        </Checkbox>
                      </div>
                    );
                  })}
                </div>
              )}
              {saveError && (
                <p className="assignment-batch-error" role="alert">
                  {saveError}
                </p>
              )}
            </Modal.Body>
            <Modal.Footer className="assignment-batch-actions">
              <Button variant="secondary" isDisabled={saving} onPress={onClose}>
                取消
              </Button>
              <Button
                variant="primary"
                isDisabled={loading || Boolean(loadError)}
                isPending={saving}
                onPress={submit}
              >
                保存任课
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
