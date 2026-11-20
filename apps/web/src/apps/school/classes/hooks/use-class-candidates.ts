import { useQuery } from "@tanstack/react-query";
import { type ClassScope, classCandidatesOptions } from "./class-requests";
export function useClassCandidates(scope: ClassScope) {
  return useQuery(classCandidatesOptions(scope, "create"));
}
