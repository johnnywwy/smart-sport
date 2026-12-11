import { Button, Card } from "@heroui/react";
import { useNavigate } from "react-router";
import "./NotFoundPage.css";

export function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <main className="h5-not-found-page">
      <Card>
        <Card.Header>
          <Card.Title>页面不存在</Card.Title>
          <Card.Description>您访问的页面不存在或已被移除。</Card.Description>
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
