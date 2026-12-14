import { Button, Input, Label, Spinner } from "@heroui/react";
import { useMemo, useState } from "react";
import { useSportItems } from "../../../../shared/hooks/mobile/use-student-sports";
import {
  useCreateSportTask,
  useSportClassOptions,
} from "../../../../shared/hooks/mobile/use-teacher-sports";
import { useApiEvents } from "../../../../shared/stores/api-events";
import "./RopeHomeworkPublish.css";

const TEMPLATES: { title: string; target: number; sessions: number }[] = [
  { title: "1分钟跳绳 × 3 组", target: 140, sessions: 3 },
  { title: "2分钟耐力跳 × 2 组", target: 260, sessions: 2 },
  { title: "30秒竞速冲刺 × 4 组", target: 85, sessions: 4 },
  { title: "自由耐力跳绳打卡", target: 500, sessions: 1 },
];

/** 今晚/明晚 21:00（Asia/Shanghai）→ ISO 时间戳；已过 21:00 时今晚顺延至明晚 21:00 避免服务端拒收。 */
function deadlineIso(which: "tonight" | "tomorrow"): string {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = fmt.formatToParts(new Date());
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "01";
  const base = new Date(
    Date.UTC(
      Number(get("year")),
      Number(get("month")) - 1,
      Number(get("day")) + 1,
      13,
      0,
      0,
    ),
  );
  if (which === "tomorrow") base.setUTCDate(base.getUTCDate() + 1);
  if (base.getTime() <= Date.now()) base.setUTCDate(base.getUTCDate() + 1);
  return base.toISOString();
}

/**
 * 发布跳绳作业（1:1 还原设计稿方案 B publishHomework，接真实运动任务接口）：
 * 1. 跳绳作业模板（四卡，选中回填目标次数）2. 下发班级（多选，真实任教班）
 * 3. 目标次数 4. 截止时间（今晚/明晚 21:00）→ 创建运动任务（rope-skipping 项目，
 * 项目编码取字典中「跳绳」项，字典缺失时回落内置编码 rope-skipping 交服务端校验）。
 */
