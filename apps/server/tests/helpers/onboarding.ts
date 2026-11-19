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
    submit,
    reference,
    schemaExists,
    stop: async () => {
      await sources.onApplicationShutdown();
      await f.stop();
    },
  };
}
