import { cn } from "@/lib/utils";

import { NavLink } from "./nav-link";
import type { NavItem } from "./nav-items";

type BottomBarProps = {
  label: string;
  items: readonly NavItem[];
  className?: string;
  /** Marks the approved organizer's bar, which hides the participant bar. */
  organizerBar?: boolean;
};

/**
 * The floating ink bar of the mobile screens: 12px from the edges, 68px, radius 24,
 * three or four labelled items, the current one (or its section) in a lime pill. Hidden from `lg`, where the
 * top bar or the sidebar takes over. Content above it needs 100px of bottom padding.
 */
export function BottomBar({ label, items, className, organizerBar }: BottomBarProps) {
  return (
    <nav
      aria-label={label}
      data-organizer-bar={organizerBar || undefined}
      className={cn(
        "fixed inset-x-3 bottom-[max(--spacing(3),env(safe-area-inset-bottom))] z-40 animate-nav-in lg:hidden",
        className,
      )}
    >
      <ul className="flex h-17 items-center rounded-xl bg-primary px-1.5">
        {items.map((item) => (
          <li key={item.label} className="min-w-0 flex-auto">
            <NavLink
              href={item.href}
              section={item.section ?? false}
              sectionExcept={item.sectionExcept}
              sectionAlso={item.sectionAlso}
              className="group flex min-h-12 flex-col items-center justify-center gap-0.75 rounded-md text-caption font-semibold whitespace-nowrap text-on-primary-muted transition-transform duration-180 ease-out-soft focus-visible:ring-2 focus-visible:ring-primary-foreground focus-visible:outline-none active:scale-97 aria-[current=page]:text-primary-foreground aria-[current=true]:text-primary-foreground motion-reduce:transition-none"
            >
              <span className="inline-flex rounded-full px-4 py-1.25 group-aria-[current=page]:bg-accent group-aria-[current=page]:text-accent-foreground group-aria-[current=true]:bg-accent group-aria-[current=true]:text-accent-foreground [&_svg]:size-5 [&_svg]:stroke-[2.2]">
                {item.icon}
              </span>
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
