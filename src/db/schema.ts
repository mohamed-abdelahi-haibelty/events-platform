/** Every table, for the Drizzle client. Add each new `schema/*.ts` module here. */
import * as appMeta from "./schema/app-meta";
import * as audit from "./schema/audit";
import * as auth from "./schema/auth";
import * as rateLimits from "./schema/rate-limits";
import * as email from "./schema/email";
import * as taxonomy from "./schema/taxonomy";

import * as interests from "./schema/user-interests";

export const schema = {
  ...rateLimits,
  ...audit,
  ...appMeta,
  ...auth,
  ...email,
  ...taxonomy,
  ...interests,
};
