"use client";

import type { ComponentProps } from "react";

import { Link, usePathname } from "@/lib/i18n/navigation";

type NavLinkProps = Omit<ComponentProps<typeof Link>, "aria-current"> & {
  /** Also mark the link (`aria-current="true"`) on the pages below it, e.g. an event under Events. */
  section?: boolean;
  /** Pages below it that have their own link (internal pathnames), left unmarked. */
  sectionExcept?: readonly string[] | undefined;
  /** Other pages (and the pages below them) the link stands for, marked like its section. */
  sectionAlso?: readonly string[] | undefined;
};

/**
 * A navigation link that marks itself `aria-current="page"` on its own page, so the
 * active item is announced and styled with `aria-[current=page]:` classes.
 *
 * It reads the URL, which is request data on a route whose parameters are not known
 * at build time: such a route must not render it outside `<Suspense>`. A fallback
 * would show in the static HTML of every page until revealed, so the shell instead
 * keeps URL-reading navigation out of the catch-all not-found route.
 */
export function NavLink({
  href,
  section = false,
  sectionExcept,
  sectionAlso,
  ...props
}: NavLinkProps) {
  // The internal pathname (`/registrations`), whatever the locale shows in the address bar.
  const pathname = usePathname();
  const target = typeof href === "string" ? href : href.pathname;
  const current =
    pathname === target
      ? "page"
      : (section && pathname.startsWith(`${target}/`) && !sectionExcept?.includes(pathname)) ||
          sectionAlso?.some((root) => pathname === root || pathname.startsWith(`${root}/`))
        ? "true"
        : undefined;
  return <Link href={href} aria-current={current} {...props} />;
}
