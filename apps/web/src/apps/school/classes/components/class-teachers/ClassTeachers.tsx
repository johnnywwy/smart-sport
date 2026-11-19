import { Chip } from "@heroui/react";
import type { AdministrativeClass } from "@smart-sport/contracts";
import { classNames } from "../../class-state";
export function ClassTeachers({
  row,
  kind,
}: {
  row: AdministrativeClass;
  kind: "head" | "pe";
}) {
  const names = classNames(row, kind);
  return names ? (
    <span>{names}</span>
  ) : (
    <Chip size="sm" color="danger" variant="soft">
      未安排
    </Chip>
  );
}
