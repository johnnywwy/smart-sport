import { useQuery } from "@tanstack/react-query";
import { loadMobileIdentities } from "../../auth/mobile-auth-requests";
import { useSession } from "../../stores/session";

/** 当前账号的移动端身份列表（只含教师、学生、家长三类）。 */
export function useMobileIdentities() {
  const generation = useSession((s) => s.generation);
  return useQuery({
    queryKey: ["mobile", generation, "identities"],
    queryFn: loadMobileIdentities,
    enabled: Boolean(useSession.getState().accessToken),
  });
}
