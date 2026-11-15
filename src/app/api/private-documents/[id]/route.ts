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
 * A private document, for administrators only: each view is audited, then the browser
 * is sent to a short-lived signed link. Never cached, never public.
 */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/private-documents/[id]">,
) {
  await connection();
  const { id } = await params;
  const { openOrganizerDocument } = await import("@/features/organizers/documents");
  const result = await openOrganizerDocument(id);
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
