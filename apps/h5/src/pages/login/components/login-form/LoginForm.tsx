import { Button, Input, Label, ListBox, Select, Spinner } from "@heroui/react";
import type { SchoolSearchItem } from "@smart-sport/contracts";
import { useState } from "react";
import { useNavigate } from "react-router";
import {
  loginByAccount,
  loginByStudent,
  searchSchools,
} from "../../../../shared/auth/mobile-auth-requests";
import { useSession } from "../../../../shared/stores/session";
import "./LoginForm.css";

type TabKey = "account" | "student";

function useLoginSubmit() {
  const navigate = useNavigate();
  const currentIdentity = useSession((s) => s.currentIdentity);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      const identity = useSession.getState().currentIdentity;
      if (identity) void navigate("/", { replace: true });
      else void navigate("/identity-select", { replace: true });
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "登录失败，请稍后再试。",
      );
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, currentIdentity };
}

/** 登录页（T-212）：教师/家长手机号或用户名页签 + 学生页签（学校搜索 + 学号）。 */
export function LoginForm() {
  const [tab, setTab] = useState<TabKey>("account");
  const [account, setAccount] = useState("");
  const [password, setPassword] = useState("");
  const [keyword, setKeyword] = useState("");
  const [schools, setSchools] = useState<SchoolSearchItem[]>([]);
  const [school, setSchool] = useState("");
  const [studentNo, setStudentNo] = useState("");
  const [studentPassword, setStudentPassword] = useState("");
  const [searching, setSearching] = useState(false);
  const { busy, error, run } = useLoginSubmit();

  const doSearch = async () => {
    if (!keyword.trim()) return;
    setSearching(true);
    try {
      const result = await searchSchools(keyword.trim());
      setSchools(result.items);
      if (result.items.length === 1 && result.items[0])
        setSchool(result.items[0].schoolId);
    } catch {
      setSchools([]);
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="h5-login-wrap">
      <div className="h5-login-seg" role="tablist" aria-label="登录方式">
        <Button
          variant="ghost"
          className={
            tab === "account"
              ? "h5-login-seg-btn h5-login-seg-btn--active"
              : "h5-login-seg-btn"
          }
          onPress={() => setTab("account")}
        >
          教师 / 家长
        </Button>
        <Button
          variant="ghost"
          className={
            tab === "student"
              ? "h5-login-seg-btn h5-login-seg-btn--active"
              : "h5-login-seg-btn"
          }
          onPress={() => setTab("student")}
        >
          学生登录
        </Button>
      </div>

      {tab === "account" ? (
        <div className="h5-login-form">
          <div className="h5-login-field">
            <Label htmlFor="h5-login-account">手机号或用户名</Label>
            <Input
              id="h5-login-account"
              value={account}
              onChange={(e) => setAccount(e.target.value)}
              autoComplete="username"
              placeholder="请输入手机号或用户名"
            />
          </div>
          <div className="h5-login-field">
            <Label htmlFor="h5-login-password">登录密码</Label>
            <Input
              id="h5-login-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              placeholder="请输入密码"
            />
          </div>
          {error ? (
            <p className="h5-login-error" role="alert">
              {error}
            </p>
          ) : null}
          <Button
            variant="primary"
            className="h5-login-submit"
            isDisabled={busy || !account.trim() || !password}
            onPress={() =>
              void run(() => loginByAccount(account.trim(), password))
            }
          >
            {busy ? <Spinner size="sm" /> : null} 立即登录
          </Button>
          <p className="h5-login-hint">
            教师和家长请用手机号或用户名登录；忘记密码请联系学校管理员重置。
          </p>
        </div>
      ) : (
        <div className="h5-login-form">
          <div className="h5-login-field">
            <Label htmlFor="h5-student-school-keyword">所属学校</Label>
            <div className="h5-login-school-row">
              <Input
                id="h5-student-school-keyword"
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
                value={school || null}
                onChange={(value) =>
                  setSchool(value == null ? "" : String(value))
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
            ) : (
              <p className="h5-login-hint">
                先输入学校名称搜索，选中学校后再填学号登录。
              </p>
            )}
          </div>
          <div className="h5-login-field">
            <Label htmlFor="h5-student-no">学号</Label>
            <Input
              id="h5-student-no"
              value={studentNo}
              onChange={(e) => setStudentNo(e.target.value)}
              placeholder="请输入学号"
            />
          </div>
          <div className="h5-login-field">
            <Label htmlFor="h5-student-password">登录密码</Label>
            <Input
              id="h5-student-password"
              type="password"
              value={studentPassword}
              onChange={(e) => setStudentPassword(e.target.value)}
              autoComplete="current-password"
              placeholder="请输入密码"
            />
          </div>
          {error ? (
            <p className="h5-login-error" role="alert">
              {error}
            </p>
          ) : null}
          <Button
            variant="primary"
            className="h5-login-submit"
            isDisabled={
              busy || !school || !studentNo.trim() || !studentPassword
            }
            onPress={() =>
              void run(() =>
                loginByStudent(school, studentNo.trim(), studentPassword),
              )
            }
          >
            {busy ? <Spinner size="sm" /> : null} 立即登录
          </Button>
          <p className="h5-login-hint">
            忘记密码请找班主任或体育老师重置，班主任会在后台统一处理。
          </p>
        </div>
      )}
    </div>
  );
}
