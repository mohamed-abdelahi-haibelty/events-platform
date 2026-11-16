import { getTranslations } from "next-intl/server";
import { connection } from "next/server";

import { cardTokenSchema, getCardQrToken } from "@/features/cards/queries";
import { DEFAULT_LOCALE } from "@/lib/config";
import { errorResponse } from "@/lib/errors/http";
import { qrPng } from "@/lib/qr/qr-image";

/**
 * The card's QR code as a PNG, for the email (mail clients do not show inline SVG).
 * The card token is the access, as for the card page: served only for a confirmed
 * registration whose event has the QR option; anything else is the same 404.
 * Private: a shared cache must never keep one person's code.
 */
export async function GET(
  _request: Request,
  context: RouteContext<"/api/cards/[cardToken]/qr.png">,
) {
  await connection();
  const { cardToken } = await context.params;
  const parsed = cardTokenSchema.safeParse(cardToken);
  const token = parsed.success ? await getCardQrToken(parsed.data) : null;
  if (!token) {
    const t = await getTranslations({ locale: DEFAULT_LOCALE, namespace: "errors" });
    const response = errorResponse("NOT_FOUND", t("NOT_FOUND"));
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("X-Robots-Tag", "noindex");
    return response;
  }
  return new Response(new Uint8Array(qrPng(token)), {
    headers: {
      "Content-Type": "image/png",
      // Short-lived and per recipient: a cancelled registration stops serving soon.
      "Cache-Control": "private, max-age=300",
      "X-Robots-Tag": "noindex",
    },
  });
}
