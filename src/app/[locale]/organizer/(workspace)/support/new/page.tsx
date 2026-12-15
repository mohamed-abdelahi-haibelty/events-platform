import { getLocale } from "next-intl/server";
import { z } from "zod";

import type { Locale } from "@/lib/config";
import { redirect } from "@/lib/i18n/navigation";

const querySchema = z.object({ event: z.uuid().optional().catch(undefined) });

/** The former request form: links already sent lead to the support page, event kept. */
export default async function NewSupportRequestPage({
  searchParams,
}: PageProps<"/[locale]/organizer/support/new">) {
  const { event } = querySchema.parse(await searchParams);
  const locale = (await getLocale()) as Locale;
  redirect({
    href: { pathname: "/organizer/support", query: event ? { event } : {} },
    locale,
  });
}
