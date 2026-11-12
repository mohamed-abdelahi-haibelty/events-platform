import { EmptyState } from "@/components/empty-state";

import { SIGN_IN_REQUIRED_MIN_HEIGHT } from "./skeletons";

/**
 * Shown in the signed-in areas until sign-in exists; the area guards replace it.
 * The page passes the translated `signInRequired.message`.
 */
export function SignInRequired({ message }: { message: string }) {
  return <EmptyState message={message} className={SIGN_IN_REQUIRED_MIN_HEIGHT} />;
}
