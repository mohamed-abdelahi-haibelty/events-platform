import type { ReactNode } from "react";

import type { Href } from "@/lib/i18n/navigation";

/** One entry of a bottom bar, top bar or sidebar. `icon` is a decorative lucide icon. */
export type NavItem = {
  href: Href;
  label: string;
  icon: ReactNode;
  /** Items waiting there (a workspace sidebar shows it in a lime pill); none when 0. */
  count?: number | undefined;
  /** Some of the waiting items are due soon or late: the count turns orange, and this is read out. */
  urgent?: string | undefined;
  /** A short word in a pill instead of a count ("Activer", "En cours"). */
  pill?: { label: string; tone: "accent" | "warning" } | undefined;
  /**
   * Also current on the pages below it (an event under "Mes événements"), except those
   * listed (the create page, which has its own item).
   */
  section?: boolean;
  sectionExcept?: readonly string[];
  /** Other pages it stands for (the workspace's settings under "Mes événements"). */
  sectionAlso?: readonly string[];
};
