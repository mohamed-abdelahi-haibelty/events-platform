import { MainContent } from "@/components/shell/main-content";
import { ParticipantBottomBar } from "@/components/shell/participant-bottom-bar";
import { SiteHeader } from "@/components/shell/site-header";

/** The participant's own area: same header and bottom bar as the public pages. */
export default function AccountLayout({ children }: LayoutProps<"/[locale]">) {
  return (
    <>
      <SiteHeader />
      <MainContent className="pb-25 lg:pb-8">{children}</MainContent>
      <ParticipantBottomBar />
    </>
  );
}
