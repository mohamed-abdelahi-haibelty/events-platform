import type { Messages } from "next-intl";

import type { Locale } from "../config";

/** The whole catalogue of one locale (`src/messages/<locale>.json`). */
export async function loadMessages(locale: Locale): Promise<Messages> {
  const catalogue = (await import(`../../messages/${locale}.json`)) as { default: Messages };
  return catalogue.default;
}
