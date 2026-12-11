import { useQuery } from "@tanstack/react-query";
import { type ClassScope, classOptions } from "./class-requests";
export function useClass(scope: ClassScope, id: string) {
  const query = useQuery(classOptions(scope, id));
  return {
    ...query,
    reload: async () => {
      const result = await query.refetch({ throwOnError: true });
      if (!result.data) throw new Error("班级不存在");
      return result.data;
    },
  };
}
