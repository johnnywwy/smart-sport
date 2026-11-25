import {
  Button,
  Checkbox,
  Input,
  Label,
  Modal,
  Spinner,
  TextField,
} from "@heroui/react";
import type {
  TeachingClass,
  TeachingClassStudent,
} from "@smart-sport/contracts";
import { useEffect, useState } from "react";
import {
  loadTeachingClassRoster,
  loadTeachingClassStudentCandidates,
  type TeachingClassScope,
} from "../../hooks/teaching-class-requests";
import type { useTeachingClassMutations } from "../../hooks/use-teaching-class-mutations";
import "./TeachingClassStudentsDialog.css";

export function TeachingClassStudentsDialog({
  teachingClass,
  scope,
  mutations,
  onClose,
}: {
  teachingClass: TeachingClass;
  scope: TeachingClassScope;
  mutations: ReturnType<typeof useTeachingClassMutations>;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [version, setVersion] = useState(teachingClass.version);
  const [keyword, setKeyword] = useState("");
  const [searching, setSearching] = useState(false);
  const [candidates, setCandidates] = useState<TeachingClassStudent[]>([]);
  const [selectedMap, setSelectedMap] = useState<
    Record<string, TeachingClassStudent>
  >({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    if (reloadCount < 0) return;
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    setSaveError(null);
    Promise.all([
      loadTeachingClassRoster(scope, teachingClass.id, controller.signal),
      loadTeachingClassStudentCandidates(
        scope,
        { page: 1, pageSize: 100 },
        controller.signal,
      ),
    ])
      .then(([roster, candidatePage]) => {
        setVersion(roster.teachingClass.version);
        const nextSelected: Record<string, TeachingClassStudent> = {};
        for (const student of roster.students) {
          nextSelected[student.id] = student;
        }
        setSelectedMap(nextSelected);
        setCandidates(candidatePage.items);
      })
      .catch((caught) => {
        if (controller.signal.aborted) return;
        setLoadError(
          caught instanceof Error ? caught.message : "加载学生名单失败。",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [scope, teachingClass.id, reloadCount]);

  useEffect(() => {
    if (loading || loadError) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSearching(true);
      loadTeachingClassStudentCandidates(
        scope,
        { page: 1, pageSize: 100, keyword },
        controller.signal,
      )
        .then((page) => {
          setCandidates(page.items);
        })
        .catch(() => {
          // 忽略搜索取消或瞬时错误，保留当前列表
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [keyword, loading, loadError, scope]);

  const toggleStudent = (student: TeachingClassStudent, checked: boolean) => {
    setSelectedMap((prev) => {
      if (checked) return { ...prev, [student.id]: student };
      const next = { ...prev };
      delete next[student.id];
      return next;
    });
  };

  const selectedStudents = Object.values(selectedMap);
  const candidateIds = new Set(candidates.map((item) => item.id));
  const extraSelected = selectedStudents.filter(
    (student) => !candidateIds.has(student.id),
  );
  const visibleRows = [...extraSelected, ...candidates];

  const submit = async () => {
    setSaving(true);
    setSaveError(null);
    const controller = new AbortController();
    try {
      await mutations.setStudents(
        teachingClass.id,
        {
          version,
          studentIds: selectedStudents.map((student) => student.id),
        },
        { idempotencyKey: crypto.randomUUID(), signal: controller.signal },
      );
      onClose();
    } catch (caught) {
      setSaveError(
        caught instanceof Error
          ? caught.message
          : "保存学生名单失败，请稍后重试。",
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
          <Modal.Dialog className="teaching-class-students-dialog">
            <Modal.Header>
              <Modal.Heading>学生名单 · {teachingClass.name}</Modal.Heading>
            </Modal.Header>
            <Modal.Body className="teaching-class-students-body">
              <div className="teaching-class-students-toolbar">
                <TextField
                  aria-label="搜索在读学生"
                  value={keyword}
                  onChange={setKeyword}
                  isDisabled={loading || saving}
                >
                  <Input
                    type="search"
                    placeholder="按姓名或学号搜索在读学生"
                    maxLength={100}
                  />
                </TextField>
                <span className="teaching-class-students-count">
                  已选 {selectedStudents.length} 人
                </span>
              </div>
              {loading ? (
                <div className="teaching-class-students-state" role="status">
                  <Spinner size="sm" /> 正在加载学生名单…
                </div>
              ) : loadError ? (
                <div className="teaching-class-students-state" role="alert">
                  <span>{loadError}</span>
                  <Button
                    size="sm"
                    variant="secondary"
                    onPress={() => setReloadCount((c) => c + 1)}
                  >
                    重试
                  </Button>
                </div>
              ) : visibleRows.length === 0 ? (
                <p className="teaching-class-students-hint">
                  {searching ? "正在搜索…" : "当前没有匹配的在读学生。"}
                </p>
              ) : (
                <div className="teaching-class-students-list">
                  {visibleRows.map((student) => (
                    <div
                      key={student.id}
                      className="teaching-class-students-row"
                    >
                      <Checkbox
                        isSelected={Boolean(selectedMap[student.id])}
                        isDisabled={saving}
                        onChange={(checked) => toggleStudent(student, checked)}
                      >
                        <Checkbox.Content>
                          <Checkbox.Control>
                            <Checkbox.Indicator />
                          </Checkbox.Control>
                          <Label>
                            {student.name}（{student.studentNo}
                            {student.className ? ` · ${student.className}` : ""}
                            ）
                          </Label>
                        </Checkbox.Content>
                      </Checkbox>
                    </div>
                  ))}
                </div>
              )}
              {saveError && (
                <div className="teaching-class-students-error" role="alert">
                  <span>{saveError}</span>
                  <Button
                    size="sm"
                    variant="secondary"
                    isDisabled={saving}
                    onPress={() => setReloadCount((c) => c + 1)}
                  >
                    重新加载最新版本
                  </Button>
                </div>
              )}
            </Modal.Body>
            <Modal.Footer className="teaching-class-students-actions">
              <Button variant="secondary" isDisabled={saving} onPress={onClose}>
                取消
              </Button>
              <Button
                variant="primary"
                isDisabled={loading || Boolean(loadError)}
                isPending={saving}
                onPress={submit}
              >
                保存名单
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
