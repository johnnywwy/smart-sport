import { defineApp } from "./define-app.js";

/**
 * T-230 智能跳绳应用声明（spec 20 第 2 节）。
 * 存量学校默认不开通：订阅开通前菜单不返回、接口返回 13001。
 * 预置角色在 preset-roles.ts 中按档位声明：学校管理员全管理，
 * 体育教师/班主任设备仅查看+领绳、课堂与 PK 管理，学生个人绳与
 * 本人模拟上报，家长只读。
 */
export const ropeApp = defineApp({
  code: "rope",
  name: "智能跳绳",
  description: "跳绳设备台账、课堂群控与跨班跨校 PK",
  icon: "activity",
  identityTypes: ["school", "teacher", "student", "parent", "company"],
  sort: 60,
  features: {
    device: {
      name: "设备与充电箱",
      actions: ["view", "create", "update", "delete", "bind"],
    },
    session: {
      name: "课堂群控与考勤",
      actions: ["view", "create", "update", "control", "submit", "sync_score"],
    },
    competition: {
      name: "跳绳 PK",
      actions: ["view", "create", "update", "control", "publish"],
    },
  },
  menus: [
    {
      key: "rope-device",
      name: "设备台账",
      path: "/devices",
      icon: "cable",
      feature: "device",
      sort: 10,
    },
    {
      key: "rope-session",
      name: "课堂群控",
      path: "/sessions",
      icon: "timer",
      feature: "session",
      sort: 20,
    },
    {
      key: "rope-competition",
      name: "跳绳 PK",
      path: "/competitions",
      icon: "trophy",
      feature: "competition",
      sort: 30,
    },
    {
      key: "m-rope",
      name: "跳绳",
      path: "/h5/rope",
      icon: "activity",
      feature: "session",
      client: "mobile",
      sort: 40,
    },
  ],
});
