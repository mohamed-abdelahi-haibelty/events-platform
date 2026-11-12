"use client";

import { ErrorView } from "@/components/shell/error-view";
import { MAIN_CONTENT_ID } from "@/components/shell/main-content-id";

/** Last boundary inside the root layout: catches errors thrown by an area's layout. */
export default function LocaleError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <main
      id={MAIN_CONTENT_ID}
      tabIndex={-1}
      className="mx-auto w-full max-w-content px-gutter py-6 outline-none md:px-4"
    >
      <ErrorView error={error} retry={retry} />
    </main>
  );
}
