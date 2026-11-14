import type { ReactNode } from "react";

import { DeveloperCredit } from "./developer-credit";
import { MainContent } from "./main-content";
import { ParticipantBottomBar } from "./participant-bottom-bar";
import { SiteHeader } from "./site-header";

/**
 * Public pages: header (top bar on desktop), content, credit and the mobile bottom bar.
 * Pages with their own sticky action bar (the event page) leave the bottom bar out.
 */
export function PublicShell({
  children,
  bottomBar = true,
}: {
  children: ReactNode;
  bottomBar?: boolean;
}) {
  return (
    <>
      <SiteHeader />
      <MainContent>{children}</MainContent>
      <div className={bottomBar ? "pb-25 lg:pb-8" : "pb-36 lg:pb-8"}>
        <DeveloperCredit />
      </div>
      {bottomBar ? <ParticipantBottomBar /> : null}
    </>
  );
}
