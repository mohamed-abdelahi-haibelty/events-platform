import { DeveloperCredit } from "@/components/shell/developer-credit";
import { MainContent } from "@/components/shell/main-content";
import { ParticipantBottomBar } from "@/components/shell/participant-bottom-bar";
import { SiteHeader } from "@/components/shell/site-header";

/** Public pages: header (top bar on desktop), content, and the mobile bottom bar. */
export default function PublicLayout({ children }: LayoutProps<"/[locale]">) {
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
