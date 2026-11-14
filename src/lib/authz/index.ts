import "server-only";
import { headers } from "next/headers";
import { cache } from "react";
import { z } from "zod";
import { organizerAccess, eventAccess } from "./scopes";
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

/** Approved ownership is required even for an administrator acting as an owner. */
export async function requireOrganizerAccess(organizerId: string) {
  const actor = await requireUser();
  if (!actor.ok) return actor;
  if (!z.uuid().safeParse(organizerId).success) return fail("FORBIDDEN");
  const { db } = await import("@/db");
  return organizerAccess(db, actor.value, organizerId);
}
/** Staff/scanning grants remain closed until their schema and policy exist. */
export async function requireEventAccess(
  eventId: string,
  capability: "manage" | "scan" | "check_in",
) {
  const actor = await requireUser();
  if (!actor.ok) return actor;
  if (capability !== "manage" || !z.uuid().safeParse(eventId).success) return fail("FORBIDDEN");
  const { db } = await import("@/db");
  return eventAccess(db, actor.value, eventId);
}
