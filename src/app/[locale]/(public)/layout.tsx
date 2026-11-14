import { PublicShell } from "@/components/shell/public-shell";

/** Static public pages (about, contact, legal), with a route loading state. */
export default function PublicLayout({ children }: LayoutProps<"/[locale]">) {
  return <PublicShell>{children}</PublicShell>;
}
