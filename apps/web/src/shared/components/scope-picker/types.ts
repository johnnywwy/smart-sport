import type { ScopeOption, ScopeType } from "@smart-sport/contracts";

export type ScopeLoadState = {
  loading: boolean;
  error: boolean;
  retry: () => void;
};
export type ScopeRegionBranch = ScopeLoadState & {
  parent: string | null;
  items: readonly ScopeOption[];
  loaded: boolean;
};
export type ScopeCandidates = {
  scopeKey: string;
  allowedTypes: readonly ScopeType[];
  type: ScopeType;
  onTypeChange: (type: ScopeType) => void;
  regions: {
    branches: readonly ScopeRegionBranch[];
    expanded: ReadonlySet<string>;
    onExpandedChange: (values: Set<string>) => void;
  };
  grades: ScopeListCandidates;
  colleges: ScopeListCandidates;
  schools: ScopeListCandidates;
};
export type ScopeListCandidates = ScopeLoadState & {
  items: readonly ScopeOption[];
  total: number;
  page: number;
  pageSize: number;
  keyword: string;
  onKeywordChange: (keyword: string) => void;
  onPageChange: (page: number) => void;
};
