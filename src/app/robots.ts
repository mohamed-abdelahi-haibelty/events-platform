import type { MetadataRoute } from "next";
import { LOCALES } from "@/lib/config";
import { serverEnv } from "@/lib/env";
import { getPathname } from "@/lib/i18n/navigation";
import { absoluteUrl } from "@/lib/seo/metadata";

export default function robots(): MetadataRoute.Robots {
  return {
    rules:
      serverEnv.APP_ENV === "preview"
        ? { userAgent: "*", disallow: "/" }
        : {
            userAgent: "*",
            allow: "/",
            disallow: [
              "/api/",
              ...LOCALES.flatMap((locale) => [
                ...(
                  [
                    "/profile",
                    "/registrations",
                    "/welcome",
                    "/become-organizer",
                    "/organizer",
                    "/admin",
                    "/scan",
                    "/sign-in",
                  ] as const
                ).flatMap((href) => {
                  const path = getPathname({ locale, href });
                  return [`${path}$`, `${path}/`];
                }),
                `/${locale}/cards/`,
                `/${locale}/dev/`,
              ]),
            ],
          },
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
