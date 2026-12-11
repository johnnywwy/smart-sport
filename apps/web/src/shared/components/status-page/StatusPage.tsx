import { Button, Card } from "@heroui/react";
import { useNavigate } from "react-router";
import "./StatusPage.css";

export type StatusPageKind = "forbidden" | "not-found" | "unavailable";

const CONTENT: Record<
  StatusPageKind,
  { code: string; title: string; description: string }
> = {
  forbidden: {
    code: "403",
    title: "没有访问权限",
    description:
      "当前身份没有此页面的访问权限。如果认为应当可见，请联系管理员为你分配相应角色。",
  },
  "not-found": {
    code: "404",
    title: "页面不存在",
    description: "你打开的页面不存在或已被移动，请从侧栏选择可用菜单继续操作。",
  },
  unavailable: {
    code: "—",
    title: "此功能暂未开放",
    description: "该功能还在建设中，请先使用其他已开放的功能。",
  },
};

export function StatusPage({
  kind,
  title,
  description,
  homeLabel = "返回模块选择",
}: {
  kind: StatusPageKind;
  title?: string;
  description?: string;
  homeLabel?: string;
}) {
  const navigate = useNavigate();
  const content = CONTENT[kind];
  return (
    <div className="status-page">
      <Card className="status-page-card">
        <Card.Header>
          <span className="status-page-code" aria-hidden="true">
            {content.code}
          </span>
          <Card.Title>{title ?? content.title}</Card.Title>
          <Card.Description>
            {description ?? content.description}
          </Card.Description>
        </Card.Header>
        <Card.Footer>
          <Button onPress={() => navigate("/modules")}>{homeLabel}</Button>
        </Card.Footer>
      </Card>
    </div>
  );
}
