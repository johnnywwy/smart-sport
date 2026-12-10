import { Button, Card, Input, Label } from "@heroui/react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useSession } from "../../shared/stores/session";
import "./LoginPage.css";

// 骨架阶段占位登录页：正式学生/家长登录在 T-205、T-206 接入；此处仅验证会话链路可达。
export function LoginPage() {
  const navigate = useNavigate();
  const startSession = useSession((s) => s.startSession);
  const [account, setAccount] = useState("");
  const [password, setPassword] = useState("");
  return (
    <main className="h5-login-page">
      <Card className="h5-login-card">
        <Card.Header>
          <Card.Title>智慧体育云移动端</Card.Title>
          <Card.Description>登录后进入移动端。</Card.Description>
        </Card.Header>
        <Card.Content className="h5-login-form">
          <div className="h5-login-field">
            <Label htmlFor="h5-login-account">账号</Label>
            <Input
              id="h5-login-account"
              value={account}
              onChange={(event) => setAccount(event.target.value)}
              autoComplete="username"
            />
          </div>
          <div className="h5-login-field">
            <Label htmlFor="h5-login-password">密码</Label>
            <Input
              id="h5-login-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
            />
          </div>
          <Button
            variant="primary"
            className="h5-login-submit"
            onPress={() => {
              startSession(account.trim() ? "骨架占位令牌" : "");
              void navigate("/", { replace: true });
            }}
          >
            登录
          </Button>
        </Card.Content>
      </Card>
    </main>
  );
}
