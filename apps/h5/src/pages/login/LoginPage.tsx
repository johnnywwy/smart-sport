import { Card } from "@heroui/react";
import { LoginForm } from "./components/login-form/LoginForm";
import "./LoginPage.css";

/** 移动端登录页（T-212）：手机号或用户名页签 + 学生页签，见 spec 17 §3.1。 */
export function LoginPage() {
  return (
    <main className="h5-login-page">
      <Card className="h5-login-card">
        <Card.Header>
          <Card.Title>智慧体育云</Card.Title>
          <Card.Description>
            教师、家长用手机号登录，学生用学校和学号登录。
          </Card.Description>
        </Card.Header>
        <Card.Content>
          <LoginForm />
        </Card.Content>
      </Card>
    </main>
  );
}