export function RopeHomeworkPublish({ onCreated }: { onCreated: () => void }) {
  const itemsQuery = useSportItems();
  const {
    calendarQuery,
    query: optionsQuery,
    academicYearId,
    semesterId,
  } = useSportClassOptions();
  const create = useCreateSportTask();
  const [templateTitle, setTemplateTitle] = useState(TEMPLATES[0]?.title ?? "");
  const [targetText, setTargetText] = useState(
    String(TEMPLATES[0]?.target ?? 140),
  );
  const [deadlineChoice, setDeadlineChoice] = useState<"tonight" | "tomorrow">(
    "tonight",
  );
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");

  const classOptions = optionsQuery.data ?? [];
  const ropeItem =
    (itemsQuery.data ?? []).find(
      (item) => item.code.includes("rope") || item.name.includes("跳绳"),
    ) ?? null;
  const targetValue = Number(targetText);
  const targetValid =
    Number.isInteger(targetValue) && targetValue > 0 && targetValue <= 1000000;

  const toggle = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const pickTemplate = (title: string, target: number) => {
    setTemplateTitle(title);
    setTargetText(String(target));
  };

  const submit = () => {
    setError("");
    if (!academicYearId || !semesterId) {
      setError("学校尚未设置当前学年学期，暂时无法发布。");
      return;
    }
    if (!targetValid) {
      setError("目标次数必须填写正整数。");
      return;
    }
    if (selected.size === 0) {
      setError("请至少选择一个班级");
      return;
    }
    const targets = classOptions
      .filter((option) => selected.has(`${option.classKind}:${option.classId}`))
      .map((option) => ({
        classKind: option.classKind,
        classId: option.classId,
      }));
    create.mutate(
      {
        academicYearId,
        semesterId,
        sportItemCode: ropeItem?.code ?? "rope-skipping",
        requirementType: "count",
        requirementValue: targetValue,
        label: templateTitle,
        deadline: deadlineIso(deadlineChoice),
        targets,
      },
      {
        onSuccess: () => {
          useApiEvents
            .getState()
            .notifySuccess(`已发布给 ${targets.length} 个班`, "发布成功");
          onCreated();
        },
        onError: (caught) =>
          setError(
            caught instanceof Error ? caught.message : "发布失败，请重试。",
          ),
      },
    );
  };

  const loading =
    calendarQuery.isLoading || itemsQuery.isLoading || optionsQuery.isLoading;
  const loadFailed = calendarQuery.isError || optionsQuery.isError;

  return (
    <section className="rope-homework-publish" aria-label="发布跳绳作业">
      <div className="rope-homework-card">
        <h3>1. 跳绳作业模板</h3>
        <div className="rope-homework-templates">
          {TEMPLATES.map((template) => {
            const active = templateTitle === template.title;
            return (
              <Button
                key={template.title}
                variant="ghost"
                aria-pressed={active}
                className={
                  active
                    ? "rope-homework-template rope-homework-template--active"
                    : "rope-homework-template"
                }
                onPress={() => pickTemplate(template.title, template.target)}
              >
                <span className="rope-homework-template-text">
                  <strong>{template.title}</strong>
                  <span>目标 ≥ {template.target} 次</span>
                </span>
              </Button>
            );
          })}
        </div>

        <h3>2. 下发班级（多选）</h3>
        {loading ? (
          <p className="rope-homework-state" role="status">
            <Spinner size="sm" /> 正在加载任教班级…
          </p>
        ) : loadFailed ? (
          <p className="rope-homework-state" role="alert">
            任教班级加载失败，请下拉刷新重试。
          </p>
        ) : classOptions.length === 0 ? (
          <p className="rope-homework-state">
            本学期还没有任教班级记录，无法下发作业。
          </p>
        ) : (
          <div className="rope-homework-classes">
            {classOptions.map((option) => {
              const key = `${option.classKind}:${option.classId}`;
              const active = selected.has(key);
              return (
                <Button
                  key={key}
                  variant="ghost"
                  aria-pressed={active}
                  className={
                    active
                      ? "rope-homework-class rope-homework-class--active"
                      : "rope-homework-class"
                  }
                  onPress={() => toggle(key)}
                >
                  {active ? "✓ " : ""}
                  {option.className}（{option.studentCount}人）
                </Button>
              );
            })}
          </div>
        )}

        <div className="rope-homework-row">
          <div className="rope-homework-field">
            <Label htmlFor="rope-homework-target">3. 目标次数（次）</Label>
            <Input
              id="rope-homework-target"
              inputMode="numeric"
              value={targetText}
              onChange={(e) => setTargetText(e.target.value)}
            />
          </div>
          <div className="rope-homework-field">
            <Label>4. 截止时间</Label>
            <div className="rope-homework-deadlines">
              {(
                [
                  ["tonight", "今晚"],
                  ["tomorrow", "明晚"],
                ] as const
              ).map(([value, label]) => (
                <Button
                  key={value}
                  variant="ghost"
                  aria-pressed={deadlineChoice === value}
                  className={
                    deadlineChoice === value
                      ? "rope-homework-deadline rope-homework-deadline--active"
                      : "rope-homework-deadline"
                  }
                  onPress={() => setDeadlineChoice(value)}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>
        </div>

        {error ? (
          <p className="rope-homework-error" role="alert">
            {error}
          </p>
        ) : null}
        <Button
          variant="primary"
          className="rope-homework-submit"
          isDisabled={create.isPending || loading || loadFailed}
          onPress={submit}
        >
          {create.isPending ? <Spinner size="sm" /> : null}
          立即发布跳绳作业（{selected.size} 个班）
        </Button>
      </div>
    </section>
  );
}
