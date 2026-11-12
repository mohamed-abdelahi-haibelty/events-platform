"use client";

import { ErrorView } from "@/components/shell/error-view";

/** Keeps the area's layout; shows a translated message and a retry. */
export default function AreaError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorView error={error} retry={retry} />;
}
