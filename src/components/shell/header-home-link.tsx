"use client";

import { ArrowLeftIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Link, usePathname } from "@/lib/i18n/navigation";

/** Information pages use the mobile back button; desktop retains the wordmark. */
export function HeaderHomeLink({
  children,
  backLabel,
}: {
  children: ReactNode;
  backLabel: string;
}) {
  const pathname = usePathname();
  const informationPage = ["/about", "/sponsors", "/contact", "/privacy", "/terms"].includes(
    pathname,
  );
  return (
    <Link
      href="/"
      className="min-w-0 rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
    >
      {informationPage ? (
        <span className="flex size-11 items-center justify-center rounded-sm bg-card lg:hidden">
          <ArrowLeftIcon aria-hidden className="size-5 rtl:-scale-x-100" />
          <span className="sr-only">{backLabel}</span>
        </span>
      ) : null}
      <span className={informationPage ? "hidden min-w-0 lg:block" : "block min-w-0"}>
        {children}
      </span>
    </Link>
  );
}
