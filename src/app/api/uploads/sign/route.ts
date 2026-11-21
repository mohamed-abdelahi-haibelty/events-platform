import { createTranslator } from "next-intl";

import { requireUser } from "@/lib/authz";
import { signUpload } from "@/lib/cloudinary/server";
import { handleSignRequest } from "@/lib/cloudinary/sign-request";
import { DEFAULT_LOCALE, MEDIA } from "@/lib/config";
import { serverEnv } from "@/lib/env";
import { loadMessages } from "@/lib/i18n/messages";

/**
 * Signs one direct browser upload to Cloudinary. The uploader shows its own translated
 * text from the error code; the message here is the default-locale fallback.
 */
export async function POST(request: Request) {
  const actor = await requireUser();
  const t = createTranslator({
    locale: DEFAULT_LOCALE,
    messages: await loadMessages(DEFAULT_LOCALE),
    namespace: "errors",
  });
  return handleSignRequest(request, {
    actor,
    message: (code) => t(code),
    consume: async (userId) => {
      const [{ db }, { consumeRateLimit, rateLimitKey }] = await Promise.all([
        import("@/db"),
        import("@/lib/rate-limit"),
      ]);
      const secret = serverEnv.BETTER_AUTH_SECRET;
      if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
      return consumeRateLimit(
        db,
        rateLimitKey("upload-sign", userId, secret),
        MEDIA.signaturesPerHour,
        3600,
      );
    },
    sign: signUpload,
    canUploadArtwork: async (userId) => {
      const [{ db }, { ownsCustomCardEvent }] = await Promise.all([
        import("@/db"),
        import("@/features/cards/artwork-access"),
      ]);
      return ownsCustomCardEvent(db, userId);
    },
  });
}
