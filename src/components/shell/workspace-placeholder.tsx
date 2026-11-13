import { EmptyState } from "@/components/empty-state";

import { SIGN_IN_REQUIRED_MIN_HEIGHT } from "./skeletons";

/**
 * Empty workspace placeholder, rendered only after the area guard succeeds.
 * The page passes the translated `auth.ready`.
 */
export function WorkspacePlaceholder({ message }: { message: string }) {
  return <EmptyState message={message} className={SIGN_IN_REQUIRED_MIN_HEIGHT} />;
}
