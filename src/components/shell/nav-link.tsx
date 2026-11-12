"use client";

import type { ComponentProps } from "react";

import { Link, usePathname } from "@/lib/i18n/navigation";

type NavLinkProps = Omit<ComponentProps<typeof Link>, "aria-current">;

/**
 * A navigation link that marks itself `aria-current="page"` on its own page, so the
 * active item is announced and styled with `aria-[current=page]:` classes.
 */
export function NavLink({ href, ...props }: NavLinkProps) {
  // The internal pathname (`/registrations`), whatever the locale shows in the address bar.
  const pathname = usePathname();
  const target = typeof href === "string" ? href : href.pathname;
  return <Link href={href} aria-current={pathname === target ? "page" : undefined} {...props} />;
}
