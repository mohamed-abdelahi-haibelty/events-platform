import { Suspense } from "react";

import { AccountSidebar } from "@/components/shell/account-sidebar";

/**
 * The account pages (registrations, profile, interests, reminders, data): from `lg`,
 * the 260 px account sidebar on the start side of the content.
 */
export default function MyAccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-gutter md:gap-4 lg:flex-row lg:items-start">
      <Suspense fallback={<div aria-hidden className="hidden w-65 shrink-0 lg:block" />}>
        <AccountSidebar />
      </Suspense>
      <div className="flex min-w-0 flex-1 flex-col gap-gutter md:gap-4">{children}</div>
    </div>
  );
}
