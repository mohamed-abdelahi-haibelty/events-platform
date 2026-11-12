import { MainContent } from "@/components/shell/main-content";
import { ParticipantBottomBar } from "@/components/shell/participant-bottom-bar";
import { SiteFooter } from "@/components/shell/site-footer";
import { SiteHeader } from "@/components/shell/site-header";

/** Public pages: header (top bar on desktop), content, footer, and the mobile bottom bar. */
export default function PublicLayout({ children }: LayoutProps<"/[locale]">) {
  return (
    <>
      <SiteHeader />
      <MainContent>{children}</MainContent>
      <SiteFooter />
      <ParticipantBottomBar />
    </>
  );
}
