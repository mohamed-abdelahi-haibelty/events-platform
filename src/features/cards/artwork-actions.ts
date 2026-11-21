"use server";

import { requireAdmin, requireEventAccess } from "@/lib/authz";
import { CARD_ARTWORK } from "@/lib/config";
import { kickOutbox } from "@/lib/email/kick";
import { serverEnv } from "@/lib/env";
import { fail, ok } from "@/lib/errors/result";
import { consumeRateLimit, rateLimitKey } from "@/lib/rate-limit";
import { createSafeAction } from "@/lib/safe-action";

import {
  artworkEventSchema,
  artworkSubmissionSchema,
  submitCardArtworkSchema,
} from "./artwork-schemas";

const services = () => Promise.all([import("@/db"), import("./artwork-service")]);

async function requireOwner({ eventId }: { eventId: string }) {
  const access = await requireEventAccess(eventId, "manage");
  if (!access.ok) return access;
  return access.value.organizerId ? access : fail("FORBIDDEN");
}

function actorId(userId: string | null) {
  if (!userId) throw new Error("Guarded action without a user");
  return userId;
}

export const submitCardArtworkAction = createSafeAction({
  name: "cards.submit-artwork",
  schema: submitCardArtworkSchema,
  guard: requireOwner,
  async handler(input, { userId }) {
    const [[{ db }, { submitCardArtwork }], { verifyUpload }] = await Promise.all([
      services(),
      import("@/lib/cloudinary/server"),
    ]);
    const ownerId = actorId(userId);
    const secret = serverEnv.BETTER_AUTH_SECRET;
    if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
    const limit = await consumeRateLimit(
      db,
      rateLimitKey("card-artwork", ownerId, secret),
      CARD_ARTWORK.submissionsPerHour,
      3600,
    );
    if (!limit.allowed) return fail("RATE_LIMITED");
    const result = await submitCardArtwork(db, input, ownerId, { verify: verifyUpload });
    if (result.emailed) kickOutbox();
    return ok(null);
  },
});

export const withdrawCardArtworkAction = createSafeAction({
  name: "cards.withdraw-artwork",
  schema: artworkEventSchema,
  guard: requireOwner,
  async handler({ eventId }, { userId }) {
    const [{ db }, { withdrawCardArtwork }] = await services();
    await withdrawCardArtwork(db, eventId, actorId(userId));
    return ok(null);
  },
});

export const createTemplateFromArtworkAction = createSafeAction({
  name: "cards.template-from-artwork",
  schema: artworkSubmissionSchema,
  guard: requireAdmin,
  async handler({ submissionId }, { userId, locale }) {
    const [[{ db }, { createTemplateFromArtwork }], { getTranslations }] = await Promise.all([
      services(),
      import("next-intl/server"),
    ]);
    const t = await getTranslations({ locale, namespace: "cardArtwork" });
    return ok(
      await createTemplateFromArtwork(db, submissionId, actorId(userId), t("admin.templateName")),
    );
  },
});
