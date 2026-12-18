import { Avatar, Button, Dropdown, Label } from "@heroui/react";
import { Sidebar } from "@heroui-pro/react/sidebar";
import type { IdentitySummary } from "@smart-sport/contracts";
import { useNavigate } from "react-router";
import { useSignOut } from "../../../../pages/login/hooks/use-sign-out";
import { IdentitySwitcher } from "../identity-switcher/IdentitySwitcher";
import { MessageCenter } from "../message-center/MessageCenter";
import { GlobalSchoolSwitcher } from "../school-switcher/GlobalSchoolSwitcher";
import { TaskCenter } from "../task-center/TaskCenter";
import "./ModuleHeader.css";
export function ModuleHeader({
  moduleCode,
  moduleName,
  pageName,
  identity,
}: {
  moduleCode: string;
  moduleName: string;
  pageName: string;
  identity: IdentitySummary;
}) {
  const navigate = useNavigate();
  const { pending, signOut } = useSignOut();
  return (
    <header className="module-header">
      <div className="module-breadcrumb">
        <Sidebar.Trigger
          className="module-sidebar-toggle"
          aria-label="展开或收起侧栏"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="3" y="4" width="18" height="16" rx="3" />
            <path d="M9 4v16" />
          </svg>
        </Sidebar.Trigger>
        <span>{moduleName}</span>
        <span aria-hidden="true">/</span>
        <strong>{pageName}</strong>
      </div>
      <div className="module-header-actions">
        <TaskCenter identityId={identity.id} />
        <MessageCenter identityId={identity.id} />
        <GlobalSchoolSwitcher
          key={`${identity.id}:${moduleCode}`}
          identity={identity}
          moduleCode={moduleCode}
        />
        <IdentitySwitcher identity={identity} />
        <Dropdown>
          <Button
            isIconOnly
            variant="tertiary"
            aria-label="用户菜单"
            className="module-user-button"
          >
            <Avatar size="sm">
              <Avatar.Fallback>管</Avatar.Fallback>
            </Avatar>
          </Button>
          <Dropdown.Popover>
            <Dropdown.Menu aria-label="用户操作">
              <Dropdown.Item
                id="password"
                onAction={() => navigate(`/m/${moduleCode}/profile`)}
                textValue="个人中心"
              >
                <Label>个人中心</Label>
              </Dropdown.Item>
              <Dropdown.Item
                id="logout"
                isDisabled={pending}
                onAction={() => void signOut()}
                textValue="退出登录"
              >
                <Label>退出登录</Label>
              </Dropdown.Item>
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>
      </div>
    </header>
  );
}
