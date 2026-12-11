import {
  type OnboardingDraft,
  onboardingDraftSchema,
  onboardingExamples,
  successResponseSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { expect } from "vitest";
import { DataSourceRegistry } from "../../src/database/registry.js";
import { createOnboardingExecution } from "../../src/modules/platform/onboarding/index.js";
import { scopeFixture } from "./scope.js";

export async function onboardingFixture(withAuth = false) {
  const f = await scopeFixture(withAuth);
  const database = {
    DATABASE_URL: f.pool.options.connectionString ?? "",
    EXTRA_DATASOURCES: {},
  };
  const sources = new DataSourceRegistry(database);
  const execution = createOnboardingExecution(sources);
  let nextCode = 7000000000;
  async function detail(id: string) {
    const r = await f.request(`/onboarding/${id}`);
    expect(r.status).toBe(200);
    return successResponseSchema(onboardingDraftSchema).parse(await r.json())
      .data;
  }
  async function prepared(code = String(nextCode++)) {
    const r = await f.request("/onboarding", "POST", {});
    expect(r.status).toBe(201);
    const row = successResponseSchema(onboardingDraftSchema).parse(
      await r.json(),
    ).data;
    for (const [step, data] of [
      [
        1,
        { name: `开通测试学校${code}`, schoolCode: code, regionCode: "990101" },
      ],
      [2, onboardingExamples.profile],
      [3, onboardingExamples.service],
    ] as const) {
      expect(
        (
          await f.request(`/onboarding/${row.id}`, "PATCH", {
            step,
            data,
            version: step - 1,
          })
        ).status,
      ).toBe(200);
    }
    return detail(row.id);
  }
  async function preparedContract(code = String(nextCode++)) {
    const r = await f.request("/onboarding", "POST", {});
    expect(r.status).toBe(201);
    const row = successResponseSchema(onboardingDraftSchema).parse(
      await r.json(),
    ).data;
    const contractService = {
      mode: "contract" as const,
      contractNo: `HT-TEST-${code}`,
      serviceStart: "2026-11-19",
      serviceEnd: "2027-11-18",
      apps: ["school", "org"] as const,
      salesIdentityId: null,
    };
    for (const [step, data] of [
      [
        1,
        { name: `合同开通学校${code}`, schoolCode: code, regionCode: "990101" },
      ],
      [2, onboardingExamples.profile],
      [3, contractService],
    ] as const) {
      expect(
        (
          await f.request(`/onboarding/${row.id}`, "PATCH", {
            step,
            data: JSON.parse(JSON.stringify(data)),
            version: step - 1,
          })
        ).status,
      ).toBe(200);
    }
    return detail(row.id);
  }
  /** 公司侧订阅审核角色：只开放 platform/subscription 的 manage 档位。 */
  async function subscriptionApprover() {
    const approver = await f.seed("company", null, f.admin.orgId);
    const id = v7();
    await f.pool.query(
      `INSERT INTO public.roles(id,kind,identity_type,org_id,code,name,data_scope,base_role_id)
       SELECT $1,'custom','company',$2,$1::uuid::text,'合同审核测试角色','all',id FROM public.roles WHERE code='company-super-admin'`,
      [id, f.admin.orgId],
    );
    await f.pool.query(
      `INSERT INTO public.role_grants(role_id,app_code,feature_code,level)
       SELECT $1,app_code,code,CASE WHEN app_code='platform' AND code='subscription' THEN 'manage' ELSE 'none' END FROM public.features`,
      [id],
    );
    await f.pool.query("INSERT INTO public.identity_roles VALUES($1,$2)", [
      approver.identityId,
      id,
    ]);
    return approver;
  }
  async function submit(row: OnboardingDraft, retry = false, key = v7()) {
    const r = await f.request(
      `/onboarding/${row.id}/${retry ? "retry" : "submit"}`,
      "POST",
      { version: row.version },
      f.admin.token,
      key,
    );
    expect(r.status).toBe(200);
    return successResponseSchema(onboardingDraftSchema).parse(await r.json())
      .data;
  }
  async function reference(id: string) {
    const { rows } = await f.pool.query<{ provision_event_id: string }>(
      "SELECT provision_event_id FROM public.onboarding_drafts WHERE id=$1",
      [id],
    );
    const eventId = rows[0]?.provision_event_id;
    if (!eventId) throw new Error("开通事件未创建");
    return { datasource: "default", eventId };
  }
  async function schemaExists(schoolId: string | null) {
    const { rows } = await f.pool.query<{ found: boolean }>(
      "SELECT EXISTS(SELECT 1 FROM public.school_tenants st JOIN pg_namespace n ON n.nspname=st.schema_name WHERE school_id=$1) AS found",
      [schoolId],
    );
    return rows[0]?.found;
  }
  return {
    ...f,
    database,
    sources,
    execution,
    detail,
    prepared,
    preparedContract,
    subscriptionApprover,
    submit,
    reference,
    schemaExists,
    stop: async () => {
      await sources.onApplicationShutdown();
      await f.stop();
    },
  };
}
