import { createNavigation } from "next-intl/navigation";
import type { ComponentProps } from "react";

import { routing } from "./routing";

/**
 * Locale-aware navigation. Always import these instead of `next/link` and the
 * `next/navigation` router helpers (enforced by lint): they keep the current locale
 * and translate pathnames (`/events` → `/fr/evenements`).
 */
export const { Link, redirect, permanentRedirect, usePathname, useRouter, getPathname } =
  createNavigation(routing);

/** A typed destination for `Link`: a route from `routing.pathnames`, with its params. */
export type Href = ComponentProps<typeof Link>["href"];

// The pending state of the enclosing `Link`: a status hook, not a navigation helper.
// eslint-disable-next-line no-restricted-imports -- this module is the one entry point to next/link
export { useLinkStatus } from "next/link";
