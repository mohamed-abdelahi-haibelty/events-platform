"use client";

import { useRouter } from "@/lib/i18n/navigation";

import type { OptionOutcome } from "../lib/queue-link";

/** Shows the request's new state with the outcome on top, keeping the way back to the list. */
export function useOptionOutcome(requestId: string, listQuery: Readonly<Record<string, string>>) {
  const router = useRouter();
  return (done: OptionOutcome) => {
    router.replace({
      pathname: "/admin/options/[id]",
      params: { id: requestId },
      query: { ...listQuery, done },
    });
    // The same outcome twice leaves the address as it is.
    router.refresh();
  };
}
