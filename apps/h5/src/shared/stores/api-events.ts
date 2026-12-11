import { create } from "zustand";

export type ApiNotice = {
  id: number;
  kind: "error" | "success";
  title: string;
  message: string;
};

// 移动端统一的右上角提示：两秒后自动消失，与后台同一口径。
type ApiEventsState = {
  notice: ApiNotice | null;
  navigateTo: string | null;
  notifyError: (message: string, title?: string) => void;
  notifySuccess: (message: string, title?: string) => void;
  navigate: (target: string) => void;
  consumeNavigate: () => void;
  dismiss: () => void;
};

let timer: ReturnType<typeof setTimeout> | undefined;

export const useApiEvents = create<ApiEventsState>((set, get) => ({
  notice: null,
  navigateTo: null,
  notifyError: (message, title) => {
    if (timer) clearTimeout(timer);
    set({
      notice: {
        id: Date.now(),
        kind: "error",
        title: title ?? "操作失败",
        message,
      },
    });
    timer = setTimeout(() => {
      if (get().notice) set({ notice: null });
    }, 2000);
  },
  notifySuccess: (message, title) => {
    if (timer) clearTimeout(timer);
    set({
      notice: {
        id: Date.now(),
        kind: "success",
        title: title ?? "操作成功",
        message,
      },
    });
    timer = setTimeout(() => {
      if (get().notice) set({ notice: null });
    }, 2000);
  },
  navigate: (target) => set({ navigateTo: target }),
  consumeNavigate: () => set({ navigateTo: null }),
  dismiss: () => set({ notice: null }),
}));
