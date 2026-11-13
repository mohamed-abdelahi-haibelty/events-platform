/** Every table, for the Drizzle client. Add each new `schema/*.ts` module here. */
import * as appMeta from "./schema/app-meta";
import * as auth from "./schema/auth";
import * as email from "./schema/email";

export const schema = { ...appMeta, ...auth, ...email };
