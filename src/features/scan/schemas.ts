import { z } from "zod";

import { SCAN_SYNC } from "@/lib/config";

export const inviteScanAgentSchema = z.object({
  eventId: z.uuid(),
  email: z.email().trim().toLowerCase().max(254),
});

export const revokeScanAgentSchema = z.object({ eventId: z.uuid(), staffId: z.uuid() });

export const scanCheckInSchema = z.object({
  eventId: z.uuid(),
  token: z.string().min(1).max(512),
  eventDayId: z.uuid(),
  clientUuid: z.uuid(),
  scannedAt: z.iso.datetime(),
});

export const manifestQuerySchema = z.object({
  cursor: z.iso.datetime().optional(),
  after: z.uuid().optional(),
});

const attemptFields = {
  clientUuid: z.uuid().transform((uuid) => uuid.toLowerCase()),
  registrationId: z.uuid(),
  eventDayId: z.uuid(),
  deviceId: z.uuid(),
  scannedAt: z.iso.datetime(),
};

export const offlineAttemptSchema = z.discriminatedUnion("method", [
  z.object({ ...attemptFields, method: z.literal("qr"), token: z.string().min(1).max(512) }),
  z.object({ ...attemptFields, method: z.literal("manual") }),
]);
export const offlineAttemptIdentitySchema = z.object({ clientUuid: attemptFields.clientUuid });

export const syncRequestSchema = z.object({
  cursor: z.iso.datetime().nullable(),
  attempts: z.array(z.unknown()).max(SCAN_SYNC.batchSize),
});
