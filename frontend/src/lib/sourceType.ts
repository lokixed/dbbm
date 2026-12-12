import type { SourceType } from "@/api/types";

export const SOURCE_TYPE_NAME: Record<SourceType, string> = {
  mysql: "MySQL / MariaDB",
  postgres: "PostgreSQL",
  mongo: "MongoDB",
  firestore: "Firebase Firestore",
};

/** Engines whose support is still in beta: marked with a badge in the UI. */
const BETA_SOURCE_TYPES: ReadonlySet<string> = new Set<SourceType>(["firestore"]);

export function isBetaSourceType(type: string | null | undefined): boolean {
  return !!type && BETA_SOURCE_TYPES.has(type);
}

export function sourceTypeName(type: string | null | undefined): string {
  return (type && SOURCE_TYPE_NAME[type as SourceType]) || "Database";
}

/** Databases that "All databases" never dumps (backend drivers' EXCLUDED_FROM_ALL; keep in sync).
 * They can still be picked under "Selected databases". */
export const SKIPPED_UNDER_ALL: Partial<Record<SourceType, string[]>> = {
  mysql: ["information_schema", "mysql", "performance_schema", "sys"],
  postgres: ["postgres", "template0", "template1"],
  mongo: ["admin", "config", "local"],
};
