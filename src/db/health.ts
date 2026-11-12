import "server-only";

/** Readiness checks connectivity and the migrated schema; never exposes driver errors. */
export async function getDatabaseHealth(): Promise<boolean> {
  try {
    const { db } = await import("./index");
    const { appMeta } = await import("./schema/app-meta");
    await db.select({ key: appMeta.key }).from(appMeta).limit(1);
    return true;
  } catch {
    return false;
  }
}
