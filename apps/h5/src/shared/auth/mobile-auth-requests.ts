import {
  type IdentityList,
  identityListSchema,
  loginResponseSchema,
  type SchoolSearchResponse,
  schoolSearchResponseSchema,
  selectIdentityRequestSchema,
  selectIdentityResponseSchema,
} from "@smart-sport/contracts";
import { apiClient } from "../api/client";
import { useSession } from "../stores/session";

/** 移动端只认教师、学生、家长三类身份（spec 17 §3.2）。 */
const MOBILE_IDENTITY_TYPES = new Set(["teacher", "student", "parent"]);

function applyLogin(result: {
  accessToken: string;
  mustChangePassword: boolean;
  identityCount: number;
  selectedIdentity: import("@smart-sport/contracts").IdentitySummary | null;
}) {
  useSession.getState().startSession(result.accessToken);
  useSession
    .getState()
    .setLoginContext(result.mustChangePassword, result.identityCount);
  if (result.selectedIdentity)
    useSession
      .getState()
      .selectIdentity(result.accessToken, result.selectedIdentity);
}

export function filterMobileIdentities(list: IdentityList): IdentityList {
  const groups = list.groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => MOBILE_IDENTITY_TYPES.has(item.type)),
    }))
    .filter((group) => group.items.length > 0);
  const total = groups.reduce((sum, g) => sum + g.items.length, 0);
  return { groups, total, availableCount: total };
}

/** 手机号或用户名登录（教师、家长）。 */
export async function loginByAccount(account: string, password: string) {
  const result = await apiClient.request(
    "/api/v1/auth/login",
    loginResponseSchema,
    {
      method: "POST",
      auth: true,
      body: { account, password, client: "mobile" },
    },
  );
  applyLogin(result);
  return result;
}

/** 学生登录：学校 + 学号 + 密码（走 T-205 学生登录接口）。 */
export async function loginByStudent(
  schoolId: string,
  studentNo: string,
  password: string,
) {
  const result = await apiClient.request(
    "/api/v1/mobile/student-login",
    loginResponseSchema,
    {
      method: "POST",
      auth: true,
      body: { schoolId, studentNo, password },
    },
  );
  applyLogin(result);
  return result;
}

/** 公开学校搜索：只返回已启用且服务可用的学校。 */
export function searchSchools(keyword: string) {
  return apiClient.request(
    `/api/v1/mobile/schools/search?keyword=${encodeURIComponent(keyword)}`,
    schoolSearchResponseSchema,
    { auth: true },
  );
}

export async function loadMobileIdentities(): Promise<IdentityList> {
  const list = await apiClient.request(
    "/api/v1/auth/identities",
    identityListSchema,
  );
  return filterMobileIdentities(list);
}

export async function selectMobileIdentity(identityId: string) {
  const result = await apiClient.request(
    "/api/v1/auth/select-identity",
    selectIdentityResponseSchema,
    {
      method: "POST",
      body: selectIdentityRequestSchema.parse({ identityId }),
    },
  );
  useSession.getState().selectIdentity(result.accessToken, result.identity);
  return result;
}

export type { SchoolSearchResponse };
