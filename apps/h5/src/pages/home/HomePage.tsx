import { Button, Card } from "@heroui/react";
import { useSession } from "../../shared/stores/session";
import "./HomePage.css";

// 骨架阶段首页：只展示当前身份与退出，正式首页在 T-212/T-213/T-214 补齐。
export function HomePage() {
  const identity = useSession((s) => s.currentIdentity);
  const clearSession = useSession((s) => s.clearSession);
  return (
    <main className="h5-home-page">
      <Card>
        <Card.Header>
          <Card.Title>移动端首页</Card.Title>
          <Card.Description>
            {identity
              ? `当前身份：${identity.typeName} · ${identity.orgName}`
              : "尚未选择身份，正式身份选择页将在登录链路任务中接入。"}
          </Card.Description>
        </Card.Header>
        <Card.Content className="h5-home-actions">
          <Button variant="outline" onPress={() => clearSession()}>
            退出登录
          </Button>
        </Card.Content>
      </Card>
    </main>
  );
}
