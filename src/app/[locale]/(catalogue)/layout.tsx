import { PublicShell } from "@/components/shell/public-shell";

/**
 * Home and calendar: the same public shell, deliberately without a route loading
 * state. Their event data renders per request (from cached reads) and must arrive in
 * the HTML itself, because streamed content behind a Suspense boundary is revealed by
 * a script and would stay hidden without JavaScript.
 */
export default function CatalogueLayout({ children }: LayoutProps<"/[locale]">) {
  return <PublicShell>{children}</PublicShell>;
}
