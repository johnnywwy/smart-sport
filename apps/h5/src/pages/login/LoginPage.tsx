import { LoginForm } from "./components/login-form/LoginForm";
import "./LoginPage.css";

/** 移动端登录页（T-212）：品牌渐变头图 + 悬浮表单卡，支持教师/家长与学生双入口。 */
export function LoginPage() {
  return (
    <main className="h5-login-page">
      <header className="h5-login-hero">
        <div className="h5-login-brand">
          <div className="h5-login-logo" aria-hidden="true">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.1}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z"
              />
            </svg>
          </div>
          <div>
            <h1>智慧体育云</h1>
            <p>校园智能运动 · 课堂群控 · 成长档案</p>
          </div>
        </div>
        <div className="h5-login-badges" aria-hidden="true">
          <span>教师课堂控场</span>
          <span>学生运动打卡</span>
          <span>家长成长陪伴</span>
        </div>
      </header>

      <section className="h5-login-sheet" aria-label="登录表单">
        <LoginForm />
      </section>

      <footer className="h5-login-footer">
        学校管理员 / 教育局 / 代理商请使用电脑端后台登录
      </footer>
    </main>
  );
}
