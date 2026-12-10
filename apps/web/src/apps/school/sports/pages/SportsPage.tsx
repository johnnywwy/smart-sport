import { Alert, Button, Card } from "@heroui/react";

/**
 * 运动任务后台页占位（T-220 后续 T-221 接真实接口）。
 * 当前仅展示功能未接入的说明，不伪造任务数据；接口落地后在此替换为
 * 任务列表、布置与进度（HeroUI Pro DataTable 与表单组件）。
 */
export function SportsPage() {
  return (
    <main className="sports-page">
      <header className="sports-page-header">
        <h1>运动任务</h1>
        <p>教师布置、学生打卡与完成进度将在此查看。</p>
      </header>
      <Card>
        <Card.Content>
          <Alert status="accent">
            <Alert.Description>
              运动任务接口正在接入中。当前先保留菜单与权限入口，接入后将展示
              我布置的任务、完成率与学生提交明细，不展示任何示例数据。
            </Alert.Description>
          </Alert>
          <Button isDisabled aria-disabled="true">
            接入中
          </Button>
        </Card.Content>
      </Card>
    </main>
  );
}
