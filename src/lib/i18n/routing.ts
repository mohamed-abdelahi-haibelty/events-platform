import { defineRouting } from "next-intl/routing";

import { DEFAULT_LOCALE, LOCALES } from "../config";

/** The language choice is remembered for a year; it is a preference, not tracking. */
export const LOCALE_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

/**
 * The single source of truth for locales and localised URLs.
 *
 * Every URL carries its locale (`/fr`, `/ar`, `/en`). Keys of `pathnames` are the
 * internal route paths under `src/app/[locale]/`; values are what each locale shows
 * in the address bar. Add a route here when its page is added.
 */
export const routing = defineRouting({
  locales: LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: "always",
  localeCookie: { maxAge: LOCALE_COOKIE_MAX_AGE_SECONDS },
  // Page metadata supplies reciprocal alternates; avoid duplicate Link headers.
  alternateLinks: false,
  pathnames: {
    "/": "/",
    "/sign-in": { fr: "/connexion", ar: "/sign-in", en: "/sign-in" },
    "/welcome": { fr: "/bienvenue", ar: "/welcome", en: "/welcome" },
    "/events": { fr: "/evenements", ar: "/events", en: "/events" },
    "/events/city/[slug]": {
      fr: "/evenements/ville/[slug]",
      ar: "/events/city/[slug]",
      en: "/events/city/[slug]",
    },
    "/events/domain/[slug]": {
      fr: "/evenements/domaine/[slug]",
      ar: "/events/domain/[slug]",
      en: "/events/domain/[slug]",
    },
    "/events/type/[slug]": {
      fr: "/evenements/type/[slug]",
      ar: "/events/type/[slug]",
      en: "/events/type/[slug]",
    },
    "/events/this-month": {
      fr: "/evenements/ce-mois",
      ar: "/events/this-month",
      en: "/events/this-month",
    },
    "/events/[slug]": { fr: "/evenements/[slug]", ar: "/events/[slug]", en: "/events/[slug]" },
    "/events/[slug]/sponsor": {
      fr: "/evenements/[slug]/sponsoriser",
      ar: "/events/[slug]/sponsor",
      en: "/events/[slug]/sponsor",
    },
    "/events/[slug]/register": {
      fr: "/evenements/[slug]/inscription",
      ar: "/events/[slug]/register",
      en: "/events/[slug]/register",
    },
    "/organizers/[slug]": {
      fr: "/organisateurs/[slug]",
      ar: "/organizers/[slug]",
      en: "/organizers/[slug]",
    },
    "/about": { fr: "/a-propos", ar: "/about", en: "/about" },
    "/offline": { fr: "/hors-connexion", ar: "/offline", en: "/offline" },
    "/install": "/install",
    "/launch": "/launch",
    "/contact": "/contact",
    "/sponsors": "/sponsors",
    "/privacy": { fr: "/confidentialite", ar: "/privacy", en: "/privacy" },
    "/account-deleted": { fr: "/compte-supprime", ar: "/account-deleted", en: "/account-deleted" },
    "/reminders/off/[status]": {
      fr: "/rappels/desactivation/[status]",
      ar: "/reminders/off/[status]",
      en: "/reminders/off/[status]",
    },
    "/terms": { fr: "/conditions", ar: "/terms", en: "/terms" },
    "/registrations": { fr: "/inscriptions", ar: "/registrations", en: "/registrations" },
    "/registrations/cancel/[cardToken]": {
      fr: "/inscriptions/annuler/[cardToken]",
      ar: "/registrations/cancel/[cardToken]",
      en: "/registrations/cancel/[cardToken]",
    },
    "/cards/[cardToken]": {
      fr: "/carte/[cardToken]",
      ar: "/cards/[cardToken]",
      en: "/cards/[cardToken]",
    },
    "/profile": { fr: "/profil", ar: "/profile", en: "/profile" },
    "/profile/interests": {
      fr: "/profil/interets",
      ar: "/profile/interests",
      en: "/profile/interests",
    },
    "/profile/preferences": {
      fr: "/profil/preferences",
      ar: "/profile/preferences",
      en: "/profile/preferences",
    },
    "/profile/privacy": {
      fr: "/profil/donnees",
      ar: "/profile/privacy",
      en: "/profile/privacy",
    },
    "/profile/notifications": {
      fr: "/profil/notifications",
      ar: "/profile/notifications",
      en: "/profile/notifications",
    },
    "/notifications": "/notifications",
    "/profile/organizer": {
      fr: "/profil/organisateur",
      ar: "/profile/organizer",
      en: "/profile/organizer",
    },
    "/claim": { fr: "/revendiquer", ar: "/claim", en: "/claim" },
    "/become-organizer": {
      fr: "/devenir-organisateur",
      ar: "/become-organizer",
      en: "/become-organizer",
    },
    // Workspaces are never indexed: one address in every language.
    "/organizer": "/organizer",
    "/organizer/events": "/organizer/events",
    "/organizer/events/new": "/organizer/events/new",
    "/organizer/events/[id]": "/organizer/events/[id]",
    "/organizer/events/[id]/overview": "/organizer/events/[id]/overview",
    "/organizer/events/[id]/registrants": "/organizer/events/[id]/registrants",
    "/organizer/events/[id]/report": "/organizer/events/[id]/report",
    "/organizer/events/[id]/sponsors": "/organizer/events/[id]/sponsors",
    "/organizer/events/[id]/sponsors/[inquiryId]": "/organizer/events/[id]/sponsors/[inquiryId]",
    "/organizer/events/[id]/check-in": "/organizer/events/[id]/check-in",
    "/organizer/events/[id]/options": "/organizer/events/[id]/options",
    "/organizer/events/[id]/card": "/organizer/events/[id]/card",
    "/organizer/events/[id]/card-template": "/organizer/events/[id]/card-template",
    "/organizer/options": "/organizer/options",
    "/organizer/settings": "/organizer/settings",
    "/organizer/support": "/organizer/support",
    "/organizer/support/new": "/organizer/support/new",
    "/admin": "/admin",
    "/admin/organizers": "/admin/organizers",
    "/admin/organizers/[id]": "/admin/organizers/[id]",
    "/admin/moderation": "/admin/moderation",
    "/admin/moderation/[id]": "/admin/moderation/[id]",
    "/admin/events": "/admin/events",
    "/admin/events/new": "/admin/events/new",
    "/admin/events/[id]": "/admin/events/[id]",
    "/admin/claims/[id]": "/admin/claims/[id]",
    "/admin/templates": "/admin/templates",
    "/admin/accounts": "/admin/accounts",
    "/admin/accounts/[id]": "/admin/accounts/[id]",
    "/admin/taxonomy": "/admin/taxonomy",
    "/admin/support": "/admin/support",
    "/admin/support/[id]": "/admin/support/[id]",
    "/admin/data-requests": "/admin/data-requests",
    "/admin/data-requests/[id]": "/admin/data-requests/[id]",
    "/admin/options": "/admin/options",
    "/admin/options/[id]": "/admin/options/[id]",
    "/admin/audit-log": "/admin/audit-log",
    "/admin/audit-log/[id]": "/admin/audit-log/[id]",
    "/scan": "/scan",
    "/scan/[eventId]": "/scan/[eventId]",
    "/organizer/events/[id]/scan-agents": "/organizer/events/[id]/scan-agents",
    "/dev/ui": "/dev/ui",
    "/dev/skeletons": "/dev/skeletons",
    "/dev/error": "/dev/error",
    "/dev/form": "/dev/form",
    "/dev/taxonomy": "/dev/taxonomy",
  },
});
