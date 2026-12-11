export const accessorKindLabels = {
  company: "公司人员",
  agent: "代理商人员",
} as const;

export const accessIdentityLabels = {
  company: "公司人员",
  bureau: "教育局人员",
  agent: "代理商人员",
} as const;

export function formatAccessTime(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(new Date(value))
    .replaceAll("/", "-");
}
