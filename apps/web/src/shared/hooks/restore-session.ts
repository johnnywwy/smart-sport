import { createSessionRestorer } from "@smart-sport/api-client";
import { apiClient } from "../api/client";
import { useSession } from "../stores/session";

export const restoreSession = createSessionRestorer({
  apiClient,
  getSession: () => useSession.getState(),
});
