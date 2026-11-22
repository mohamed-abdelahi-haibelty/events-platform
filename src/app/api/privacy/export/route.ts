import { createTranslator } from "next-intl";
import { connection } from "next/server";
import { z } from "zod";

import { DEFAULT_LOCALE } from "@/lib/config";
import { errorResponse } from "@/lib/errors/http";
import { loadMessages } from "@/lib/i18n/messages";

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

const formatSchema = z.enum(["json", "html"]).catch("json");
const CONTENT_TYPES = {
  json: "application/json; charset=utf-8",
  html: "text/html; charset=utf-8",
} as const;

/**
 * The signed-in person's own data, after a fresh email code: JSON (machine-readable)
 * or an HTML summary. Generated on demand and streamed; nothing is stored.
 */
export async function GET(request: Request) {
  await connection();
  const exportFormat = formatSchema.parse(new URL(request.url).searchParams.get("format"));
  const { openDataExport } = await import("@/features/privacy/export");
  const result = await openDataExport(exportFormat);
  if (!result.ok) {
    const t = createTranslator({
      locale: DEFAULT_LOCALE,
      messages: await loadMessages(DEFAULT_LOCALE),
      namespace: "errors",
    });
    const response = errorResponse(result.code, t(result.code));
    for (const [name, value] of Object.entries(PRIVATE_HEADERS)) response.headers.set(name, value);
    return response;
  }
  const day = new Date().toISOString().slice(0, 10);
  return new Response(result.value, {
    headers: {
      ...PRIVATE_HEADERS,
      "Content-Type": CONTENT_TYPES[exportFormat],
      "Content-Disposition": `attachment; filename="my-data-${day}.${exportFormat}"`,
    },
  });
}
