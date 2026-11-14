import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { MediaMessagesProvider } from "@/components/media/media-messages-provider";
import { PageHeader } from "@/components/page-header";
import { MainContent } from "@/components/shell/main-content";
import { serverEnv } from "@/lib/env";

import { MediaDemo } from "./_components/media-demo";

export const metadata: Metadata = {
  title: "Media",
  robots: { index: false, follow: false },
};

/**
 * Reference for the image uploader: pick or photograph, resize, upload, replace,
 * remove, then server verification of the public ID. Sign in first (uploads are
 * signed for signed-in users only). Not available in production.
 */
export default async function MediaDemoPage({ params }: PageProps<"/[locale]/dev/media">) {
  if (serverEnv.APP_ENV === "production") notFound();
  const { locale } = await params;
  return (
    <MainContent className="max-w-lg gap-4 py-6">
      <PageHeader title="Media" />
      <MediaMessagesProvider>
        <MediaDemo locale={locale} />
      </MediaMessagesProvider>
    </MainContent>
  );
}
