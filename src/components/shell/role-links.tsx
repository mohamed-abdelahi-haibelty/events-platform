import { PlusIcon, ShieldCheckIcon } from "lucide-react";
import { getLocale } from "next-intl/server";

import { getAccountSummary } from "@/features/profile/queries";
import type { Locale } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";

import { NavLink } from "./nav-link";

type Labels = { organizers: string; publishEvent: string; administration: string };

const MENU_LINK =
  "mb-2 flex min-h-11 items-center gap-2 rounded-sm text-small font-bold hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/** The top bar's third pill: the organizer pitch, or the console for an administrator. */
export function RolePill({
  className,
  labels,
  admin = false,
}: {
  className: string;
  labels: Labels;
  admin?: boolean;
}) {
  return admin ? (
    <NavLink href="/admin" className={className}>
      {labels.administration}
    </NavLink>
  ) : (
    <NavLink href="/become-organizer" className={className}>
      {labels.organizers}
    </NavLink>
  );
}

/** The header menu's first link: "Devenir organisateur", or the console for an administrator. */
export function RoleMenuLink({ labels, admin = false }: { labels: Labels; admin?: boolean }) {
  return admin ? (
    <Link href="/admin" className={MENU_LINK}>
      <ShieldCheckIcon aria-hidden className="size-4.5" />
      {labels.administration}
    </Link>
  ) : (
    <Link href="/become-organizer" className={MENU_LINK}>
      <PlusIcon aria-hidden className="size-4.5" />
      {labels.publishEvent}
    </Link>
  );
}

/** Per request (reads the session): render inside `<Suspense>` with the default as fallback. */
export async function LiveRolePill(props: { className: string; labels: Labels }) {
  const summary = await getAccountSummary((await getLocale()) as Locale);
  return <RolePill {...props} admin={summary?.admin ?? false} />;
}

export async function LiveRoleMenuLink(props: { labels: Labels }) {
  const summary = await getAccountSummary((await getLocale()) as Locale);
  return <RoleMenuLink {...props} admin={summary?.admin ?? false} />;
}
