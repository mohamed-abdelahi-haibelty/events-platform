"use server";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { refresh, updateTag } from "next/cache";
import { cookies, headers } from "next/headers";
import { LOCALE_COOKIE_MAX_AGE_SECONDS } from "@/lib/i18n/routing";
import { user } from "@/db/schema/auth";
import { cities, domains } from "@/db/schema/taxonomy";
import { userInterests } from "@/db/schema/user-interests";
import { trackServer } from "@/lib/analytics/server";
import { readerTag } from "@/lib/cache/tags";
import { requireUser } from "@/lib/authz";
import { createSafeAction } from "@/lib/safe-action";
import { fail, ok } from "@/lib/errors/result";
import { preferencesSchema, interestsSchema, profileSchema } from "./schemas";
import { dropQueuedReminders } from "@/lib/email/reminder-cleanup";

export const saveProfileAction = createSafeAction({
  name: "profile.save",
  schema: profileSchema,
  guard: requireUser,
  async handler(input, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    const { db } = await import("@/db");
    const result = await db.transaction(async (tx) => {
      const [current] = await tx
        .select({ completed: user.profileCompletedAt })
        .from(user)
        .where(eq(user.id, userId))
        .limit(1)
        .for("update");
      if (!current) return fail("UNAUTHENTICATED");
      const [city] = await tx
        .select({ id: cities.id })
        .from(cities)
        .where(
          and(eq(cities.id, input.cityId), eq(cities.isActive, true), isNull(cities.mergedIntoId)),
        )
        .limit(1)
        .for("share");
      if (!city) return fail("VALIDATION_FAILED");
      await tx
        .update(user)
        .set({
          ...input,
          name: `${input.firstName} ${input.lastName}`,
          profileCompletedAt: current.completed ?? new Date(),
        })
        .where(eq(user.id, userId));
      return ok({ firstCompletion: !current.completed });
    });
    if (result.ok) {
      if (result.value.firstCompletion)
        trackServer((await headers()).get("dnt"), "profile_completed", {});
      refresh();
    }
    return result;
  },
});

export const saveInterestsAction = createSafeAction({
  name: "profile.saveInterests",
  schema: interestsSchema,
  guard: requireUser,
  async handler({ domainIds }, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    const { db } = await import("@/db");
    const result = await db.transaction(async (tx) => {
      // Serialize replacements, including an empty set: locking interests alone cannot do that.
      const [current] = await tx
        .select({ id: user.id })
        .from(user)
        .where(eq(user.id, userId))
        .limit(1)
        .for("update");
      if (!current) return fail("UNAUTHENTICATED");
      if (domainIds.length) {
        const selected = await tx
          .select({ id: domains.id })
          .from(domains)
          .where(
            and(
              inArray(domains.id, domainIds),
              eq(domains.isActive, true),
              isNull(domains.mergedIntoId),
            ),
          )
          .limit(domainIds.length)
          .for("share");
        if (selected.length !== domainIds.length) return fail("VALIDATION_FAILED");
      }
      await tx.delete(userInterests).where(eq(userInterests.userId, userId));
      if (domainIds.length)
        await tx.insert(userInterests).values(domainIds.map((domainId) => ({ userId, domainId })));
      return ok({ count: domainIds.length });
    });
    if (result.ok) {
      trackServer((await headers()).get("dnt"), "interests_saved", { count: result.value.count });
      // "For you" pages the browser kept would otherwise still show the old interests.
      updateTag(readerTag(userId));
      refresh();
    }
    return result;
  },
});

export const savePreferencesAction = createSafeAction({
  name: "profile.savePreferences",
  schema: preferencesSchema,
  guard: requireUser,
  async handler(input, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    const { db } = await import("@/db");
    await db.transaction(async (tx) => {
      await tx.update(user).set(input).where(eq(user.id, userId));
      // Turning reminders off also removes the ones queued and not sent yet.
      if (!input.remindersEnabled) await dropQueuedReminders(tx, { userId });
    });
    (await cookies()).set("NEXT_LOCALE", input.locale, {
      path: "/",
      sameSite: "lax",
      maxAge: LOCALE_COOKIE_MAX_AGE_SECONDS,
    });
    refresh();
    return ok({ locale: input.locale });
  },
});
