import { SetMetadata } from "@nestjs/common";

export type SchoolAccessKind = "business" | "apps" | "own-file";
/** 显式标记学校路径；应用元数据和本人暂存文件不借此获得业务权限。 */
export const SCHOOL_SCOPED = Symbol("SCHOOL_SCOPED");
export const SchoolScoped = (
  options: { kind: SchoolAccessKind } = { kind: "business" },
) => SetMetadata(SCHOOL_SCOPED, options);
