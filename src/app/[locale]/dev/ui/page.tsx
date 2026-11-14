import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { LanguageSwitcher } from "@/components/language-switcher";
import { PageHeader } from "@/components/page-header";
import { MainContent } from "@/components/shell/main-content";
import { serverEnv } from "@/lib/env";

import { Controls } from "./_components/controls";
import { Foundations } from "./_components/foundations";
import { Patterns } from "./_components/patterns";
import { LoadingPatterns } from "./_components/loading-patterns";

export const metadata: Metadata = {
  title: "Design system",
  robots: { index: false, follow: false },
};

/**
 * Living reference of the design system: every token and component, in the page's
 * locale and direction (`/fr/dev/ui`, `/ar/dev/ui`). Not available in production.
 */
export default function DesignSystemPage() {
  if (serverEnv.APP_ENV === "production") notFound();

  return (
    <MainContent className="gap-8 py-6 md:gap-8">
      <PageHeader title="Design system" action={<LanguageSwitcher />} />
      <Foundations />
      <LoadingPatterns />
      <Controls />
      <Patterns />
    </MainContent>
  );
}
