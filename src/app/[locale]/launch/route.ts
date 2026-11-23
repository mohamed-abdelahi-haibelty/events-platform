import { z } from "zod";

import { getSession } from "@/lib/authz";
import { LOCALES } from "@/lib/config";
import { getPathname } from "@/lib/i18n/navigation";

export async function GET(_request: Request, { params }: RouteContext<"/[locale]/launch">) {
  const { locale } = await params;
  const parsed = z.enum(LOCALES).safeParse(locale);
  if (!parsed.success) return new Response(null, { status: 404 });

  const session = await getSession();
  const href = session.ok ? "/registrations" : "/events";
  return new Response(null, {
    status: 307,
    headers: {
      Location: getPathname({ locale: parsed.data, href }),
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
