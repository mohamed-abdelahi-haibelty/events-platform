import "server-only";
import { headers } from "next/headers";
import { cache } from "react";
import { fail } from "@/lib/errors/result";
import { adminAccess, readSession } from "./session";

/** Request-only memoisation. An anonymous request never imports the database. */
export const getSession = cache(async () => {
  const requestHeaders = await headers();
  if (!/(?:^|;\s*)(?:__Host-)?hec\.session_token=/.test(requestHeaders.get("cookie") ?? ""))
    return fail("UNAUTHENTICATED");
  const [{ auth }, { db }] = await Promise.all([import("@/lib/auth/server"), import("@/db")]);
  return readSession(auth, db, requestHeaders);
});
export const requireUser = getSession;
export async function requireAdmin() {
  const result = await getSession();
  return result.ok ? adminAccess(result.value) : result;
}

/** TODO: enable only after organizer ownership/status checks are implemented. */
export async function requireOrganizerAccess() {
  return fail("FORBIDDEN");
}
/** TODO: enable only after per-event staff grants are implemented. */
export async function requireEventAccess() {
  return fail("FORBIDDEN");
}
