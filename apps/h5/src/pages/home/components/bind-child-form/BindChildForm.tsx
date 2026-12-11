import { Button, Input, Label, ListBox, Select, Spinner } from "@heroui/react";
import type {
  GuardianRelation,
  SchoolSearchItem,
} from "@smart-sport/contracts";
import { useState } from "react";
import { searchSchools } from "../../../../shared/auth/mobile-auth-requests";
import { useBindChild } from "../../../../shared/hooks/mobile/use-guardian-children";
import "./BindChildForm.css";

const RELATIONS: { value: GuardianRelation; label: string }[] = [
  { value: "father", label: "父亲" },
  { value: "mother", label: "母亲" },
  { value: "other", label: "其他" },
];

/**
 * 绑定孩子表单（T-213）：学校搜索选校 + 学号 + 孩子姓名 + 绑定码 + 关系。
 * 校验失败（姓名不符、绑定码错误等）由服务端统一提示，前端只就地展示。
 */
export function BindChildForm({ onBound }: { onBound: () => void }) {
  const [keyword, setKeyword] = useState("");
  const [schools, setSchools] = useState<SchoolSearchItem[]>([]);
  const [schoolId, setSchoolId] = useState("");
  const [studentNo, setStudentNo] = useState("");
  const [studentName, setStudentName] = useState("");
  const [code, setCode] = useState("");
  const [relation, setRelation] = useState<GuardianRelation>("father");
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const bind = useBindChild();

  const doSearch = async () => {
    if (!keyword.trim()) return;
    setSearching(true);
    try {
      const result = await searchSchools(keyword.trim());
      setSchools(result.items);
      if (result.items.length === 1 && result.items[0])
        setSchoolId(result.items[0].schoolId);
    } catch {
      setSchools([]);
    } finally {
      setSearching(false);
    }
  };

  const submit = async () => {
    setError("");
    if (!/^\d{6}$/.test(code.trim())) {
      setError("绑定码应为 6 位数字，请向孩子重新索取。");
      return;
    }
    try {
      await bind.mutateAsync({
        schoolId,
        studentNo: studentNo.trim(),
        studentName: studentName.trim(),
        code: code.trim(),
        relation,
      });
      setStudentNo("");
      setStudentName("");
      setCode("");
      onBound();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "绑定失败，请核对信息后重试。",
      );
    }
  };

  const canSubmit =
    schoolId.length > 0 &&
    studentNo.trim().length > 0 &&
    studentName.trim().length > 0 &&
    code.trim().length > 0 &&
    !bind.isPending;

  return (
    <div className="bind-child-form">
      <div className="bind-child-field">
        <Label htmlFor="bind-school-keyword">学校</Label>
        <div className="bind-child-school-row">
          <Input
            id="bind-school-keyword"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="输入学校名称搜索"
          />
          <Button
            variant="secondary"
            isDisabled={searching || !keyword.trim()}
            onPress={() => void doSearch()}
          >
            {searching ? <Spinner size="sm" /> : "搜索"}
          </Button>
        </div>
        {schools.length > 0 ? (
          <Select
            aria-label="选择学校"
            value={schoolId || null}
            onChange={(value) =>
              setSchoolId(value == null ? "" : String(value))
            }
            placeholder="请选择学校"
          >
            <Select.Trigger>
              <Select.Value />
              <Select.Indicator />
            </Select.Trigger>
            <Select.Popover>
              <ListBox>
                {schools.map((item) => (
                  <ListBox.Item
                    key={item.schoolId}
                    id={item.schoolId}
                    textValue={
                      item.regionName
                        ? `${item.name}（${item.regionName}）`
                        : item.name
                    }
                  >
                    {item.name}
                    {item.regionName ? `（${item.regionName}）` : ""}
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                ))}
              </ListBox>
            </Select.Popover>
          </Select>
        ) : null}
      </div>
      <div className="bind-child-field">
        <Label htmlFor="bind-student-no">孩子学号</Label>
        <Input
          id="bind-student-no"
          value={studentNo}
          onChange={(e) => setStudentNo(e.target.value)}
          placeholder="请输入孩子学号"
        />
      </div>
      <div className="bind-child-field">
        <Label htmlFor="bind-student-name">孩子姓名</Label>
        <Input
          id="bind-student-name"
          value={studentName}
          onChange={(e) => setStudentName(e.target.value)}
          placeholder="请与学籍姓名一致"
        />
      </div>
      <div className="bind-child-field">
        <Label htmlFor="bind-code">绑定码</Label>
        <Input
          id="bind-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          inputMode="numeric"
          placeholder="6 位数字，向孩子索取"
        />
      </div>
      <div className="bind-child-field">
        <Label>与孩子的关系</Label>
        <div
          className="bind-child-relations"
          role="radiogroup"
          aria-label="与孩子的关系"
        >
          {RELATIONS.map((item) => (
            <Button
              key={item.value}
              variant={relation === item.value ? "primary" : "outline"}
              aria-pressed={relation === item.value}
              className="bind-child-relation"
              onPress={() => setRelation(item.value)}
            >
              {item.label}
            </Button>
          ))}
        </div>
      </div>
      {error ? (
        <p className="bind-child-error" role="alert">
          {error}
        </p>
      ) : null}
      <Button
        variant="primary"
        className="bind-child-submit"
        isDisabled={!canSubmit}
        onPress={() => void submit()}
      >
        {bind.isPending ? <Spinner size="sm" /> : null} 确认绑定
      </Button>
      <p className="bind-child-hint">
        绑定码由孩子在移动端“我的 → 家长绑定码”里查看，7 天有效；连续填错 5
        次将锁定半小时。
      </p>
    </div>
  );
}
