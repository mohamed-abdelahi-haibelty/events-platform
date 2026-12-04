import type { Locale } from "../../src/lib/config";
import { routing } from "../../src/lib/i18n/routing";
import type { VisualRefs } from "./fixtures";

export type Role = "anonymous" | "participant" | "organizer" | "admin" | "applicant" | "newcomer";
export type Area =
  "shell" | "public" | "registration" | "account" | "organizer" | "admin" | "system" | "arabic";

type Target = { path: string; params?: Record<string, string>; query?: string };

export type Screen = {
  /** Mockup file name without extension, in the mockup export's screens folder. */
  name: string;
  area: Area;
  /** Reference width: 1280 for public and participant pages, 1440 for workspaces. */
  width: 1280 | 1440;
  role: Role;
  locale: Locale;
  target: (refs: VisualRefs) => Target;
  /** What the mockup shows that the page reaches only through interaction or state. */
  note?: string;
};

const pub = (
  name: string,
  area: Area,
  role: Role,
  target: Screen["target"],
  note?: string,
): Screen => ({ name, area, width: 1280, role, locale: "fr", target, ...(note ? { note } : {}) });
const ws = (name: string, area: Area, role: Role, target: Screen["target"], note?: string) => ({
  ...pub(name, area, role, target, note),
  width: 1440 as const,
});
const event =
  (key: string, path = "/events/[slug]") =>
  (refs: VisualRefs) => ({
    path,
    params: { slug: refs.events[key]?.slug ?? key },
  });
const organizerEvent =
  (path: string, key = "english", query?: string) =>
  (refs: VisualRefs) => ({
    path,
    params: { id: refs.events[key]?.id ?? "" },
    ...(query ? { query } : {}),
  });
const card = (path: string) => (refs: VisualRefs) => ({
  path,
  params: { cardToken: refs.cards.english ?? "" },
});

