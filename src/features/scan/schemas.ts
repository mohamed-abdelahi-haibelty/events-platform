import { z } from "zod";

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
