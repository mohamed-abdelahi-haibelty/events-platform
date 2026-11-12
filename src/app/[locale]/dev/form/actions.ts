"use server";

import { serverEnv } from "@/lib/env";
import { fail, ok } from "@/lib/errors/result";
import { createSafeAction, type Guard } from "@/lib/safe-action";

import { DEMO_CRASH_EMAIL, DEMO_FULL_EMAIL, demoSchema } from "./schema";

/** Server Actions stay reachable when their page is a 404: refuse outside development. */
const developmentOnly: Guard<unknown> = () =>
  serverEnv.APP_ENV === "production" ? fail("FORBIDDEN") : ok({ userId: null });

/** Demonstrates every outcome of the action wrapper. Not available in production. */
export const submitDemoAction = createSafeAction({
  name: "dev.submitDemo",
  schema: demoSchema,
  guard: developmentOnly,
  handler: async ({ name, email }) => {
    if (email === DEMO_FULL_EMAIL) return fail("EVENT_FULL");
    if (email === DEMO_CRASH_EMAIL) throw new Error("demo failure");
    return ok({ greeting: name });
  },
});
