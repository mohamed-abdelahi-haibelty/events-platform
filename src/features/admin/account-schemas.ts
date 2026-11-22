import { z } from "zod";
import { ADMIN } from "@/lib/config";

export const accountListSchema = z.object({
  q: z.string().trim().max(120).optional().catch(undefined),
  role: z.enum(["admin", "user"]).optional().catch(undefined),
  status: z.enum(["active", "suspended"]).optional().catch(undefined),
  cursor: z.uuid().optional().catch(undefined),
});

export const accountDecisionSchema = z.object({
  userId: z.uuid(),
  decision: z.enum([
    "suspend",
    "reactivate",
    "grant_admin",
    "revoke_admin",
    "suspend_organizer",
    "reinstate_organizer",
  ]),
  reason: z.string().trim().min(1).max(ADMIN.reasonMaxLength),
});

export type AccountDecision = z.infer<typeof accountDecisionSchema>["decision"];
