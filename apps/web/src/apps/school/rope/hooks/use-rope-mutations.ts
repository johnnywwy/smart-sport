import type {
  CreateRopeBox,
  CreateRopeDevice,
  CreateRopeSession,
  DockRopeDevice,
  PersonalBindRopeDevice,
  RopeControl,
  SyncRopeScores,
  UnbindRopeDevice,
  UpdateRopeBox,
  UpdateRopeDevice,
  UpdateRopeSession,
} from "@smart-sport/contracts";
import { useQueryClient } from "@tanstack/react-query";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import { useApiEvents } from "../../../../shared/stores/api-events";
import type { DeleteRopeDevice } from "../rope-state";
import {
  controlRopeSession,
  createRopeBox,
  createRopeDevice,
  createRopeSession,
  deleteRopeDevice,
  dockRopeDevice,
  personalBindRopeDevice,
  publishRopeSession,
  type RopeScope,
  refreshRope,
  syncRopeScores,
  unbindRopeDevice,
  updateRopeBox,
  updateRopeDevice,
  updateRopeSession,
} from "./rope-requests";

export function useRopeMutations(scope: RopeScope) {
  const client = useQueryClient();
  async function mutate<T>(
    action: () => Promise<T>,
    message: string,
    context?: FormSubmissionContext,
  ): Promise<T> {
    try {
      const result = await action();
      if (!context?.signal.aborted)
        useApiEvents.getState().notifySuccess(message);
      return result;
    } finally {
      await refreshRope(client, scope);
    }
  }
  return {
    createBox: (input: CreateRopeBox, c: FormSubmissionContext) =>
      mutate(() => createRopeBox(scope, input, c), "充电箱已登记。", c),
    updateBox: (id: string, input: UpdateRopeBox, c: FormSubmissionContext) =>
      mutate(() => updateRopeBox(scope, id, input, c), "充电箱已更新。", c),
    createDevice: (input: CreateRopeDevice, c: FormSubmissionContext) =>
      mutate(() => createRopeDevice(scope, input, c), "跳绳设备已登记。", c),
    updateDevice: (
      id: string,
      input: UpdateRopeDevice,
      c: FormSubmissionContext,
    ) =>
      mutate(
        () => updateRopeDevice(scope, id, input, c),
        "跳绳设备已更新。",
        c,
      ),
    removeDevice: (
      id: string,
      input: DeleteRopeDevice,
      c: FormSubmissionContext,
    ) =>
      mutate(
        () => deleteRopeDevice(scope, id, input, c),
        "跳绳设备已删除。",
        c,
      ),
    personalBind: (
      id: string,
      input: PersonalBindRopeDevice,
      c: FormSubmissionContext,
    ) =>
      mutate(
        () => personalBindRopeDevice(scope, id, input, c),
        "个人绳已绑定。",
        c,
      ),
    unbind: (id: string, input: UnbindRopeDevice, c: FormSubmissionContext) =>
      mutate(
        () => unbindRopeDevice(scope, id, input, c),
        "个人绳已解绑回公共池。",
        c,
      ),
    dock: (id: string, input: DockRopeDevice, c: FormSubmissionContext) =>
      mutate(
        () => dockRopeDevice(scope, id, input, c),
        "已回箱，活跃租约自动解绑。",
        c,
      ),
    createSession: (input: CreateRopeSession, c: FormSubmissionContext) =>
      mutate(() => createRopeSession(scope, input, c), "跳绳场次已新建。", c),
    updateSession: (
      id: string,
      input: UpdateRopeSession,
      c: FormSubmissionContext,
    ) =>
      mutate(
        () => updateRopeSession(scope, id, input, c),
        "跳绳场次已更新。",
        c,
      ),
    control: (id: string, input: RopeControl, c: FormSubmissionContext) =>
      mutate(() => controlRopeSession(scope, id, input, c), "指令已下发。", c),
    syncScores: (id: string, input: SyncRopeScores, c: FormSubmissionContext) =>
      mutate(
        () => syncRopeScores(scope, id, input, c),
        "成绩已转存为体测草稿。",
        c,
      ),
    publish: (
      id: string,
      version: number | undefined,
      c: FormSubmissionContext,
    ) =>
      mutate(
        () => publishRopeSession(scope, id, version, c),
        "场次已锁定发布。",
        c,
      ),
  };
}
