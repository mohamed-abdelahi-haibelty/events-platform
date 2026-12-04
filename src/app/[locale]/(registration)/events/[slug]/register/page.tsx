import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { z } from "zod";

import { EmptyState } from "@/components/empty-state";
import { buttonVariants } from "@/components/ui/button-variants";
import { eventCanonicalUrl } from "@/features/events/calendar-entry";
import { EventCtaRegion } from "@/features/events/components/event-page/event-cta-region";
import { ctaContact, getEventCta } from "@/features/events/lib/event-cta";
import { shareTargets } from "@/features/events/lib/share";
import { placesLeftHint } from "@/features/events/lib/places-left";
import { getPublishedEventBySlug, getRegisteredCount } from "@/features/events/queries";
import { saveProfileAction } from "@/features/profile/actions";
import { getProfileLabels } from "@/features/profile/components/form-labels";
import { ProfileForm } from "@/features/profile/components/profile-form";
import { getOwnProfile } from "@/features/profile/queries";
import { registerAction } from "@/features/registrations/actions";
import { RegistrationForm } from "@/features/registrations/components/registration-form";
import { RegistrationHeader } from "@/features/registrations/components/registration-header";
import { RegistrationMessagesProvider } from "@/features/registrations/components/registration-messages-provider";
import { InstallOffer } from "@/features/install/components/install-offer";
import { getInstallLabels } from "@/features/install/lib/labels";
import { RegistrationSuccess } from "@/features/registrations/components/registration-success";
import { AutomaticPushOffer } from "@/features/notifications/components/automatic-push-offer";
import { SharedDetails, type DetailRow } from "@/features/registrations/components/shared-details";
import { buildConsentFieldList } from "@/features/registrations/lib/consent-fields";
import { activeQuestions, toShownQuestions } from "@/features/registrations/lib/questions";
import { registrationScreen } from "@/features/registrations/lib/screen";
import { getOwnRegistration, getRegistrationQuestions } from "@/features/registrations/queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import { listCities } from "@/features/taxonomy/queries";
import { requireUser } from "@/lib/authz";
import { APP_NAME, PRIVACY_POLICY_VERSION, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { getPathname, Link, redirect } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("registration");
  return { title: t("title"), robots: { index: false, follow: false } };
}

const slugSchema = z.string().trim().min(1).max(200);

/**
 * Registering for an event: per request, for the signed-in person only. Signed out →
 * sign-in and back; already registered → the card; not open → the event's state;
 * profile gaps → completed here first; otherwise the one-screen form.
 */
