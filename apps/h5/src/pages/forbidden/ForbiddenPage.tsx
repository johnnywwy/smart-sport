import { Button, Card } from "@heroui/react";
import { useNavigate } from "react-router";
import "./ForbiddenPage.css";

export function ForbiddenPage() {
  const navigate = useNavigate();
  return (
    <main className="h5-forbidden-page">
      <Card>
        <Card.Header>
          <Card.Title>无权访问</Card.Title>
          <Card.Description>当前身份没有查看此页面的权限。</Card.Description>
        </Card.Header>
        <Card.Content>
          <Button
            variant="outline"
            onPress={() => void navigate("/", { replace: true })}
          >
            返回首页
          </Button>
        </Card.Content>
      </Card>
    </main>
  );
}
