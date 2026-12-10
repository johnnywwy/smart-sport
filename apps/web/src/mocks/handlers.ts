import { isMockedPath } from "./config";
import { createAcademicMocks } from "./handlers/academic/academic";
import { createAuthMocks } from "./handlers/auth";
import { createNavigationMocks } from "./handlers/navigation/navigation";

export function createMockHandlers(
  prefixes: readonly string[],
  origin: string,
) {
  return [
    ...createAuthMocks(origin),
    ...createNavigationMocks(origin),
    ...createAcademicMocks(origin),
  ]
    .filter(({ path }) => isMockedPath(path, prefixes))
    .map(({ handler }) => handler);
}
