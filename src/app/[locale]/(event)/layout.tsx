import { PublicShell } from "@/components/shell/public-shell";

/**
 * The event page: the public shell without the mobile bottom bar, whose place the
 * page's sticky action bar takes. Like the catalogue, no route loading state: the
 * page renders per request from cached reads, complete in the HTML.
 */
export default function EventLayout({ children }: LayoutProps<"/[locale]">) {
  return <PublicShell bottomBar={false}>{children}</PublicShell>;
}
