import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useSession } from "./session";
export type WorkspaceTab = { path: string; name: string };
export const workspaceTabsStorageKey = "smart-sport-workspace-tabs";

function isWorkspaceTab(value: unknown): value is WorkspaceTab {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.path === "string" &&
    typeof candidate.name === "string" &&
    candidate.path.length > 0 &&
    candidate.name.length > 0
  );
}

function validTabsRecord(value: unknown): Record<string, WorkspaceTab[]> {
  if (!value || typeof value !== "object") return {};
  const result: Record<string, WorkspaceTab[]> = {};
  for (const [scope, tabs] of Object.entries(
    value as Record<string, unknown>,
  )) {
    if (!Array.isArray(tabs)) continue;
    const valid = tabs.filter(isWorkspaceTab);
    if (valid.length) result[scope] = valid;
  }
  return result;
}

export function pathAfterClosingTab(
  tabs: WorkspaceTab[],
  closed: string,
  current: string,
  home: string,
): string {
  if (closed !== current) return current;
  return tabs.filter((tab) => tab.path !== closed).at(-1)?.path ?? home;
}
type WorkspaceTabsState = {
  tabs: Record<string, WorkspaceTab[]>;
  recent: Record<string, WorkspaceTab[]>;
  open: (scope: string, tab: WorkspaceTab) => void;
  close: (scope: string, path: string) => void;
  closeOthers: (scope: string, path: string) => void;
  clear: () => void;
};
export const useWorkspaceTabs = create<WorkspaceTabsState>()(
  persist(
    (set) => ({
      tabs: {},
      recent: {},
      open: (scope, tab) =>
        set((state) => ({
          tabs: {
            ...state.tabs,
            [scope]: state.tabs[scope]?.some((item) => item.path === tab.path)
              ? state.tabs[scope]
              : [...(state.tabs[scope] ?? []), tab],
          },
          recent: {
            ...state.recent,
            [scope]: [
              tab,
              ...(state.recent[scope] ?? []).filter(
                (item) => item.path !== tab.path,
              ),
            ].slice(0, 5),
          },
        })),
      close: (scope, path) =>
        set((state) => ({
          tabs: {
            ...state.tabs,
            [scope]: (state.tabs[scope] ?? []).filter(
              (item) => item.path !== path,
            ),
          },
        })),
      closeOthers: (scope, path) =>
        set((state) => ({
          tabs: {
            ...state.tabs,
            [scope]: (state.tabs[scope] ?? []).filter(
              (item) => item.path === path,
            ),
          },
        })),
      clear: () => set({ tabs: {}, recent: {} }),
    }),
    {
      name: workspaceTabsStorageKey,
      version: 1,
      partialize: (state) => ({ tabs: state.tabs, recent: state.recent }),
      merge: (persisted, current) => {
        const saved = persisted as
          | { tabs?: unknown; recent?: unknown }
          | undefined;
        return {
          ...current,
          tabs: validTabsRecord(saved?.tabs),
          recent: validTabsRecord(saved?.recent),
        };
      },
    },
  ),
);
useSession.subscribe((state, previous) => {
  if (state.generation !== previous.generation && !state.restoredFromRefresh)
    useWorkspaceTabs.getState().clear();
});
