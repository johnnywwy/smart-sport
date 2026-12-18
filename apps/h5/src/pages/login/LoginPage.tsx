import { LoginForm } from "./components/login-form/LoginForm";
import "./LoginPage.css";

/** 移动端登录页（1:1 还原设计稿方案 B 登录页）：顶部「登录」导航 + 翡翠绿圆角品牌卡 + 白色表单卡。 */
export function LoginPage() {
  return (
    <main className="h5-login-page">
      <header className="h5-login-nav">
        <h1>登录</h1>
      </header>

      <section className="h5-login-hero" aria-label="品牌介绍">
        <div className="h5-login-brand">
          <span className="h5-login-logo" aria-hidden="true">
            绳
          </span>
          <div>
            <h2>智慧体育云 · 智能跳绳</h2>
            <p>课堂群控 · 连麦 PK · 家校跳绳打卡</p>
          </div>
        </div>
        <div className="h5-login-badges" aria-hidden="true">
          <span>教师移动控场</span>
          <span>学生跳绳打卡</span>
          <span>家长成长伴学</span>
        </div>
      </section>

      <section className="h5-login-sheet" aria-label="登录表单">
        <LoginForm />
      </section>
    </main>
  );
}
