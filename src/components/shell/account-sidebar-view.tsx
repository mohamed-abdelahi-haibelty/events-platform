import type { ReactNode } from "react";

import { NavLink } from "./nav-link";
import type { NavItem } from "./nav-items";

/**
 * The account pages' 260 px start-side sidebar (desktop): an ink profile tile, then a
 * white tile with the account navigation, the current page in ink.
 */
export function AccountSidebarView({
  person,
  label,
  items,
}: {
  person: { fullName: string; initials: string; detail: string } | null;
  label: string;
  items: readonly NavItem[];
}) {
  return (
    <aside className="hidden w-65 shrink-0 flex-col gap-3 lg:flex">
      {person ? (
        <div className="flex items-center gap-3 rounded-lg bg-primary p-4.5 text-primary-foreground">
          <span
            aria-hidden
            className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-accent font-display font-extrabold text-accent-foreground"
          >
            {person.initials}
          </span>
          <div className="flex min-w-0 flex-col">
            <p className="truncate font-display text-base leading-[1.1] font-extrabold tracking-[-0.02em]">
              <bdi>{person.fullName}</bdi>
            </p>
            <p className="truncate text-xs font-medium text-on-primary-muted">{person.detail}</p>
          </div>
        </div>
      ) : null}
      <nav aria-label={label} className="rounded-lg bg-card p-2">
        <ul className="flex flex-col gap-0.5">
          {items.map((item) => (
            <li key={String(item.href)}>
              <NavLink
                href={item.href}
                section={item.section ?? false}
                sectionExcept={item.sectionExcept}
                className="flex min-h-11 items-center gap-2.5 rounded-sm px-3 text-sm font-semibold transition-colors duration-180 ease-out-soft hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground aria-[current=true]:bg-primary aria-[current=true]:text-primary-foreground motion-reduce:transition-none [&_svg]:size-4.5 [&_svg]:shrink-0 [&_svg]:stroke-[2.2]"
              >
                {item.icon as ReactNode}
                <span className="flex-1">{item.label}</span>
                {item.count ? (
                  <>
                    {" "}
                    <span className="min-w-9 rounded-full bg-accent px-1.75 py-px text-center text-xs font-bold text-accent-foreground">
                      {item.count}
                    </span>
                  </>
                ) : null}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </aside>
  );
}
