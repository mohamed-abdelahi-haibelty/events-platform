import "server-only";
import { asc, eq } from "drizzle-orm";
import { user } from "@/db/schema/auth";
import { userInterests } from "@/db/schema/user-interests";
import { requireUser } from "@/lib/authz";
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
