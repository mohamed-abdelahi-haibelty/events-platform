"use client";

import { type ComponentProps, Suspense } from "react";

import { Link, usePathname } from "@/lib/i18n/navigation";

type NavLinkProps = Omit<ComponentProps<typeof Link>, "aria-current">;

function CurrentAwareLink({ href, ...props }: NavLinkProps) {
  // The internal pathname (`/registrations`), whatever the locale shows in the address bar.
  const pathname = usePathname();
  const target = typeof href === "string" ? href : href.pathname;
  return <Link href={href} aria-current={pathname === target ? "page" : undefined} {...props} />;
}

/**
 * A navigation link that marks itself `aria-current="page"` on its own page, so the
 * active item is announced and styled with `aria-[current=page]:` classes.
 *
 * Reading the URL is request data on pages with dynamic parameters, so it happens
 * inside Suspense; until then (only in such pages' static shell) the plain link shows.
 */
export function NavLink(props: NavLinkProps) {
  return (
    <Suspense fallback={<Link {...props} />}>
      <CurrentAwareLink {...props} />
    </Suspense>
  );
}
