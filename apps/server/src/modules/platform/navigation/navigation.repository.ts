import { Inject, Injectable } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { DRIZZLE } from "../../../database/registry.js";
import {
  applications,
  features,
  menuOverrides,
  menus,
  organizations,
  schoolProfiles,
} from "../../../schema/public.js";

@Injectable()
export class NavigationRepository {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase) {}

  async isUniversity(schoolId: string) {
    const row = (
      await this.db
        .select({ stages: schoolProfiles.stages })
        .from(schoolProfiles)
        .innerJoin(organizations, eq(organizations.id, schoolProfiles.schoolId))
        .where(
          and(
            eq(schoolProfiles.schoolId, schoolId),
            isNull(schoolProfiles.deletedAt),
            isNull(organizations.deletedAt),
            eq(organizations.status, 1),
          ),
        )
    )[0];
    return row?.stages.includes(4) ?? false;
  }
  overrides() {
    return this.db.select().from(menuOverrides);
  }
  apps() {
    return this.db
      .select()
      .from(applications)
      .where(eq(applications.status, 1));
  }
  features() {
    return this.db.select().from(features).where(eq(features.status, 1));
  }
  menus(appCode: string, client: "admin" | "mobile") {
    return this.db
      .select({ menu: menus, override: menuOverrides })
      .from(menus)
      .innerJoin(
        features,
        and(
          eq(features.appCode, menus.appCode),
          eq(features.code, menus.featureCode),
        ),
      )
      .leftJoin(
        menuOverrides,
        and(
          eq(menuOverrides.appCode, menus.appCode),
          eq(menuOverrides.menuKey, menus.key),
        ),
      )
      .where(
        and(
          eq(menus.appCode, appCode),
          eq(menus.client, client),
          eq(menus.status, 1),
          eq(features.status, 1),
        ),
      );
  }
}
