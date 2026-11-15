import { z } from "zod";

const metricsSchema = z.object({
  details: z.object({
    // Only the first item is the metrics row; later items contain diagnostics.
    items: z.tuple([z.object({ timeToFirstByte: z.number().nonnegative() })]).rest(z.unknown()),
  }),
});

export function readLighthouseTtfb(audit: unknown): number {
  return metricsSchema.parse(audit).details.items[0].timeToFirstByte;
}