/** Every desktop mockup and the page that renders it. */
export const SCREENS: Screen[] = [
  pub("21-desktop-accueil", "public", "anonymous", () => ({ path: "/" })),
  pub("r-02-accueil-desktop", "public", "anonymous", () => ({ path: "/" })),
  pub("22-desktop-fiche-evenement", "public", "anonymous", event("english")),
  pub("desktop-33-fiche-ajoutee-par-hec", "public", "anonymous", event("rashed")),
  pub(
    "desktop-34-etats-inscription",
    "public",
    "anonymous",
    event("english"),
    "Board of registration panel states; only the open state is compared.",
  ),
  pub("desktop-10-calendrier-filtres", "public", "anonymous", () => ({ path: "/events" })),
  pub("desktop-28-page-ville", "public", "anonymous", (r) => ({
    path: "/events/city/[slug]",
    params: { slug: r.citySlug },
  })),
  pub("desktop-36-page-domaine", "public", "anonymous", (r) => ({
    path: "/events/domain/[slug]",
    params: { slug: r.domainSlug },
  })),
  pub("desktop-35-organisateur-public", "public", "anonymous", (r) => ({
    path: "/organizers/[slug]",
    params: { slug: r.organizerSlug },
  })),
  pub(
    "desktop-19-contact-sponsor",
    "public",
    "anonymous",
    event("english", "/events/[slug]/sponsor"),
  ),
  pub("desktop-20-installer", "public", "anonymous", () => ({ path: "/install" })),
  pub("desktop-38-a-propos", "public", "anonymous", () => ({ path: "/about" })),
  pub("desktop-39-contact", "public", "anonymous", () => ({ path: "/contact" })),
  pub("desktop-40-page-legale", "public", "anonymous", () => ({ path: "/privacy" })),

  pub(
    "desktop-03-inscription",
    "registration",
    "participant",
    event("prison", "/events/[slug]/register"),
  ),
  pub("desktop-04-carte", "registration", "participant", card("/cards/[cardToken]")),
  pub("desktop-37-carte-par-lien", "registration", "anonymous", card("/cards/[cardToken]")),
  pub(
    "desktop-29-annulation",
    "registration",
    "participant",
    card("/registrations/cancel/[cardToken]"),
    "Cancel dialog over the card page; compared with the email link's page, which shows the same confirmation in place.",
  ),
  pub("desktop-08-connexion", "registration", "anonymous", () => ({ path: "/sign-in" })),
  pub("desktop-32-onboarding-profil", "registration", "newcomer", () => ({ path: "/welcome" })),

  pub("desktop-05-mes-inscriptions", "account", "participant", () => ({ path: "/registrations" })),
  pub("desktop-09-profil-interets", "account", "participant", () => ({ path: "/profile" })),
  pub("desktop-30-mes-donnees", "account", "participant", () => ({ path: "/profile/privacy" })),
  pub("desktop-notif-06-liste", "account", "participant", () => ({ path: "/notifications" })),
  pub("desktop-notif-07-reglages", "account", "participant", () => ({
    path: "/profile/notifications",
  })),

  ws(
    "desktop-07-org-tableau-de-bord",
    "organizer",
    "organizer",
    organizerEvent("/organizer/events/[id]/overview"),
  ),
  ws("desktop-44-org-mes-evenements", "organizer", "organizer", () => ({
    path: "/organizer/events",
  })),
  ws("desktop-06-org-creer-evenement", "organizer", "organizer", () => ({
    path: "/organizer/events/new",
  })),
  ws(
    "desktop-45-org-creer-etape-3",
    "organizer",
    "organizer",
    organizerEvent("/organizer/events/[id]", "english", "step=registration"),
    "The registration step of the event form (the mockup's step 3 of a new event).",
  ),
  ws(
    "desktop-12-org-questions",
    "organizer",
    "organizer",
    organizerEvent("/organizer/events/[id]", "english", "step=questions"),
    "The questions step of the event form.",
  ),
  ws(
    "desktop-13-org-inscrits",
    "organizer",
    "organizer",
    organizerEvent("/organizer/events/[id]/registrants"),
  ),
  ws(
    "desktop-23-org-presences",
    "organizer",
    "organizer",
    organizerEvent("/organizer/events/[id]/check-in"),
  ),
  ws(
    "desktop-24-org-options",
    "organizer",
    "organizer",
    organizerEvent("/organizer/events/[id]/options"),
  ),
  ws(
    "desktop-25-org-agents-scan",
    "organizer",
    "organizer",
    organizerEvent("/organizer/events/[id]/scan-agents"),
  ),
  ws(
    "desktop-18-org-carte-personnalisee",
    "organizer",
    "organizer",
    organizerEvent("/organizer/events/[id]/card", "comedynight"),
    "The design step; the mockup shows a visual already uploaded and checked.",
  ),
  ws(
    "desktop-18c-org-carte-approbation",
    "organizer",
    "organizer",
    organizerEvent("/organizer/events/[id]/card-template", "openmic"),
    "A design the team prepared, waiting for the organizer's approval.",
  ),
  ws("desktop-27-org-accompagnement", "organizer", "organizer", () => ({
    path: "/organizer/support/new",
  })),
  pub("desktop-11-org-candidature", "organizer", "participant", () => ({
    path: "/become-organizer",
  })),
  pub("desktop-46-org-demande-envoyee", "organizer", "applicant", () => ({
    path: "/become-organizer",
  })),
  pub("desktop-47-revendiquer-fiche", "organizer", "participant", (r) => ({
    path: "/claim",
    query: `event=${r.events.rashed?.slug ?? ""}`,
  })),
  pub("desktop-48-scan-sur-telephone", "organizer", "organizer", () => ({ path: "/scan" })),

  ws("admin-01-tableau-de-bord", "admin", "admin", () => ({ path: "/admin" })),
  ws("admin-02-organisateurs", "admin", "admin", () => ({ path: "/admin/organizers" })),
  ws("admin-03-moderation", "admin", "admin", () => ({ path: "/admin/moderation" })),
  ws("admin-04-evenements-revendications", "admin", "admin", () => ({ path: "/admin/events" })),
  ws("admin-05-options-factures", "admin", "admin", () => ({ path: "/admin/options" })),
  ws("admin-06-demandes", "admin", "admin", () => ({ path: "/admin/support" })),
  ws("admin-07-referentiels", "admin", "admin", () => ({ path: "/admin/taxonomy" })),
  ws("admin-08-comptes-roles", "admin", "admin", () => ({ path: "/admin/accounts" })),
  ws("admin-09-journal", "admin", "admin", () => ({ path: "/admin/audit-log" })),
  ws("admin-10-modeles-de-carte", "admin", "admin", () => ({ path: "/admin/templates" })),

  pub("desktop-31-hors-connexion", "system", "anonymous", () => ({ path: "/offline" })),
  pub("desktop-41-404", "system", "anonymous", () => ({ path: "/page-introuvable" })),
  pub(
    "desktop-42-chargement",
    "system",
    "anonymous",
    () => ({ path: "/dev/skeletons" }),
    "Board of loading skeletons, compared with the skeleton reference page.",
  ),
  pub(
    "desktop-43-retours-systeme",
    "system",
    "anonymous",
    () => ({ path: "/dev/ui" }),
    "Board of toasts, field errors and banners, compared with the component reference page.",
  ),

  { ...pub("desktop-ar-01-accueil", "arabic", "anonymous", () => ({ path: "/" })), locale: "ar" },
  {
    ...pub("desktop-ar-02-fiche-evenement", "arabic", "anonymous", event("english")),
    locale: "ar",
  },
];

/** The localized address of a target, as the app's routing writes it. */
export function addressOf(screen: Screen, refs: VisualRefs, locale: Locale = screen.locale) {
  const { path, params = {}, query } = screen.target(refs);
  const entry = (routing.pathnames as Record<string, string | Record<Locale, string>>)[path];
  const template = entry === undefined ? path : typeof entry === "string" ? entry : entry[locale];
  const filled = template.replace(/\[(\w+)\]/g, (_, key: string) => {
    const value = params[key];
    if (!value) throw new Error(`${screen.name}: missing parameter ${key}`);
    return encodeURIComponent(value);
  });
  return `/${locale}${filled === "/" ? "" : filled}${query ? `?${query}` : ""}`;
}
