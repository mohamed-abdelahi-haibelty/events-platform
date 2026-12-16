import { z } from "zod";
import { ADMIN } from "@/lib/config";

export const accountListSchema = z.object({
  q: z.string().trim().max(120).optional().catch(undefined),
  role: z.enum(["admin", "user", "organizer"]).optional().catch(undefined),
  status: z.enum(["active", "suspended"]).optional().catch(undefined),
  sort: z.enum(["newest", "oldest"]).optional().catch(undefined),
  cursor: z.uuid().optional().catch(undefined),
  /** "1": the page before `cursor` instead of the one after it. */
  back: z.literal("1").optional().catch(undefined),
});

export const accountDecisionSchema = z.object({
  userId: z.uuid(),
  decision: z.enum(["suspend", "reactivate", "grant_admin", "revoke_admin"]),
  reason: z.string().trim().min(ADMIN.reasonMinLength).max(ADMIN.reasonMaxLength),
});
