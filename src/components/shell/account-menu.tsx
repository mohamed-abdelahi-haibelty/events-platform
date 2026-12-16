import {
  CalendarDaysIcon,
  ChevronDownIcon,
  FileCheckIcon,
  HouseIcon,
  LogOutIcon,
  PlusIcon,
  SettingsIcon,
  ShieldCheckIcon,
  TicketIcon,
  UserIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { Link, type Href } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

/** The fields of the signed-in person that the account menu shows. */
export type AccountMenuPerson = {
  firstName: string;
  initials: string;
  /** An approved organizer: the menu starts with their events. */
  organizer: boolean;
  /** An organizer request that is not approved: the menu links to its page. */
  organizerRequest?: boolean;
  /** A platform administrator: the menu starts with the console and its waiting items. */
  admin?: { pending: number } | undefined;
  /** Under the name in the tile ("Administrateur"). */
  role?: string | undefined;
};

export type AccountMenuLabels = {
  /** Spoken after the name on the button: "Sara (mon compte)". */
  accountHint?: string | undefined;
  myEvents: string;
  createEvent: string;
  myRegistrations: string;
  /** "Ma demande organisateur", shown with `person.organizerRequest`. */
  organizerRequest?: string;
  settings: string;
  /** "Administration", shown with `person.admin` outside the console. */
  administration?: string;
  /** "Voir le site", the first item inside the console. */
  viewSite?: string;
  signOut: string;
  /** Shown when the sign-out code cannot load (offline). */
  signOutFailed: string;
};

const ITEM =
  "flex min-h-11 w-full items-center gap-2.5 rounded-sm px-3 text-start text-sm font-semibold transition-colors duration-180 ease-out-soft hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60 motion-reduce:transition-none [&_svg]:size-4.5 [&_svg]:shrink-0";

/**
 * The signed-in person's menu: the avatar and first name open the account's
 * destinations and "Se déconnecter". A native disclosure (`<details data-menu>`), so it
 * works before the page is interactive; `ShellMenus` adds Escape, outside click,
 * closing on navigation and the sign-out click, which loads its code only then. `bar` is the desktop top bar's pill; `tile` is the last tile of
 * the organizer sidebar, opening upwards.
 */
export function AccountMenu({
  person,
  labels,
  variant,
  inConsole = false,
}: {
  person: AccountMenuPerson;
  labels: AccountMenuLabels;
  variant: "bar" | "tile";
  /** In the admin console: the menu leads back to the site instead of to the console. */
  inConsole?: boolean;
}) {
  type Item = { href: Href; label: string; icon: ReactNode; count?: number };
  const adminItems: Item[] =
    inConsole && labels.viewSite
      ? [{ href: "/", label: labels.viewSite, icon: <HouseIcon aria-hidden /> }]
      : person.admin && labels.administration
        ? [
            {
              href: "/admin",
              label: labels.administration,
              icon: <ShieldCheckIcon aria-hidden />,
              count: person.admin.pending,
            },
          ]
        : [];
  const organizerItems: Item[] = person.organizer
    ? [
        {
          href: "/organizer/events",
          label: labels.myEvents,
          icon: <CalendarDaysIcon aria-hidden />,
        },
        {
          href: "/organizer/events/new",
          label: labels.createEvent,
          icon: <PlusIcon aria-hidden />,
        },
      ]
    : [];
  const items: Item[] = [
    ...adminItems,
    ...organizerItems,
    { href: "/registrations", label: labels.myRegistrations, icon: <TicketIcon aria-hidden /> },
    ...(person.organizerRequest && labels.organizerRequest
      ? [
          {
            href: "/profile/organizer" as const,
            label: labels.organizerRequest,
            icon: <FileCheckIcon aria-hidden />,
          },
        ]
      : []),
    { href: "/profile", label: labels.settings, icon: <SettingsIcon aria-hidden /> },
  ];
  const hint = labels.accountHint && ` ${labels.accountHint}`;
  return (
    <details data-menu className={cn("group relative", variant === "bar" && "hidden lg:block")}>
      <summary
        role="button"
        className={cn(
          "flex cursor-pointer list-none items-center gap-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden",
          variant === "bar"
            ? "min-h-11 rounded-full bg-primary ps-1.5 pe-3.5 text-sm font-bold text-primary-foreground transition-transform duration-180 ease-out-soft hover:-translate-y-0.5 focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-97 motion-reduce:transition-none"
            : "w-full rounded-lg bg-card p-3.5 text-small font-bold",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "inline-flex shrink-0 items-center justify-center rounded-full font-display font-extrabold",
            variant === "bar"
              ? "size-8 bg-accent text-xs text-accent-foreground"
              : "size-9 bg-brand-sky text-xs text-foreground",
          )}
        >
          {person.initials || <UserIcon className="size-4" />}
        </span>
        <span
          className={cn(
            "flex flex-col truncate",
            variant === "bar" ? "max-w-32" : "min-w-0 flex-1 text-start",
          )}
        >
          <bdi className="truncate">{person.firstName}</bdi>
          {person.role && variant === "tile" ? (
            <span className="truncate text-xs font-medium text-muted-foreground">
              {person.role}
            </span>
          ) : null}
        </span>
        {hint ? <span className="sr-only">{hint}</span> : null}
        <ChevronDownIcon
          aria-hidden
          className={cn(
            "size-4 shrink-0 transition-transform duration-180 group-open:rotate-180 motion-reduce:transition-none",
            variant === "tile" && "rotate-180 group-open:rotate-0",
          )}
        />
      </summary>
      <div
        className={cn(
          "absolute z-40 rounded-lg bg-card p-2 shadow-popover",
          variant === "bar" ? "end-0 mt-2 w-60" : "inset-x-0 bottom-full mb-2",
        )}
      >
        <ul className="flex flex-col gap-0.5">
          {items.map((item) => (
            <li key={item.label}>
              <Link href={item.href} className={ITEM}>
                {item.icon}
                <span className="flex-1">{item.label}</span>
                {item.count ? (
                  <>
                    {" "}
                    <span className="min-w-9 rounded-full bg-accent px-1.75 py-px text-center text-xs font-bold text-accent-foreground">
                      {item.count}
                    </span>
                  </>
                ) : null}
              </Link>
            </li>
          ))}
          <li className="mt-1 border-t border-border pt-1">
            <button
              type="button"
              data-sign-out
              data-sign-out-error={labels.signOutFailed}
              className={ITEM}
            >
              <LogOutIcon aria-hidden className="rtl:-scale-x-100" />
              {labels.signOut}
            </button>
            <p role="alert" hidden className="px-3 pb-2 text-xs font-medium text-destructive" />
          </li>
        </ul>
      </div>
    </details>
  );
}
