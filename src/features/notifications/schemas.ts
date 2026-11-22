import { z } from "zod";

const isTimeZone = (value: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

/** What `PushSubscription.toJSON()` gives: an https endpoint and two base64url keys. */
export const pushSubscriptionSchema = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(2048),
  keys: z.object({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{80,100}={0,2}$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{16,32}={0,2}$/),
  }),
});

export const timeZoneSchema = z.string().min(1).max(64).refine(isTimeZone);

export const subscribePushSchema = z.object({
  subscription: pushSubscriptionSchema,
  timeZone: timeZoneSchema,
});

/** From the service worker after the browser renewed the subscription. */
export const resubscribePushSchema = subscribePushSchema.extend({
  oldEndpoint: z.url().max(2048).nullable(),
});

export const pushEndpointSchema = z.object({ endpoint: z.url().max(2048) });
export const pushDeviceSchema = z.object({ deviceId: z.uuid() });
export const notificationIdSchema = z.object({ id: z.uuid() });
export const emptySchema = z.object({});

const hour = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const pushPreferencesSchema = z.object({
  eventDay: z.boolean(),
  eventUpdates: z.boolean(),
  cardUpdated: z.boolean(),
  forYou: z.boolean(),
  orgAccountEvents: z.boolean().optional(),
  orgCapacity: z.boolean().optional(),
  orgDailyRegistrations: z.boolean().optional(),
  orgActions: z.boolean().optional(),
  eventDayScanner: z.boolean().optional(),
  scanInvite: z.boolean().optional(),
  adminQueue: z.boolean().optional(),
  quietStart: hour,
  quietEnd: hour,
});
export type PushPreferences = z.infer<typeof pushPreferencesSchema>;

export const promptSourceSchema = z.object({
  source: z.enum(["registration", "settings", "bell"]),
});
