import { z } from "zod";

import { MEDIA } from "../config";
import { errorResponse } from "../errors/http";
import type { ExpectedErrorCode } from "../errors/codes";
import type { Result } from "../errors/result";
import { MEDIA_KIND_RULES, MEDIA_KINDS } from "./media";
import type { signUpload } from "./signature";

const requestSchema = z.object({
  kind: z.enum(MEDIA_KINDS),
  /** MIME type and size of the file the browser is about to send (after resizing). */
  type: z.string().max(100),
  size: z.number().int().positive(),
});

type Deps = {
  actor: Result<{ userId: string; role?: "user" | "admin" }>;
  consume: (userId: string) => Promise<{ allowed: boolean; retryAfter: number }>;
  sign: (kind: (typeof MEDIA_KINDS)[number], userId: string) => ReturnType<typeof signUpload>;
  message: (code: ExpectedErrorCode) => string;
  /** Card artwork: organizers whose event has the active custom-card option. */
  canUploadArtwork: (userId: string) => Promise<boolean>;
};

/**
 * `POST /api/uploads/sign`: signed-in users only, JSON only (a cross-site form cannot
 * send it), validated kind/type/size, rate-limited per user, never cached.
 */
export async function handleSignRequest(request: Request, deps: Deps): Promise<Response> {
  const refuse = (code: ExpectedErrorCode, retryAfterSeconds?: number) =>
    errorResponse(
      code,
      deps.message(code),
      retryAfterSeconds === undefined ? {} : { retryAfterSeconds },
    );
  if (!deps.actor.ok) return refuse(deps.actor.code);
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return refuse("VALIDATION_FAILED");
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return refuse("VALIDATION_FAILED");
  const { kind, type, size } = parsed.data;
  if (
    kind === "card_artwork" &&
    deps.actor.value.role !== "admin" &&
    !(await deps.canUploadArtwork(deps.actor.value.userId))
  )
    return refuse("FORBIDDEN");
  if (!MEDIA_KIND_RULES[kind].mimeTypes.includes(type)) return refuse("FILE_TYPE_NOT_ALLOWED");
  if (size > MEDIA.maxUploadBytes) return refuse("FILE_TOO_LARGE");
  const limit = await deps.consume(deps.actor.value.userId);
  if (!limit.allowed) return refuse("RATE_LIMITED", limit.retryAfter);
  const signed = deps.sign(kind, deps.actor.value.userId);
  if (!signed.ok) return refuse(signed.code);
  return Response.json(signed.value, { headers: { "Cache-Control": "no-store" } });
}
