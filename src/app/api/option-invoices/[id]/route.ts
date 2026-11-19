import { createTranslator } from "next-intl";
import { connection } from "next/server";

import { DEFAULT_LOCALE } from "@/lib/config";
import { errorResponse } from "@/lib/errors/http";
import { loadMessages } from "@/lib/i18n/messages";

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

/**
 * An option's invoice file, for administrators and the organizer of that event: each
 * view is audited, then the browser is sent to a short-lived signed link. Never cached,
 * never public.
 */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/option-invoices/[id]">,
) {
  await connection();
  const { id } = await params;
  const { openOptionInvoice } = await import("@/features/options/invoice");
  const result = await openOptionInvoice(id);
  if (!result.ok) {
    const t = createTranslator({
      locale: DEFAULT_LOCALE,
      messages: await loadMessages(DEFAULT_LOCALE),
      namespace: "errors",
    });
    const response = errorResponse(result.code, t(result.code));
    response.headers.set("Cache-Control", PRIVATE_HEADERS["Cache-Control"]);
    response.headers.set("X-Robots-Tag", PRIVATE_HEADERS["X-Robots-Tag"]);
    return response;
  }
  return new Response(null, {
    status: 307,
    headers: { ...PRIVATE_HEADERS, Location: result.value },
  });
}
