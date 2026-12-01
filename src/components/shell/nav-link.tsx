"use client";

import type { ComponentProps } from "react";

import { LinkPending } from "@/components/link-pending";
import { Link, usePathname } from "@/lib/i18n/navigation";

type NavLinkProps = Omit<ComponentProps<typeof Link>, "aria-current"> & {
  /** Show a spinner while the page loads (tabs whose pages render at request time). */
  pendingHint?: boolean;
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
export function NavLink({ href, pendingHint = false, children, ...props }: NavLinkProps) {
  // The internal pathname (`/registrations`), whatever the locale shows in the address bar.
  const pathname = usePathname();
  const target = typeof href === "string" ? href : href.pathname;
  return (
    <Link href={href} aria-current={pathname === target ? "page" : undefined} {...props}>
      {children}
      {pendingHint ? <LinkPending /> : null}
    </Link>
  );
}
