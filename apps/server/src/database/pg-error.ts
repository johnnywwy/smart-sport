/** 判断 Drizzle / pg 异常是否为 PostgreSQL 唯一约束冲突（23505），可选限定约束名。 */
export function isPgUniqueViolation(
  error: unknown,
  constraints?: string | readonly string[],
): boolean {
  const candidates: unknown[] = [error];
  if (typeof error === "object" && error !== null && "cause" in error) {
    candidates.push(error.cause);
  }
  const allowed =
    constraints === undefined
      ? null
      : typeof constraints === "string"
        ? [constraints]
        : constraints;
  return candidates.some((item) => {
    if (typeof item !== "object" || item === null) return false;
    if (!("code" in item) || item.code !== "23505") return false;
    if (!allowed) return true;
    return (
      "constraint" in item &&
      typeof item.constraint === "string" &&
      allowed.includes(item.constraint)
    );
  });
}
