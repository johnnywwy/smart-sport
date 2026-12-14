import { Button, Input, Spinner } from "@heroui/react";
import { useState } from "react";
import { Cell, CellGroup } from "../../../../shared/components/cell/Cell";
import { useClaimPersonalRope } from "../../../../shared/hooks/mobile/use-personal-rope";
import {
  useClassStudents,
  useTeacherClasses,
} from "../../../../shared/hooks/mobile/use-teacher-classes";
import "./ClassStudents.css";

/**
 * 班级学生名单（T-214）：搜索只过滤服务端结果；每行支持老师现场协助学生绑定自购跳绳。
 */
export function ClassStudents({
  kind,
  classId,
  className,
  onBack,
}: {
  kind: "admin" | "teaching";
  classId: string;
  className: string;
  onBack: () => void;
}) {
  const [keyword, setKeyword] = useState("");
  const [bindTarget, setBindTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [ropeCode, setRopeCode] = useState("");
  const [bindMsg, setBindMsg] = useState<string | null>(null);
  const { calendar } = useTeacherClasses();
  const query = useClassStudents(kind, classId, calendar, keyword);
  const claimMutation = useClaimPersonalRope();
  const items = query.data?.items ?? [];

  const submitAssistBind = async () => {
    if (!bindTarget) return;
    const code = ropeCode.trim();
    if (code.length < 2) {
      setBindMsg("请输入或扫描学生的跳绳编号");
      return;
    }
    setBindMsg(null);
    try {
      await claimMutation.mutateAsync({ code, studentId: bindTarget.id });
      setBindMsg(`已成功将跳绳 ${code} 绑定到 ${bindTarget.name}`);
      setRopeCode("");
      setBindTarget(null);
    } catch (e) {
      setBindMsg(e instanceof Error ? e.message : "绑定失败，请重试");
    }
  };

  return (
    <section aria-label={`${className}学生名单`}>
      <div className="class-students-head">
        <Button variant="ghost" size="sm" onPress={onBack}>
          ‹ 返回班级
        </Button>
        <h2>{className}</h2>
      </div>
      <Input
        aria-label="搜索学生姓名或学号"
        value={keyword}
        onChange={(e) => setKeyword(e.target.value)}
        placeholder="搜索姓名或学号"
      />
      {bindTarget && (
        <div className="class-students-bind-box">
          <div className="class-students-bind-head">
            <strong>协助 {bindTarget.name} 绑定自购跳绳</strong>
            <Button
              size="sm"
              variant="ghost"
              onPress={() => setBindTarget(null)}
            >
              取消
            </Button>
          </div>
          <div className="class-students-bind-row">
            <Input
              aria-label="跳绳编号"
              placeholder="扫描或输入绳柄编号（新绳自动入库）"
              value={ropeCode}
              onChange={(e) => setRopeCode(e.target.value)}
            />
            <Button
              size="sm"
              variant="primary"
              isDisabled={claimMutation.isPending}
              onPress={() => void submitAssistBind()}
            >
              确认绑定
            </Button>
          </div>
        </div>
      )}
      {bindMsg && (
        <p role="status" className="class-students-bind-msg">
          {bindMsg}
        </p>
      )}
      {query.isLoading ? (
        <p className="class-students-state" role="status">
          <Spinner size="sm" /> 正在加载名单…
        </p>
      ) : query.isError ? (
        <div className="class-students-state" role="alert">
          <span>名单加载失败。</span>
          <Button
            variant="secondary"
            size="sm"
            onPress={() => void query.refetch()}
          >
            重试
          </Button>
        </div>
      ) : items.length === 0 ? (
        <p className="class-students-state">这个班还没有学生。</p>
      ) : (
        <>
          <p className="class-students-count">共 {items.length} 人</p>
          <CellGroup>
            {items.map((item) => (
              <div key={item.id} className="class-students-item">
                <Cell
                  title={item.name}
                  value={item.studentNo}
                  description={
                    item.className === className ? undefined : item.className
                  }
                />
                <div className="class-students-item-actions">
                  <Button
                    size="sm"
                    variant="secondary"
                    onPress={() => {
                      setBindTarget({ id: item.id, name: item.name });
                      setRopeCode("");
                      setBindMsg(null);
                    }}
                  >
                    协助绑绳
                  </Button>
                </div>
              </div>
            ))}
          </CellGroup>
        </>
      )}
    </section>
  );
}
