import type { ReactNode } from "react";

import type { Href } from "@/lib/i18n/navigation";

/** One entry of a bottom bar, top bar or sidebar. `icon` is a decorative lucide icon. */
export type NavItem = {
  href: Href;
  label: string;
  icon: ReactNode;
};
