import type { ReactNode } from "react";

import { DeveloperCredit } from "./developer-credit";
import { MainContent } from "./main-content";
import { ParticipantBottomBar } from "./participant-bottom-bar";
import { SiteHeader } from "./site-header";

/** Public pages: header (top bar on desktop), content, credit and the mobile bottom bar. */
export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <>
      <SiteHeader />
      <MainContent>{children}</MainContent>
      <div className="pb-25 lg:pb-8">
        <DeveloperCredit />
      </div>
      <ParticipantBottomBar />
    </>
  );
}
