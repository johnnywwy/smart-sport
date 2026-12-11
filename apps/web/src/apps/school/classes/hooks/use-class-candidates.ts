import { useQuery } from "@tanstack/react-query";
import {
  type ClassScope,
  classWorkspaceCandidatesOptions,
} from "./class-requests";
export function useClassCandidates(scope: ClassScope) {
  return useQuery(classWorkspaceCandidatesOptions(scope, "create"));
}
