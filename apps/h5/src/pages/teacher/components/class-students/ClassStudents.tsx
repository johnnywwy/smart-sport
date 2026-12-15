import { Button, Drawer, Input, Spinner } from "@heroui/react";
import { useState } from "react";
import {
  useClaimPersonalRope,
  usePersonalRopes,
  useUnbindPersonalRope,
} from "../../../../shared/hooks/mobile/use-personal-rope";
import {
  useClassStudents,
  useTeacherClasses,
} from "../../../../shared/hooks/mobile/use-teacher-classes";
import { useApiEvents } from "../../../../shared/stores/api-events";
import "./ClassStudents.css";

/**
 * 班级学生名单（1:1 还原设计稿方案 B classStudents + studentDetail 协助绑绳）：
 * 顶部白卡汇总人数与「+ 新建本班跳绳」入口；搜索框实时过滤；
 * 点任意学生打开毛玻璃底部抽屉查看个人跳绳并协助绑定/解绑。
 */
export function ClassStudents({
  kind,
  classId,
  className,
  onCreateSession,
}: {
  kind: "admin" | "teaching";
  classId: string;
  className: string;
  onBack?: () => void;
  onCreateSession?: () => void;
}) {
  const [keyword, setKeyword] = useState("");
  const [activeStudent, setActiveStudent] = useState<{
    id: string;
    name: string;
    studentNo: string;
  } | null>(null);
  const [ropeCode, setRopeCode] = useState("");
  const [bindErr, setBindErr] = useState<string | null>(null);
  const { calendar } = useTeacherClasses();
  const query = useClassStudents(kind, classId, calendar, keyword);
  const personalRopes = usePersonalRopes();
  const claimMutation = useClaimPersonalRope();
  const unbindMutation = useUnbindPersonalRope();

  const items = query.data?.items ?? [];
  const ropeByStudent = new Map(
    (personalRopes.data?.items ?? [])
      .filter((r) => r.ownerStudentId)
      .map((r) => [r.ownerStudentId as string, r] as const),
  );
  const activeRope = activeStudent
    ? ropeByStudent.get(activeStudent.id)
    : undefined;

  const handleUnbind = async () => {
    if (!activeStudent || !activeRope) return;
    setBindErr(null);
    try {
      await unbindMutation.mutateAsync({
        deviceId: activeRope.id,
        version: activeRope.version,
      });
      useApiEvents
        .getState()
        .notifySuccess(
          `已协助解绑 ${activeStudent.name} 的自购跳绳`,
          "操作成功",
        );
    } catch (e) {
      setBindErr(e instanceof Error ? e.message : "解绑失败，请重试");
    }
  };

  const submitAssistBind = async () => {
    if (!activeStudent) return;
    const code = ropeCode.trim();
    if (code.length < 2) {
      setBindErr("请输入或扫描学生的绳柄编号");
      return;
    }
    setBindErr(null);
    try {
      await claimMutation.mutateAsync({ code, studentId: activeStudent.id });
      setRopeCode("");
      useApiEvents
        .getState()
        .notifySuccess(
          `已协助 ${activeStudent.name} 绑定跳绳 ${code}`,
          "绑定成功",
        );
    } catch (e) {
      setBindErr(e instanceof Error ? e.message : "绑定失败，请重试");
    }
  };

  return (
    <section className="class-students" aria-label={`${className}学生名单`}>
      <div className="class-students-summary">
        <strong>
          {className} · {items.length} 名学生
        </strong>
        {onCreateSession ? (
          <Button
            variant="ghost"
            className="class-students-create-btn"
            onPress={onCreateSession}
          >
            + 新建本班跳绳
          </Button>
        ) : null}
      </div>

      <Input
        aria-label="搜索学生姓名或学号"
        className="class-students-search"
        value={keyword}
        onChange={(e) => setKeyword(e.target.value)}
        placeholder="搜索姓名或学号"
      />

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
        <p className="class-students-empty">这个班还没有学生。</p>
      ) : (
        <div className="class-students-list">
          {items.map((item) => {
            const boundRope = ropeByStudent.get(item.id);
            return (
              <Button
                key={item.id}
                variant="ghost"
                className="class-students-row"
                onPress={() => {
                  setActiveStudent({
                    id: item.id,
                    name: item.name,
                    studentNo: item.studentNo,
                  });
                  setRopeCode("");
                  setBindErr(null);
                }}
              >
                <span className="class-students-row-main">
                  <strong>
                    {item.name} <small>{item.studentNo}</small>
                  </strong>
                  <span>
                    {boundRope
                      ? `自购绳：${boundRope.deviceSn}`
                      : "未绑自购绳（点击协助绑定）"}
                  </span>
                </span>
                <span className="class-students-row-right">
                  <span
                    className={
                      boundRope
                        ? "class-students-tag class-students-tag--bound"
                        : "class-students-tag"
                    }
                  >
                    {boundRope ? "已绑绳" : "协助绑绳"}
                  </span>
                  <span aria-hidden="true">›</span>
                </span>
              </Button>
            );
          })}
        </div>
      )}

      <Drawer
        isOpen={activeStudent != null}
        onOpenChange={(open) => {
          if (!open) setActiveStudent(null);
        }}
      >
        <Drawer.Backdrop variant="blur">
          <Drawer.Content placement="bottom">
            <Drawer.Dialog className="class-students-sheet">
              <Drawer.Handle />
              {activeStudent ? (
                <>
                  <Drawer.Header className="class-students-sheet-head">
                    <div className="class-students-sheet-head-row">
                      <div>
                        <Drawer.Heading className="class-students-sheet-title">
                          {activeStudent.name} · {className}
                        </Drawer.Heading>
                        <p className="class-students-sheet-sub">
                          学号 {activeStudent.studentNo} ·
                          仅展示跳绳绑定，不展示敏感证件
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        className="class-students-sheet-close"
                        onPress={() => setActiveStudent(null)}
                      >
                        关闭
                      </Button>
                    </div>
                  </Drawer.Header>
                  <Drawer.Body className="class-students-sheet-body">
                    {activeRope ? (
                      <div className="class-students-bound-box">
                        <div>
                          <strong>{activeRope.deviceSn}</strong>
                          <span>
                            已绑定个人专属绳
                            {activeRope.battery != null
                              ? ` · 电量 ${activeRope.battery}%`
                              : ""}
                          </span>
                        </div>
                        <Button
                          variant="ghost"
                          className="class-students-unbind-btn"
                          isDisabled={unbindMutation.isPending}
                          onPress={() => void handleUnbind()}
                        >
                          解绑
                        </Button>
                      </div>
                    ) : (
                      <div className="class-students-bind-row">
                        <Input
                          aria-label="输入绳柄编号协助绑定"
                          placeholder="输入绳柄编号协助绑定"
                          className="class-students-bind-input"
                          value={ropeCode}
                          onChange={(e) => setRopeCode(e.target.value)}
                        />
                        <Button
                          variant="ghost"
                          className="class-students-bind-btn"
                          isDisabled={claimMutation.isPending}
                          onPress={() => void submitAssistBind()}
                        >
                          协助绑定
                        </Button>
                      </div>
                    )}
                    {bindErr ? (
                      <p className="class-students-err" role="alert">
                        {bindErr}
                      </p>
                    ) : null}
                  </Drawer.Body>
                </>
              ) : null}
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>
    </section>
  );
}
