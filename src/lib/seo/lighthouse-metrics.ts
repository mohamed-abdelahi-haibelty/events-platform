import { z } from "zod";

const serverResponseSchema = z.object({ numericValue: z.number().nonnegative() });

/**
 * The cached-page TTFB budget measures how long the server takes to answer the document
 * request: Lighthouse's observed `server-response-time` (request sent to first byte).
 * The simulated `metrics.timeToFirstByte` is not used: under slow-4G simulation it adds
 * modeled DNS, TCP and TLS round trips (~600 ms) that no application change can affect.
 */
export function readLighthouseServerResponse(audit: unknown): number {
  return serverResponseSchema.parse(audit).numericValue;
}
