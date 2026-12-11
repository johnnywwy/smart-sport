import type { PgSchema } from "drizzle-orm/pg-core";
import { createSchoolClassTables } from "./school-class-tables.js";
import { createSchoolRopeTables } from "./school-rope-tables.js";
import { createSchoolScoreTables } from "./school-score-tables.js";
import { createSchoolSportTables } from "./school-sport-tables.js";
import { createSchoolStudentTables } from "./school-student-tables.js";
import { createSchoolTeacherTables } from "./school-teacher-tables.js";

/** 所有表显式绑定学校schema；public标识只存UUID，禁止跨库外键。 */
export function createSchoolBusinessTables(schema: PgSchema) {
  const classes = createSchoolClassTables(schema);
  const students = createSchoolStudentTables(schema, classes);
  return {
    ...classes,
    ...students,
    ...createSchoolTeacherTables(schema),
    ...createSchoolSportTables(schema, students),
    ...createSchoolScoreTables(schema, students),
    ...createSchoolRopeTables(schema, students),
  };
}
