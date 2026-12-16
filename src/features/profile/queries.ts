import "server-only";
import { cache } from "react";
import { asc, eq, sql } from "drizzle-orm";
import { user } from "@/db/schema/auth";
import { organizers } from "@/db/schema/organizers";
import { cities } from "@/db/schema/taxonomy";
import { userInterests } from "@/db/schema/user-interests";
import { getSession, requireUser } from "@/lib/authz";
import { localizedName } from "@/features/taxonomy/lib/names";
import { initialsOf } from "./lib/initials";
import { AppError } from "@/lib/errors/app-error";
import { TAXONOMY, type Locale } from "@/lib/config";
import { redirect } from "@/lib/i18n/navigation";

/** Private request-time reads. Never put these functions in a shared cache. */
export async function getOwnProfile() {
  const actor = await requireUser();
  if (!actor.ok) throw new AppError(actor.code);
  const { db } = await import("@/db");
  const [profile] = await db
    .select({
      firstName: user.firstName,
      lastName: user.lastName,
      birthDate: user.birthDate,
      phone: user.phone,
      email: user.email,
      cityId: user.cityId,
      locale: user.locale,
      remindersEnabled: user.remindersEnabled,
      profileCompletedAt: user.profileCompletedAt,
    })
    .from(user)
    .where(eq(user.id, actor.value.userId))
    .limit(1);
  return profile ?? null;
}
/**
 * The signed-in person as the shell shows them (top bar, account menu, sidebars and the
 * phone bar), or null when signed out. `organizer` is true for an approved organizer:
 * the shell then offers their events. `organizerRequest` is the state of an application
 * that is not approved (pending, rejected, suspended): the shell links to its page. An anonymous request returns before importing the
 * database. Memoised for one request (several shell parts read it).
 */
export const getAccountSummary = cache(async (locale: Locale) => {
  const actor = await getSession();
  if (!actor.ok) return null;
  const { db } = await import("@/db");
  const [row] = await db
    .select({
      firstName: user.firstName,
      lastName: user.lastName,
      name: user.name,
      citySlug: cities.slug,
      cityFr: cities.nameFr,
      cityAr: cities.nameAr,
      cityEn: cities.nameEn,
      organizerStatus: organizers.status,
      role: user.role,
    })
    .from(user)
    .leftJoin(cities, sql`${cities.id}::text = ${user.cityId}`)
    .leftJoin(organizers, eq(organizers.ownerUserId, user.id))
    .where(eq(user.id, actor.value.userId))
    .limit(1);
  if (!row) return null;
  const fullName = [row.firstName, row.lastName].filter(Boolean).join(" ") || row.name;
  return {
    firstName: row.firstName?.trim() || fullName,
    fullName,
    initials: initialsOf(row),
    city:
      row.citySlug === null
        ? null
        : localizedName(
            {
              slug: row.citySlug,
              names: { fr: row.cityFr ?? "", ar: row.cityAr ?? "", en: row.cityEn ?? "" },
            },
            locale,
          ),
    organizer: row.organizerStatus === "approved",
    /** A platform administrator: the shell offers the console. */
    admin: row.role === "admin",
    organizerRequest:
      row.organizerStatus === null || row.organizerStatus === "approved"
        ? null
        : row.organizerStatus,
  };
});
export type AccountSummary = NonNullable<Awaited<ReturnType<typeof getAccountSummary>>>;

export async function listOwnInterests() {
  const actor = await requireUser();
  if (!actor.ok) throw new AppError(actor.code);
  const { db } = await import("@/db");
  const rows = await db
    .select({ domainId: userInterests.domainId })
    .from(userInterests)
    .where(eq(userInterests.userId, actor.value.userId))
    .orderBy(asc(userInterests.domainId))
    .limit(TAXONOMY.maxEntriesPerList);
  return rows.map((row) => row.domainId);
}

/** Call before offering registration; preserves the original same-origin destination. */
export async function requireCompletedProfile(next: string, locale: Locale) {
  const actor = await requireUser();
  if (!actor.ok) {
    if (actor.code === "UNAUTHENTICATED")
      redirect({ locale, href: { pathname: "/sign-in", query: { next } } });
    throw new AppError(actor.code);
  }
  const profile = await getOwnProfile();
  if (!profile?.profileCompletedAt)
    redirect({ locale, href: { pathname: "/welcome", query: { next } } });
  return profile;
}
