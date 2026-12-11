import { useQuery } from "@tanstack/react-query";
import type { CollegeTarget } from "../college-state";
import {
  type CollegeScope,
  collegeCapabilitiesOptions,
  collegeOptions,
  majorOptions,
} from "./college-requests";
import { useCollegeMutations } from "./use-college-mutations";
export function useCollegeEditor(
  scope: CollegeScope,
  target: CollegeTarget,
  collegeId?: string,
) {
  const creating = target.mode === "create";
  const college = useQuery(
    collegeOptions(
      scope,
      target.id ?? "",
      !creating && target.kind === "college",
    ),
  );
  const major = useQuery(
    majorOptions(scope, target.id ?? "", !creating && target.kind === "major"),
  );
  const capabilities = useQuery({
    ...collegeCapabilitiesOptions(
      scope,
      target.kind === "major" ? collegeId : undefined,
    ),
    enabled: creating,
  });
  const detail = target.kind === "college" ? college : major;
  return {
    college: college.isError ? undefined : college.data,
    major: major.isError ? undefined : major.data,
    loading: creating ? capabilities.isPending : detail.isPending,
    error: creating
      ? capabilities.isError && !capabilities.data
      : detail.isError,
    disabled:
      creating &&
      (capabilities.isFetching ||
        capabilities.isError ||
        !(target.kind === "college"
          ? capabilities.data?.canCreateCollege
          : capabilities.data?.canCreateMajor)),
    notice:
      creating &&
      capabilities.data &&
      (capabilities.isError ||
        !(target.kind === "college"
          ? capabilities.data.canCreateCollege
          : capabilities.data.canCreateMajor))
        ? "新增权限校验失败或已发生变化，填写内容已保留，请重新校验。"
        : undefined,
    retry: () => void (creating ? capabilities : detail).refetch(),
    reloadCollege: async () => {
      const r = await college.refetch({ throwOnError: true });
      if (!r.data) throw new Error("学院不可用");
      return r.data;
    },
    reloadMajor: async () => {
      const r = await major.refetch({ throwOnError: true });
      if (!r.data) throw new Error("专业不可用");
      return r.data;
    },
    mutations: useCollegeMutations(scope),
  };
}
