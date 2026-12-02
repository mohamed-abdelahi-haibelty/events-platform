import type { ReactNode } from "react";

import type { Href } from "@/lib/i18n/navigation";

/** One entry of a bottom bar, top bar or sidebar. `icon` is a decorative lucide icon. */
export type NavItem = {
  href: Href;
  label: string;
  icon: ReactNode;
  /** Items waiting there (a workspace sidebar shows it in a lime pill); none when 0. */
  count?: number | undefined;
};
