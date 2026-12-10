import { v7 } from "uuid";
import { DataSourceRegistry } from "../../src/database/registry.js";
import { MemberCredentials } from "../../src/infra/crypto/member-credentials.js";
import {
  TenantMigrator,
  TenantRepository,
  TenantService,
} from "../../src/infra/tenant/index.js";
import {
  classScopeFilter,
  studentScopeFilter,
  teachingClassScopeFilter,
} from "../../src/infra/tenant/scope-filter.js";
import { IdentityContextService } from "../../src/modules/platform/identity-context/index.js";
import { ScopeService } from "../../src/modules/platform/scope/index.js";
import { SubscriptionStateService } from "../../src/modules/platform/subscription/index.js";
import { AgentGrantsRepository } from "../../src/modules/school/agent-grants/index.js";
import {
  SchoolDataScopeRepository,
  SchoolDataScopeService,
} from "../../src/modules/school/data-scope/index.js";
import { scopeFixture } from "./scope.js";

export async function schoolDataScopeFixture(
  options: { remoteDatasource?: boolean } = {},
) {
  const f = await scopeFixture(false, options);
  const sources = f.app.get(DataSourceRegistry);
  const tenantRepository = new TenantRepository(sources.get().db);
  const tenants = new TenantService(tenantRepository, sources);
  const migrator = new TenantMigrator(sources, tenantRepository);
  const scopeRepository = new SchoolDataScopeRepository(sources.get().db);
  const credentials = f.app.get(MemberCredentials);
  const service = new SchoolDataScopeService(
    scopeRepository,
    f.app.get(IdentityContextService),
    f.app.get(ScopeService),
    tenants,
    f.app.get(SubscriptionStateService),
    f.app.get(AgentGrantsRepository),
  );
  let code = 7000000000;
  async function school(
    stageYears: Record<string, number> = { "2": 3 },
    options: { datasource?: string } = {},
  ) {
    const id = await f.school();
    await f.pool.query(
      "INSERT INTO public.school_profiles(school_id,school_code,stages,stage_years,nature) VALUES($1,$2,$3,$4,'公办')",
      [id, String(++code), Object.keys(stageYears).map(Number), stageYears],
    );
    const result = await migrator.provisionSchool(
      id,
      options.datasource ? { datasource: options.datasource } : {},
    );
    if (result.status !== "active") throw new Error("测试学校建库失败");
    return tenants.forSchool(id);
  }
  async function calendar(startYear: number) {
    const year = v7(),
      first = v7(),
      second = v7();
    await f.pool.query(
      "INSERT INTO public.academic_years(id,name,start_date,end_date) VALUES($1,$2,$3,$4)",
      [
        year,
        `${startYear}学年`,
        `${startYear}-09-01T00:00:00+08:00`,
        `${startYear + 1}-08-31T00:00:00+08:00`,
      ],
    );
    await f.pool.query(
      "INSERT INTO public.semesters(id,academic_year_id,term,name,start_date,end_date) VALUES($1,$3,1,'第一学期',$4,$5),($2,$3,2,'第二学期',$6,$7)",
      [
        first,
        second,
        year,
        `${startYear}-09-01`,
        `${startYear + 1}-01-31`,
        `${startYear + 1}-02-01`,
        `${startYear + 1}-07-31`,
      ],
    );
    return { academicYearId: year, semesterId: first, second };
  }
  async function actor(
    schoolId: string,
    type: "school" | "teacher" = "school",
  ) {
    const result = await f.seed("school", null, schoolId);
    if (type === "teacher")
      await f.pool.query(
        "UPDATE public.identities SET type='teacher' WHERE id=$1",
        [result.identityId],
      );
    return result;
  }
  async function role(
    identityId: string,
    schoolId: string,
    scope: string,
    level = "view",
    identityType = "school",
  ) {
    const id = v7();
    await f.pool.query(
      "INSERT INTO public.roles(id,kind,identity_type,org_id,code,name,data_scope,base_role_id) SELECT $1,'custom',$2,$3,$1::uuid::text,'测试校内角色',$4,id FROM public.roles WHERE code=$5",
      [
        id,
        identityType,
        schoolId,
        scope,
        identityType === "teacher" ? "teacher-pe" : "school-admin",
      ],
    );
    await f.pool.query(
      "INSERT INTO public.role_grants(role_id,app_code,feature_code,level) SELECT $1,app_code,code,CASE WHEN app_code='school' AND code IN ('class','teaching-class','student','college') THEN $2 ELSE 'none' END FROM public.features",
      [id, level],
    );
    await f.pool.query("INSERT INTO public.identity_roles VALUES($1,$2)", [
      identityId,
      id,
    ]);
    return id;
  }
  async function classes(
    s: Awaited<ReturnType<typeof school>>,
    entries: number[],
  ) {
    const rows = entries.map((entryYear, i) => ({
      id: v7(),
      stage: 2,
      entryYear,
      classNo: i + 1,
    }));
    await s.db.insert(s.t.classes).values(rows);
    return rows.map((s) => s.id);
  }
  async function students(
    s: Awaited<ReturnType<typeof school>>,
    calendarId: string,
    classIds: string[],
  ) {
    const rows = classIds.map((classId, i) => {
      const idNo = `11010120120101${String(1000 + i).slice(-4)}`;
      return {
        id: v7(),
        studentNo: v7(),
        name: `学生${i}`,
        gender: 1,
        birthday: new Date("2012-01-01"),
        idType: "id_card",
        idCardEnc: credentials.encryptIdCard(idNo),
        idCardHash: credentials.idCardHash("id_card", idNo),
        classId,
        studentIndexId: v7(),
      };
    });
    await s.db.insert(s.t.students).values(rows);
    await s.db.insert(s.t.studentEnrollments).values(
      rows.map((row) => ({
        id: v7(),
        studentId: row.id,
        classId: row.classId,
        academicYearId: calendarId,
      })),
    );
    return rows.map((s) => s.id);
  }
  async function rows(
    s: Awaited<ReturnType<typeof school>>,
    scope: Awaited<ReturnType<typeof service.resolve>>,
    kind: "class" | "student" | "teaching" = "class",
  ) {
    const table =
      kind === "class"
        ? s.t.classes
        : kind === "student"
          ? s.t.students
          : s.t.teachingClasses;
    const filter =
      kind === "class"
        ? classScopeFilter
        : kind === "student"
          ? studentScopeFilter
          : teachingClassScopeFilter;
    return (
      await s.db.select({ id: table.id }).from(table).where(filter(s, scope))
    )
      .map((row) => row.id)
      .sort();
  }
  return {
    ...f,
    school,
    calendar,
    actor,
    role,
    classes,
    students,
    rows,
    service,
    credentials,
    scopeRepository,
    tenants,
  };
}
