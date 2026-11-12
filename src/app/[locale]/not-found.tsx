import { MainContent } from "@/components/shell/main-content";
import { NotFoundView } from "@/components/shell/not-found-view";

/** For `notFound()` outside the public area (workspaces, development pages). */
export default function LocaleNotFound() {
  return (
    <MainContent className="py-6">
      <NotFoundView />
    </MainContent>
  );
}
