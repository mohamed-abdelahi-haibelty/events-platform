import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { serverEnv } from "@/lib/env";

import { SECRET_ERROR_DETAIL } from "./secret-detail";

export const metadata: Metadata = {
  title: "Error boundary",
  robots: { index: false, follow: false },
};

async function FailingPart(): Promise<never> {
  await connection();
  throw new Error(SECRET_ERROR_DETAIL);
}

/**
 * A page that fails while rendering on the server, to exercise the error boundary.
 * Not available in production.
 */
export default function ErrorBoundaryPage() {
  if (serverEnv.APP_ENV === "production") notFound();
  return (
    <Suspense>
      <FailingPart />
    </Suspense>
  );
}
