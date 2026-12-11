import type { PermissionCode } from "../permissions.js";
import { defineApp } from "./define-app.js";

export const schoolApp = defineApp({
  code: "school",
  name: "学校基础数据",
  description: "维护学校档案、班级、学生和教师数据",
  icon: "graduation-cap",
  identityTypes: ["school", "teacher", "company", "agent", "student", "parent"],
  sort: 50,
  features: {
    profile: { name: "学校档案", actions: ["view", "update"] },
    class: {
      name: "行政班",
      actions: ["view", "create", "update", "delete", "import", "export"],
    },
    "teaching-class": {
      name: "教学班",
      actions: ["view", "create", "update", "delete", "import", "export"],
    },
    college: {
      name: "院系专业",
      actions: ["view", "create", "update", "delete", "import", "export"],
    },
    student: {
      name: "学生",
      actions: [
        "view",
        "create",
        "update",
        "delete",
        "import",
        "export",
        "sensitive",
        "reset-password",
      ],
    },
    teacher: {
      name: "教师与任课",
      actions: [
        "view",
        "create",
        "update",
        "delete",
        "import",
        "export",
        "sensitive",
      ],
    },
    rollover: { name: "学年切换", actions: ["view", "update"] },
    transfer: {
      name: "转学",
      actions: ["view", "create", "update", "approve"],
    },
    "agent-grant": {
      name: "代理商授权",
      actions: ["view", "create", "update", "delete"],
    },
    accessor: { name: "谁能访问本校数据", actions: ["view"] },
    "sport-task": {
      name: "运动任务",
      actions: ["view", "create", "update", "delete", "submit"],
    },
    score: {
      name: "成绩",
      actions: ["view", "create", "update", "publish", "import", "export"],
    },
  },
  menus: [
    {
      key: "profile",
      name: "学校档案",
      path: "/profile",
      icon: "school",
      feature: "profile",
      sort: 10,
    },
    {
      key: "class",
      name: "行政班",
      path: "/classes",
      icon: "users",
      feature: "class",
      sort: 20,
    },
    {
      key: "teaching-class",
      name: "教学班",
      path: "/teaching-classes",
      icon: "presentation",
      feature: "teaching-class",
      sort: 30,
    },
    {
      key: "college",
      name: "院系专业",
      path: "/colleges",
      icon: "building",
      feature: "college",
      sort: 40,
    },
    {
      key: "student",
      name: "学生",
      path: "/students",
      icon: "user",
      feature: "student",
      sort: 50,
    },
    {
      key: "teacher",
      name: "教师与任课",
      path: "/teachers",
      icon: "user-check",
      feature: "teacher",
      sort: 60,
    },
    {
      key: "rollover",
      name: "学年切换",
      path: "/rollover",
      icon: "refresh",
      feature: "rollover",
      sort: 70,
    },
    {
      key: "transfer",
      name: "转学",
      path: "/transfers",
      icon: "arrow-right-left",
      feature: "transfer",
      sort: 80,
    },
    {
      key: "agent-grant",
      name: "代理商授权",
      path: "/agent-grants",
      icon: "handshake",
      feature: "agent-grant",
      sort: 90,
    },
    {
      key: "sports",
      name: "运动任务",
      path: "/sports",
      icon: "activity",
      feature: "sport-task",
      sort: 65,
    },
    {
      key: "scores",
      name: "成绩管理",
      path: "/scores",
      icon: "chart",
      feature: "score",
      sort: 66,
    },
    {
      key: "accessor",
      name: "谁能访问本校数据",
      path: "/accessors",
      icon: "eye",
      feature: "accessor",
      sort: 100,
    },
    // 移动端菜单（T-215）：独立 key 与 path（H5 路由），按 client=mobile 过滤；
    // 功能权限复用后台权限码，按身份与订阅范围在服务端计算可见性。
    {
      key: "m-home",
      name: "首页",
      path: "/h5/",
      icon: "home",
      feature: "profile",
      client: "mobile",
      sort: 10,
    },
    {
      key: "m-sports",
      name: "运动",
      path: "/h5/sports",
      icon: "activity",
      feature: "sport-task",
      client: "mobile",
      sort: 20,
    },
    {
      key: "m-scores",
      name: "成绩",
      path: "/h5/grades",
      icon: "chart",
      feature: "score",
      client: "mobile",
      sort: 30,
    },
    {
      key: "m-teacher-classes",
      name: "班级",
      path: "/h5/classes",
      icon: "users",
      feature: "teacher",
      client: "mobile",
      sort: 20,
    },
    {
      key: "m-messages",
      name: "消息",
      path: "/h5/messages",
      icon: "bell",
      feature: "profile",
      client: "mobile",
      sort: 30,
    },
    {
      key: "m-profile",
      name: "我的",
      path: "/h5/profile",
      icon: "user",
      feature: "profile",
      client: "mobile",
      sort: 40,
    },
  ],
});

const agentDelegableFeatures = [
  "class",
  "teaching-class",
  "student",
  "teacher",
] as const;
const agentDelegableActions = [
  "view",
  "create",
  "update",
  "import",
  "export",
] as const;

export const agentDelegablePermissions = agentDelegableFeatures.flatMap(
  (feature) =>
    agentDelegableActions.map(
      (action): PermissionCode => `school:${feature}:${action}`,
    ),
);
