import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import type * as React from "react";
import { Suspense } from "react";
import { connection } from "next/server";
import { z } from "zod";

import { PageHeader } from "@/components/page-header";
import { MainContent } from "@/components/shell/main-content";
import { WorkspacePlaceholder } from "@/components/shell/workspace-placeholder";
import {
  PageHeaderSkeleton,
  SignInRequiredSkeleton,
  TextTileSkeleton,
  LoadingRegion,
} from "@/components/shell/skeletons";
import { Card } from "@/components/ui/card";
import { serverEnv } from "@/lib/env";

export const metadata: Metadata = {
  title: "Skeletons",
  robots: { index: false, follow: false },
};

function Pair({
  name,
  skeleton,
  content,
}: {
  name: string;
  skeleton: React.ReactNode;
  content: React.ReactNode;
}) {
  return (
    <section data-pair={name} className="flex flex-col gap-gutter">
      <h2 className="text-h2">{name}</h2>
      <div data-role="skeleton" className="flex flex-col gap-gutter md:gap-4">
        {skeleton}
      </div>
      <div data-role="content" className="flex flex-col gap-gutter md:gap-4">
        {content}
      </div>
    </section>
  );
}

/**
 * Each loading skeleton above the content it stands for, at the same width, so an
 * end-to-end test can check that the content takes the skeleton's place exactly.
 * Not available in production.
 */
export default async function SkeletonsPage({
  searchParams,
}: PageProps<"/[locale]/dev/skeletons">) {
  if (serverEnv.APP_ENV === "production") notFound();
  const tNavigation = await getTranslations("navigation");
  const tPrivacy = await getTranslations("pages.privacy");
  const tSignIn = await getTranslations("auth");

  return (
    <MainContent className="gap-8 py-6 md:gap-8">
      <h1 className="text-h1">Skeletons</h1>
      <Suspense
        fallback={
          <LoadingRegion>
            <TextTileSkeleton />
          </LoadingRegion>
        }
      >
        <SlowExample searchParams={searchParams} />
      </Suspense>
      <Pair
        name="sign-in-required"
        skeleton={
          <>
            <PageHeaderSkeleton />
            <SignInRequiredSkeleton />
          </>
        }
        content={
          <>
            <PageHeader title={tNavigation("registrations")} />
            <WorkspacePlaceholder message={tSignIn("ready")} />
          </>
        }
      />
      <Pair
        name="text-page"
        skeleton={
          <>
            <PageHeaderSkeleton />
            <TextTileSkeleton />
          </>
        }
        content={
          <>
            <PageHeader title={tPrivacy("title")} />
            <Card>
              <p className="text-body">{tPrivacy("body")}</p>
            </Card>
          </>
        }
      />
    </MainContent>
  );
}

/** A bounded slow response for exercising streaming, without a new public route. */
async function SlowExample({
  searchParams,
}: Pick<PageProps<"/[locale]/dev/skeletons">, "searchParams">) {
  await connection();
  const query = z.object({ slow: z.literal("1").optional() }).safeParse(await searchParams);
  if (query.success && query.data.slow === "1") {
    await new Promise((resolve) => setTimeout(resolve, 1800));
  }
  return <Card data-loaded="true">Contenu chargé</Card>;
}
