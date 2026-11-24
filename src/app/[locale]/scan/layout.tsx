import { PrivateDocument } from "@/components/shell/private-document";
import { Suspense } from "react";
import { AreaGuard } from "@/components/shell/area-guard";
import { LoadingRegion, TextTileSkeleton } from "@/components/shell/skeletons";

import { MainContent } from "@/components/shell/main-content";

/** Full-screen scanner workspace with its own navigation. */
export { generatePrivateViewport as generateViewport } from "@/lib/private-viewport";
export const instant = false;

export default async function ScanLayout({ children }: LayoutProps<"/[locale]/scan">) {
  return (
    <MainContent className="pt-3.5 pb-8">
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
  );
}