export default async function RegistrationPage({
  params,
}: PageProps<"/[locale]/events/[slug]/register">) {
  const locale: Locale = await getLocale();
  const parsed = slugSchema.safeParse((await params).slug);
  const event = parsed.success ? await getPublishedEventBySlug(parsed.data, locale) : null;
  if (!event) notFound();
  await connection();
  const slug = event.slug;
  const here = getPathname({
    locale,
    href: { pathname: "/events/[slug]/register", params: { slug } },
  });

  const actor = await requireUser();
  if (!actor.ok) {
    if (actor.code === "UNAUTHENTICATED")
      redirect({ locale, href: { pathname: "/sign-in", query: { next: here } } });
    const tErrors = await getTranslations("errors");
    return <EmptyState message={tErrors(actor.code)} />;
  }

  const [existing, count, questions, profile, cities] = await Promise.all([
    getOwnRegistration(event.id),
    getRegisteredCount(event.id),
    getRegistrationQuestions(event.id),
    getOwnProfile(),
    listCities(true),
  ]);
  const t = await getTranslations("registration");
  const tEvent = await getTranslations("eventPage");
  const now = new Date();
  // The live count (short cache), not the page's copy: "full" must be current here.
  const cta = getEventCta(
    {
      ...event,
      registeredCount: count ?? event.registeredCount,
      contact: ctaContact(event, event.organizer),
    },
    now,
  );
  const screen = registrationScreen({
    registered: existing ? { at: existing.createdAt } : null,
    open: cta.kind === "register",
    profile,
    questions,
    now,
  });
  if (screen.kind === "registered" && existing)
    redirect({
      locale,
      href: { pathname: "/cards/[cardToken]", params: { cardToken: existing.cardToken } },
    });

  const format = getAppFormatter({ locale, timeZone: event.timezone });
  const placesLeft = count === null ? null : placesLeftHint(event.capacity, count);
  const cityName = (id: string | null) => {
    const city = cities.find((entry) => entry.id === id);
    return city ? localizedName(city, locale) : null;
  };
  const backLink = (
    <Link
      href={{ pathname: "/events/[slug]", params: { slug } }}
      className={buttonVariants({ variant: "secondary", width: "full" })}
    >
      {t("back")}
    </Link>
  );
  const frame = (
    children: ReactNode,
    desktop: { heading?: string; intro?: string; note?: string } = {},
  ) => (
    <RegistrationHeader
      slug={slug}
      title={event.translation.title}
      titleLocale={event.translation.locale}
      when={[format.dateTime(event.startsAt, "eventCardDate"), cityName(event.cityId)]
        .filter(Boolean)
        .join(" · ")}
      date={`${format.dateTime(event.startsAt, "eventDayMonth")} · ${format.dateTime(event.startsAt, "eventTime")}`}
      place={
        event.isOnline
          ? null
          : [event.venueName, cityName(event.cityId)].filter(Boolean).join(", ") || null
      }
      coverPublicId={event.coverPublicId}
      placesLeft={placesLeft ? t("placesLeft", { count: placesLeft }) : null}
      {...desktop}
    >
      {children}
    </RegistrationHeader>
  );

  if (screen.kind === "unavailable") {
    const time = (date: Date) => format.dateTime(date, "eventTime");
    return frame(
      <>
        <section
          className="flex flex-col gap-4 rounded-lg bg-card p-tile"
          data-screen="unavailable"
        >
          <h2 className="font-display text-h3 font-extrabold">{t("unavailable.title")}</h2>
          <EventCtaRegion
            cta={cta}
            slug={slug}
            organizer={event.organizer}
            formatInstant={(date) =>
              tEvent("dateAt", { date: format.dateTime(date, "eventDayMonth"), time: time(date) })
            }
            inline
          />
          {backLink}
        </section>
      </>,
    );
  }

  if (screen.kind === "profile") {
    const labels = await getProfileLabels(true);
    return frame(
      <>
        <section className="rounded-lg bg-brand-lime p-tile" data-screen="profile">
          <h2 className="font-display text-h3 font-extrabold">{t("profile.title")}</h2>
          <p className="mt-1 text-small font-medium">
            {t("profile.hint", { count: screen.missing.length })}
          </p>
        </section>
        <RegistrationMessagesProvider>
          <ProfileForm
            initial={
              profile ?? {
                firstName: null,
                lastName: null,
                birthDate: null,
                phone: null,
                cityId: null,
                email: "",
              }
            }
            cities={cities.map((entry) => ({ id: entry.id, label: localizedName(entry, locale) }))}
            labels={{ ...labels, submit: t("profile.submit") }}
            action={saveProfileAction}
            destination={here}
            fields={screen.missing}
            savedEvent="registration_profile_completed"
          />
        </RegistrationMessagesProvider>
      </>,
    );
  }

  // The form, or its confirmation: the same component, so a re-render right after the
  // submit keeps what it shows. The profile is complete (the screen rule checked it).
  if (!profile) notFound();
  const consentFields = buildConsentFieldList(questions);
  const birthDate = profile.birthDate
    ? getAppFormatter({ locale, timeZone: "UTC" }).dateTime(
        new Date(`${profile.birthDate}T00:00:00Z`),
        { day: "2-digit", month: "2-digit", year: "numeric", numberingSystem: "latn" },
      )
    : "";
  const values: Record<(typeof consentFields)[number], DetailRow | null> = {
    first_name: {
      label: t("details.name"),
      value: [profile.firstName, profile.lastName].filter(Boolean).join(" "),
    },
    last_name: null,
    email: { label: t("fields.email"), value: profile.email, ltr: true },
    phone: { label: t("fields.phone"), value: profile.phone ?? "", ltr: true },
    city: { label: t("fields.city"), value: cityName(profile.cityId) ?? "" },
    birth_date: { label: t("fields.birth_date"), value: birthDate },
  };
  const rows = consentFields.flatMap((field) => values[field] ?? []);
  const organizerName = event.organizer?.name ?? event.organizerName ?? APP_NAME;
  const canonical = eventCanonicalUrl(slug, locale);

  const shownQuestions = toShownQuestions(questions, locale, event.translation.locale);
  return frame(
    <RegistrationMessagesProvider>
      <RegistrationForm
        eventId={event.id}
        registered={screen.kind === "confirmation"}
        questions={activeQuestions(questions)}
        shown={shownQuestions}
        consentFields={consentFields}
        policyVersion={PRIVACY_POLICY_VERSION}
        action={registerAction}
        details={<SharedDetails rows={rows} />}
        acceptLabel={t.rich("consent.accept", {
          organizer: organizerName,
          policy: (chunks) => (
            <Link
              href="/privacy"
              target="_blank"
              rel="noopener"
              className="font-bold underline underline-offset-4"
            >
              {chunks}
              <span className="sr-only">{tEvent("newTab")}</span>
            </Link>
          ),
        })}
        afterRegistration={<RegistrationInstallOffer />}
        success={
          <RegistrationSuccess
            eventTitle={event.translation.title}
            cardToken={existing?.cardToken ?? null}
            icsHref={`/api/events/${encodeURIComponent(slug)}/ics?locale=${locale}`}
            whatsappHref={shareTargets(event.translation.title, canonical).whatsapp}
            after={<AutomaticPushOffer source="registration" />}
          />
        }
        back={backLink}
        labels={{
          questionsTitle: t("questions.title"),
          consentTitle: t("consent.title", { organizer: organizerName }),
          answers: t("consent.answers"),
          fields: {
            first_name: t("fields.first_name"),
            last_name: t("fields.last_name"),
            email: t("fields.email"),
            phone: t("fields.phone"),
            city: t("fields.city"),
            birth_date: t("fields.birth_date"),
          },
          submit: t("submit"),
          pending: t("pending"),
          retry: t("retry"),
          offline: t("offline"),
          conflict: t("conflict"),
        }}
      />
    </RegistrationMessagesProvider>,
    screen.kind === "confirmation"
      ? {}
      : {
          heading: t("desktopTitle"),
          intro: t("desktopIntro", { count: shownQuestions.length }),
          note: t("desktopNote", { count: shownQuestions.length }),
        },
  );
}

async function RegistrationInstallOffer() {
  const t = await getTranslations("install");
  const locale = await getLocale();
  return (
    <InstallOffer
      labels={{ ...(await getInstallLabels()), description: t("registration") }}
      href={getPathname({ locale, href: "/install" })}
    />
  );
}
