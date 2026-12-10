import { Cell, CellGroup } from "../../../../shared/components/cell/Cell";
import "./StudentSports.css";

const SPORTS = ["跳绳", "跑步", "仰卧起坐", "坐位体前屈"] as const;

/**
 * 学生运动入口框架（T-214）：项目入口按学校开通应用显示（T-215 菜单联调
 * 后收敛），运动记录列表待运动模块接入后在此分页展示。
 */
export function StudentSports() {
  return (
    <div className="student-sports">
      <CellGroup>
        {SPORTS.map((name) => (
          <Cell key={name} title={name} value="查看" />
        ))}
      </CellGroup>
      <p className="student-sports-empty">
        我的运动记录待运动模块接入后显示，可在这里回看每次练习。
      </p>
    </div>
  );
}
