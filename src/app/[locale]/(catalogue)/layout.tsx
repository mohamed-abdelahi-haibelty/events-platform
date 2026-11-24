import { PublicShell } from "@/components/shell/public-shell";

/**
 * Home, calendar and the install guide: the same public shell, deliberately without a
 * route loading state. Their content must arrive in the HTML itself, because streamed
 * content behind a Suspense boundary is revealed by a script (throttled by React, so the
 * page's LCP waits for it) and would stay hidden without JavaScript.
 */
export default function CatalogueLayout({ children }: LayoutProps<"/[locale]">) {
  return <PublicShell>{children}</PublicShell>;
}
