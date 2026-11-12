import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/page-header";
import { Toaster } from "@/components/ui/sonner";
import { serverEnv } from "@/lib/env";
import { arabic } from "@/lib/fonts/arabic";

import { Controls } from "./_components/controls";
import { DirectionPreview } from "./_components/direction-preview";
import { Foundations } from "./_components/foundations";
import { Patterns } from "./_components/patterns";

export const metadata: Metadata = {
  title: "Design system",
  robots: { index: false, follow: false },
};

/**
 * Living reference of the design system: every token and component, with a direction
 * toggle. Not available in production.
 */
export default function DesignSystemPage() {
  if (serverEnv.APP_ENV === "production") notFound();

  return (
    <main className="mx-auto flex w-full max-w-content flex-col gap-8 px-gutter py-6 md:px-4">
      <PageHeader title="Design system" />
      <DirectionPreview arabicFontClass={arabic.variable}>
        <Foundations />
        <Controls />
        <Patterns />
      </DirectionPreview>
      <Toaster />
    </main>
  );
}
