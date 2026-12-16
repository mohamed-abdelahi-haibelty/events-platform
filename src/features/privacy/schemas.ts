import { z } from "zod";

import { AUTH, PRIVACY } from "@/lib/config";

import { DATA_REQUEST_KINDS } from "./lib/requests";

const code = z.string().regex(new RegExp(`^\\d{${AUTH.codeLength}}$`));
const details = z.string().trim().min(1).max(PRIVACY.detailsMaxLength);
const note = z.string().trim().min(1).max(PRIVACY.noteMaxLength);

export const freshCodeRequestSchema = z.object({});
export const freshCodeSchema = z.object({ code });

/** Deleting the account: a fresh code and the ticked consequences. */
export const accountDeletionSchema = z.object({
  code,
  confirm: z.literal(true, { error: "required" }),
});

/** A correction of data an organizer already received (snapshots are not edited by the profile). */
export const rectificationRequestSchema = z.object({ details });

/** A request received by email or phone, entered by an administrator for that person. */
export const adminDataRequestSchema = z.object({
  email: z.email().max(254),
  kind: z.enum(DATA_REQUEST_KINDS),
  channel: z.enum(["email", "phone"]),
  // An empty field means no details.
  details: z
    .string()
    .trim()
    .max(PRIVACY.detailsMaxLength)
    .optional()
    .transform((value) => value || undefined),
  /** Records a second request of the same kind while one is open. */
  another: z.boolean().optional(),
});

export const dataRequestStartSchema = z.object({ requestId: z.uuid() });
export const dataRequestCloseSchema = z.object({ requestId: z.uuid(), note });

/** Snapshot fields an administrator may correct on a rectification request. */
export const CORRECTABLE_FIELDS = [
  "first_name",
  "last_name",
  "email",
  "phone",
  "birth_date",
] as const;
export type CorrectableField = (typeof CORRECTABLE_FIELDS)[number];

export const snapshotCorrectionSchema = z.object({
  requestId: z.uuid(),
  registrationId: z.uuid(),
  field: z.enum(CORRECTABLE_FIELDS),
  value: z.string().trim().min(1).max(254),
});
