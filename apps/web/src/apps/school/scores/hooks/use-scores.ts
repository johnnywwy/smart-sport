import { useQuery } from "@tanstack/react-query";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import {
  type ScoreScope,
  scoreItemsOptions,
  scoreRecordsOptions,
  scoreStandardsOptions,
  scoreStudentOptions,
} from "./score-requests";

export function useScores(scope: ScoreScope, query: TableQuery) {
  return {
    list: useQuery(scoreRecordsOptions(scope, query)),
    items: useQuery(scoreItemsOptions(scope)),
    standards: useQuery(scoreStandardsOptions(scope)),
  };
}

export function useScoreStudentOptions(scope: ScoreScope, keyword: string) {
  return useQuery(scoreStudentOptions(scope, keyword));
}
