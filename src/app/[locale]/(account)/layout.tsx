import { PrivateDocument } from "@/components/shell/private-document";
import { Suspense } from "react";

import { DeveloperCredit } from "@/components/shell/developer-credit";
import { AreaGuard } from "@/components/shell/area-guard";
import { LoadingRegion, TextTileSkeleton } from "@/components/shell/skeletons";
import { MainContent } from "@/components/shell/main-content";
import { ParticipantBottomBar } from "@/components/shell/participant-bottom-bar";
import { SiteHeader } from "@/components/shell/site-header";
import { AccountBell } from "@/features/notifications/components/account-bell";

/** The participant's own area: same header and bottom bar as the public pages. */
export { generatePrivateViewport as generateViewport } from "@/lib/private-viewport";
export const instant = false;

export default function AccountLayout({ children }: LayoutProps<"/[locale]">) {
  return (
    <>
      <SiteHeader
        bell={
          <Suspense fallback={null}>
            <AccountBell />
          </Suspense>
        }
      />
      <MainContent>
        <Suspense
          fallback={
            <LoadingRegion>
              <TextTileSkeleton />
            </LoadingRegion>
          }
        >
          <AreaGuard>
            <PrivateDocument />
            {children}
          </AreaGuard>
        </Suspense>
      </MainContent>
      <div className="pb-25 lg:pb-8">
        <DeveloperCredit />
      </div>
      <ParticipantBottomBar />
    </>
  );
}
