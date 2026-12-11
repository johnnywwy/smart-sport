import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { DataSourceRegistry } from "../../src/database/registry.js";
import { createAgentGrantExpiryService } from "../../src/modules/school/agent-grant-expiry/index.js";
import { roleManagementFixture } from "../helpers/role-management.js";

let f: Awaited<ReturnType<typeof roleManagementFixture>>;
let sources: DataSourceRegistry;

beforeAll(async () => {
  f = await roleManagementFixture();
  const connectionString = f.pool.options.connectionString;
  if (!connectionString) throw new Error("缺少测试数据库");
  sources = new DataSourceRegistry({
    DATABASE_URL: connectionString,
    EXTRA_DATASOURCES: {},
  });
  await f.pool.query(
    "INSERT INTO public.academic_years(id,name,start_date,end_date,status,is_current) VALUES($1,'当前学年',now()-interval '30 days',now()+interval '300 days','current',true)",
    [v7()],
  );
}, 120000);
afterAll(async () => {
  await sources?.onApplicationShutdown();
  await f?.stop();
}, 30000);

async function seedGrant(
  daysOffset: number,
  permissions = ["school:class:view"],
) {
  const school = await f.seed("school", "school-admin");
  const agent = await f.seed("agent", "agent-admin");
  const id = v7();
  const validTo = new Date(Date.now() + daysOffset * 24 * 60 * 60 * 1000);
  await f.pool.query(
    `INSERT INTO public.agent_school_grants(id,agent_id,school_id,permissions,valid_from,valid_to,version)
     VALUES($1,$2,$3,$4,now()-interval '10 days',$5,0)`,
    [id, agent.orgId, school.orgId, permissions, validTo],
  );
  return { id, schoolId: school.orgId, agentId: agent.orgId, validTo, school };
}

it("7 天内到期建续期待办且重复跑不重复建，已到期只登记一次审计", async () => {
  const soon = await seedGrant(3);
  const far = await seedGrant(30);
  const past = await seedGrant(-2);
  const revoked = await seedGrant(3);
  await f.pool.query(
    "UPDATE public.agent_school_grants SET revoked_at=now(), revoked_by=$2, revoke_reason='测试撤销' WHERE id=$1",
    [revoked.id, revoked.school.identityId],
  );

  const service = createAgentGrantExpiryService(sources);
  const first = await service.reconcile();
  expect(first.failed).toBe(0);
  expect(first.renewed).toBe(1);
  expect(first.expiredAudited).toBe(1);

  const todos = (
    await f.pool.query(
      "SELECT type,ref_id,status,assignee_org_id,required_permission,payload FROM public.todos WHERE type='agent_grant_renewal' AND ref_id=$1",
      [soon.id],
    )
  ).rows;
  expect(todos).toHaveLength(1);
  expect(todos[0].status).toBe("pending");
  expect(todos[0].assignee_org_id).toBe(soon.schoolId);
  expect(todos[0].required_permission).toBe("school:agent-grant:update");
  expect(todos[0].payload.daysLeft).toBeLessThanOrEqual(3);

  const audits = (
    await f.pool.query(
      "SELECT action,changes FROM public.audit_logs WHERE target_type='agent_school_grant' AND target_id=$1 AND action IN ('agentGrant.renewal_todo_created','agentGrant.expired')",
      [past.id],
    )
  ).rows;
  expect(audits).toHaveLength(1);
  expect(audits[0].action).toBe("agentGrant.expired");

  const second = await service.reconcile();
  expect(second.renewed).toBe(0);
  expect(second.expiredAudited).toBe(0);

  const farTodos = (
    await f.pool.query(
      "SELECT id FROM public.todos WHERE type='agent_grant_renewal' AND ref_id=$1",
      [far.id],
    )
  ).rows;
  expect(farTodos).toHaveLength(0);
  const revokedTodos = (
    await f.pool.query(
      "SELECT id FROM public.todos WHERE type='agent_grant_renewal' AND ref_id=$1",
      [revoked.id],
    )
  ).rows;
  expect(revokedTodos).toHaveLength(0);
});
