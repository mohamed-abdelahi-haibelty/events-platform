import type { Database } from "./index";
import { appMeta } from "./schema/app-meta";

/** Foundation marker only; domain seed data is added with its feature. */
export async function seed(database: Database) {
  await database
    .insert(appMeta)
    .values({ key: "foundation", value: "ready" })
    .onConflictDoNothing({ target: appMeta.key });
}
