import { Input, Label, TextField } from "@heroui/react";
import type { ClassGradeOption } from "@smart-sport/contracts";
import { useEffect, useRef } from "react";
import type { FormRenderState } from "../../../../../shared/components/schema-form/types";

export type ClassSelection = { grade: unknown; collegeId: unknown };
/** 依赖变动即清空下级；独立组件避免候选后台刷新卸载整个表单。 */
export function ClassCreateContext({
  state,
  grades,
  onSelection,
}: {
  state: FormRenderState;
  grades: readonly ClassGradeOption[];
  onSelection: (selection: ClassSelection) => void;
}) {
  const { grade, collegeId } = state.values;
  const previous = useRef<ClassSelection | null>(null);
  useEffect(() => {
    if (
      previous.current?.grade === grade &&
      previous.current?.collegeId === collegeId
    )
      return;
    const gradeChanged =
      previous.current !== null && previous.current.grade !== grade;
    const collegeChanged =
      previous.current !== null && previous.current.collegeId !== collegeId;
    previous.current = { grade, collegeId };
    if (gradeChanged) state.setValue("collegeId", "");
    if (gradeChanged || collegeChanged) state.setValue("majorId", "");
    onSelection({ grade, collegeId: gradeChanged ? "" : collegeId });
  }, [grade, collegeId, state.setValue, onSelection]);
  return (
    <TextField
      className="create-class-entry-year"
      value={String(grades.find((g) => g.code === grade)?.entryYear ?? "")}
      isReadOnly
    >
      <Label>入学年份</Label>
      <Input placeholder="选择年级后自动计算" />
    </TextField>
  );
}
