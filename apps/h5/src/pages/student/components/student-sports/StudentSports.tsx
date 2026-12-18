import { RopeSessions } from "../rope-simulator/RopeSessions";
import "./StudentSports.css";

/**
 * 学生「跳绳」Tab（1:1 还原设计稿方案 B Tab 1）：
 * 顶部自购跳绳状态卡（点按弹抽屉绑定）+ 纯翠绿手机模拟跳绳/作业打卡 Hero + 班级跳绳场次。
 */
export function StudentSports() {
  return (
    <div className="student-sports">
      <RopeSessions />
    </div>
  );
}
