import { z } from "zod";

/** Shared by the form (instant feedback) and the action (the authority). */
export const demoSchema = z.object({
  name: z.string().trim().min(2),
  email: z.email(),
  consent: z.literal(true, { error: "mustAccept" }),
});

/** Emails that make the demo action fail on purpose. */
export const DEMO_FULL_EMAIL = "full@example.com";
export const DEMO_CRASH_EMAIL = "crash@example.com";
