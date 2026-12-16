# App shell

The frames every page lives in: one layout per area, the navigation, the skip link, the
loading and error states, the not-found page, the offline banner and the toast region.
Error handling itself (codes, results, safe actions, forms, logging) is in
[error handling](error-handling.md).

## Areas and their layouts (Built)

`src/app/[locale]/layout.tsx` is the single root layout (`<html lang dir>`, fonts). It
renders, on every page and in this order: the skip link, the offline banner, the page,
and the toast region.

| Area                          | Layout                                                                                                                                                                                         | Pages today                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `(public)`                    | Header (mobile: logo + account button; desktop `lg`: top bar with navigation, language switcher, account), information menu, copyright line, optional developer credit, participant bottom bar | About, contact, privacy policy, terms (placeholders)                                |
| `(catalogue)`                 | The same public shell (`PublicShell`), without a route loading state so per-request content arrives in the HTML                                                                                | Home, calendar                                                                      |
| `(account)`                   | Same header, information menu, copyright line, optional developer credit and bottom bar                                                                                                        | Authenticated registrations placeholder, profile, private interests and preferences |
| `organizer`                   | Mobile: logo row + bottom bar Accueil · Mes événements · Créer · Profil. Desktop: full-width layout with the organizer sidebar (below)                                                         | Events and their pages, agency help, public profile                                 |
| `admin`                       | Start-side sidebar (logo, "Administration" badge, sections, counters); full width on desktop, stacks above the content on a phone                                                              | Administrator console and its queues                                                |
| `scan`                        | Full screen with a back button to the organizer workspace, no bars                                                                                                                             | Authenticated scanner placeholder                                                   |
| `[...rest]` + `not-found.tsx` | Logo row, not-found tile and copyright line, optional developer credit                                                                                                                         | Any unknown address under a locale (404)                                            |
| `dev`                         | None (404 in production)                                                                                                                                                                       | `/dev/ui` design system, `/dev/form` form demo, `/dev/skeletons`, `/dev/error`      |

Private layouts enforce the session; the administrator layout also checks the role.
The `(auth)` layout holds email/code sign-in (a dark brand panel beside the form on
desktop). The `(onboarding)` layout holds the guarded two-step profile/interests
onboarding: on phones it looks like sign-in (a way home, the language switcher, one
column); on desktop it shows the site's top bar above a centred 760 px column with the
fields two by two. The `(registration)` layout also adds the top bar on desktop only.
See [profiles](profile.md) for account editing and safe return behavior.
See [authentication](authentication.md) for redirect and session behavior. Localised addresses are in `src/lib/i18n/routing.ts`:
for example `/fr/inscriptions`, `/fr/profil`, `/fr/a-propos`, `/fr/confidentialite`,
`/fr/conditions`; workspaces keep one address in every language (`/fr/organizer`).

## Desktop navigation (Built)

From `lg` (1024 px) the header becomes the design's top bar: logo, a pill navigation
(**Événements** → calendar, **Pour vous** → the calendar's For-you view
`?view=for-you`; `EventsNavItems` reads the query to mark the right one,
**Organisateurs** → the become-organizer page; for an administrator **Administration** →
`/admin`), the FR · ع · EN switcher,
the information menu and the account button. The account button (`AccountButton`) reads
the session per request inside `<Suspense>`: signed out it is "Se connecter" (sign-in);
signed in it shows the person's initials and first name and opens the **account menu**
(`AccountMenu`): for an approved organizer Mes événements and Créer un événement first,
then Mes inscriptions, Paramètres and Se déconnecter. The `<Suspense>` fallback is a
neutral placeholder of the same size (`AccountButtonPlaceholder`), so a signed-in page
never flashes "Se connecter" while it streams; an anonymous request never imports the
database (`getSession` checks for the cookie first), so public pages stay cached.

Header menus (the account menu, the ☰ information menu) are native disclosures
(`<details data-menu>`), so they open and close before the page is interactive. After
hydration, `ShellMenus` loads `shell-menus-behaviour.ts`, one set of document listeners
for every menu: Escape closes them (focus returns to the button), and so do a click
outside and following one of their links. "Se déconnecter" is a server-rendered
`button[data-sign-out]`; its click loads `src/features/auth/lib/sign-out.ts` (shared with
the profile's sign-out buttons) only then, so neither is part of a page's first load.

The bottom bar is hidden from `lg`; phones and tablets keep it as their only navigation.
It depends on the person (`ShellBottomBar`): the participant bar renders with the page (no
`<Suspense>`, so a tap right after loading is never lost) and an approved organizer's bar
streams in beside it and hides it with CSS (`:has([data-organizer-bar])`):
participants get Accueil · Événements · Inscriptions · Profil; an approved organizer gets the same
bar in every area, public, account and organizer: Accueil · Mes événements · Créer ·
Compte (`organizerBarItems`; "Compte" is the personal account, not the organizer's public
page). Mes événements and Compte stay current on every page of their section
(`NavItem.section`, with `sectionExcept` so the create page marks Créer); Mes événements
also stands for the workspace's settings and support (`sectionAlso`). Labels never wrap:
items size to their label.

The account pages (`/registrations`, `/profile/*`, `/notifications`) live in the
`(account)/(my-account)` route group, whose layout adds the **account sidebar** from `lg`:
a 260 px start-side column with an ink profile tile (initials, full name, city) and the
account navigation, current page in ink: Mes événements (approved organizers only), Mes
inscriptions and Paramètres (`accountDestinations` in
`src/components/shell/account-destinations.tsx`). Paramètres stays current on every
`/profile/*` page. The settings sections (profile, interests, reminders, preferences,
organizer, data) are tabs at the top of those pages on every screen size
(`AccountNavigation`); an approved organizer has no Organisateur tab (their events are in
the menu and the bar) and, on a phone, a Mes inscriptions tab first, since their bottom
bar has no registrations entry. Become-organizer and claim stay outside the group: their
designs have no sidebar.

Beside the sidebar, the account pages follow their desktop designs with `lg:` classes
only, so phones and tablets keep their markup:

- **Mes inscriptions**: the next event's facts on the start side and its card button on
  the end side; registrations two by two, each with its cover (180 px wide) on the start
  side and its labelled actions on one row. Upcoming and past stay two tabs.
- **Profil**: subtitle under the title; one "Informations" tile with the fields three by
  three (names and birth date, then phone, email and city), a "Profil complet" badge when
  every field is filled and the snapshot note beside the save button
  (`ProfileForm columns={3}`, with `header` and `note` slots); the email change and the
  language and sign-out tiles share the row below.
- **Mes données**: the intro as a subtitle; download and account deletion (peach tile)
  side by side, then correction and the requests.
- **Notifications** (settings): two columns, this device and the switches, then quiet
  hours and the devices; the device tile takes the tone of its state (ink when on, peach
  when the browser blocks notifications).

The offline page (`/offline`) sets its message tile (status badge, title, actions)
beside a lime mascot tile from `lg`, with what works offline below; the 404's logo row
uses the top bar's 32 px side padding.

Only routes that exist are linked. Navigation items for pages that do not exist yet
(For you, Organizers, the admin sections, notifications, search) are added with their
pages. The calendar (`/events`, `/fr/evenements`) is linked from the top bar and the
not-found page. Event cards link to the event page (`/events/[slug]`), which links to the
organizer page (`/organizers/[slug]`, `/fr/organisateurs/…`). The event page has its own
route group, `(event)`: the public shell without the mobile bottom bar
(`PublicShell bottomBar={false}`), whose place its sticky action bar takes.

## Workspace sidebars (Built)

From `lg` the organizer and admin workspaces use the whole window width (24 px side
padding, 20 px top and bottom, 16 px between sidebar and content) with a start-side
sidebar of white tiles:

- **Organizer** (260 px, `OrganizerNavigation` → `OrganizerSidebarBody`): the logo with a
  lime "Organisateur · {name}" badge; a primary **Créer un événement** button; Mes
  événements (with the number of events), Profil public (the organizer's settings and a
  link to their public page) and Aide de l'agence. Whenever the address names one of the
  organizer's events, a card follows with the **current event** tile (cover, title,
  "20 nov. · publié") and that event's pages, labelled "Gérer {title}". Before
  publication (draft, in review, to correct) there are two: Vue d'ensemble and Modifier
  l'événement. Once published or cancelled: Vue d'ensemble, Inscrits, Présences, Agents
  de scan (only with the QR option), Rapport, Demandes de sponsoring (only when the event
  seeks sponsors or has inquiries), Options payantes and Carte personnalisée (only with
  the custom card option). The last tile is the person
  with the same account menu as the top bar, opening upwards. The current event is read
  on the client from the address (`useParams`) among the organizer's latest 50 events
  (`listOwnEventSummaries`, `EVENT_AUTHORING.sidebarEvents`), so the layout needs no
  per-page data. On a phone, Mes événements links to Profil public and Aide de l'agence,
  which the bottom bar does not hold.

  The organizer's home is their events: `/organizer` redirects an approved organizer to
  `/organizer/events` and shows anyone else the status of their application. An option
  page opened without its option (`/scan-agents` without QR, `/card-template` without the
  custom card) redirects to the event's paid options instead of a 404.

- **Admin** (248 px, `src/app/[locale]/admin/layout.tsx`): the logo with the peach
  "Administration" badge; Tableau de bord, Organisateurs, Modération, Événements,
  Options et factures, Modèles de carte, Accompagnement, Données personnelles,
  Référentiels, Comptes, Journal, each queue with its waiting items in a lime pill
  (`getAdminQueueCounts`, the same counts as the dashboard's queues, read live); and from
  `lg` a last tile with the administrator's initials, name and role, which opens the
  account menu (Voir le site, profile, sign-out) above the languages. On a phone: one bar
  with the mascot, the badge and a **Sections** menu (total of waiting items) holding the
  same links and tile. Support and personal-data requests stay two entries until they
  share one requests page. The `<Suspense>` fallback is the same links without counters
  or current marker.

Both reuse `WorkspaceSidebar` (logo tile + badge) and `WorkspaceNav` (44 px rows, current
page in ink, `count` pill).

Beside the organizer sidebar, the event pages follow their 1440 px designs with `lg:`
classes only (phones and tablets keep their markup). Titles are 30 px (`text-display`,
set once on the workspace's main column) and the back buttons are hidden from `lg`,
since the sidebar's event tile and entries lead back:

- **Vue d'ensemble** (`/organizer/events/[id]/overview`): what opening an event shows,
  from "Mes événements" and the sidebar's event tile; the editor stays one "Modifier"
  away. Before publication (`DraftOverview`) it lists the editor's four steps with what each
  one still misses (the editor's submission rules), how many of the three required steps
  are done, and the actions to send the event for review or take it back. Once
  published (`EventOverview` + `OverviewDesktop`) the header holds at most three buttons
  on one row (public page, **Exporter**, Modifier) under a title kept to two lines; then
  one next step chosen by `overviewNextStep`: the share panel (link, WhatsApp, poster QR)
  before the event's local day, **Valider une présence** from the start of that day until
  the event ends, **Voir le rapport** afterwards. Four key figures follow (seats left
  disappear once the event is over); from `lg`, registrations per day, the age bands when
  the event asks the birth date, the latest registrations and the QR option offer. On
  phones, which have no sidebar, the event's pages follow as a list.
- **Mes événements**: three tabs, À venir (soonest first, cancelled ones included until
  they end), Brouillons (draft, en vérification, à corriger) and Passés (latest first,
  archived ones included); a tab without events is hidden and the list opens on the
  first one that has events (`ownEventView`, `defaultOwnEventView`). Above the tabs, on
  every tab, a notice for events returned by the team (white, red icon) and one for
  events waiting for its check (peach) each lead to that Brouillons filter. A title
  search covers every translation and every tab (`ownEventListView`: no tab chosen
  while searching); the tabs then count its results behind a first **Tous** tab, and an
  empty result offers **Effacer la recherche** (plus **Chercher dans tous les
  événements** when other tabs match), never "create". The statuses of the current tab
  sit behind **Filtres** when there is more than one. From `lg` the list is a
  five-column table in one white tile (date with its start time, registrations against
  capacity with a thin bar); rows lighten on hover and each opens the event's overview.
  The page has no create button of its own: the sidebar's on desktop, the list's last
  button on phones.
- **Inscrits**: "1–50 sur 132" above the list (`pageRange`; the next page's link carries
  its number), a legend for Inscrit and Présent, one **Exporter** button whose dialog
  offers Excel and CSV after the responsibility notice, and the name, phone, registration
  date, status and attendance columns at first (`initiallyShownColumns`; the column
  chooser adds the others, the exports always hold them all). Phones show one summary
  line instead of the three tiles and mark who is present. Sentence-case column headers
  and an initials avatar beside each name.
- **Présences**: present (ink), attendance rate (lime, desktop only) and walk-ins; the
  search in a white tile beside the walk-in form (3 : 2 columns). Phones show one line of
  counts above the search instead of the tiles. A "Live" mark beside the subtitle says
  the counts refresh on their own. Rates use whole percents but never show a few people as 0 %
  or nearly everyone as 100 % ("moins de 1 %", `displayedRate`), here and in the report.
- **Agents de scan**: the agent list beside the invitation tile; the scanner link in the
  header.
- **Options payantes** (one name everywhere): "Comment ça marche" first, the four steps of
  the offline flow (request, quote from the agency, payment to the agency, activation),
  then the current plan on one line, the two options as sky and peach tiles side by
  side and the comparison table below them.
- **Aide de l'agence** (request form): the form beside the agency tile and the latest three
  requests (`SUPPORT.recentOnForm`) with a link to all of them.
- **Event form** (`EventEditor`, from 1280 px): the step (step list and form) beside a
  column with the status banner and, once published, the share panel (stacked there);
  the event dashboard link sits at the end of the title row. The review keeps one column
  for the full-width public page preview. A new event (`/organizer/events/new`) puts the
  title, the "what happens next" line and (from lg) the step list across the top, then the form
  beside the free-publication note (peach, xl only; below xl it is a quiet line after the
  form). The form ends with "Créer le brouillon" and an "Annuler" link back to the
  workspace's event list (`useEditorListHref`).
- **Custom card** (`/card` and `/card-template`): the event title under the page title,
  the five steps as one white row of numbered (ticked when done) circles, the visual
  beside a wider preview (5 : 7 from 1280 px), and a design to approve beside the
  decision (7 : 4).
- **Organizer application** (account area): the form shows where it sits (account,
  organization, review by the team) under the pitch; once sent, the mascot sits beside
  the title and the three stages become green, peach and grey tiles on one row.

Beside the admin sidebar, the console pages follow their 1440 px designs the same way
(`lg:` classes only; the layout sets 30 px titles and a medium-weight subtitle once):

- **Queues** (`DataTable` in `src/components/admin/`: organizers, moderation, events,
  options, support, data requests, accounts): on a phone the filters and the list share
  one tile; from `lg` the filter pills (`LinkPills onPage`, white on the page background),
  the search and the sort sit above the table's own white tile, and the column headers
  are in sentence case (12 px, bold). Pills keep their 40 px height.
- **Référentiels** (`/admin/taxonomy`): the title and subtitle of the design, and from
  `lg` one table row per entry with its French, identifier, Arabic and English names, its
  event and interest counts, and edit and merge icon buttons (a peach pill marks merged or
  inactive entries); the type tabs leave the tile while no form is open. Phones keep the
  entry tiles.
- The dashboard, journal and card templates keep the product's sections (period,
  trends, distributions, queues, operations; filters and export; list and preview) in
  the shared layout; list pages still open each item on its own review page (the
  designs draw a list beside the selected item).

## Shell components (Built)

All in `src/components/shell/`:

- `SiteHeader`, `DeveloperCredit`, `ParticipantBottomBar`: the participant-facing frame.
- `AccountButton` (+ `AccountButtonView`, `AccountButtonPlaceholder`): the desktop top
  bar's session-aware account entry.
- `AccountMenu`, `ShellMenus`: the account menu (top bar and organizer
  sidebar) and the closing behaviour of every `<details data-menu>`.
- `AccountSidebar` (+ `AccountSidebarView`, `accountDestinations`): the account pages' sidebar.
- `ShellBottomBar`, `ParticipantBottomBar`, `organizerBarItems`: the phone bars per person.
- `BottomBar`: the floating ink bar (68 px, radius 24, 12 px from the edges, current
  item in a lime pill), hidden from `lg`. Content above it needs 100 px bottom padding
  (`pb-25`), which the layouts apply.
- `WorkspaceSidebar`, `WorkspaceNav`: the organizer and admin
  sidebar tiles (see [workspace sidebars](#workspace-sidebars-built)).
- `NavLink`: marks itself `aria-current="page"` on its own page, and `aria-current="true"`
  on the pages of its section (`section`, minus `sectionExcept`) and of `sectionAlso`;
  style the current item with `aria-[current=page]:` and `aria-[current=true]:` classes.
  Items are `NavItem`s (`href`, `label`, `icon`, `section`, `sectionExcept`,
  `sectionAlso`). The account destinations add "Ma demande organisateur" for someone
  whose organizer request is not approved (`AccountSummary.organizerRequest`).
- `SkipLink` and `MainContent`: the first focusable element of every page jumps to the
  single `<main id="main">` landmark. Every page renders inside `MainContent` (or a
  `<main id={MAIN_CONTENT_ID}>`), and has exactly one `h1`.
- `SignInRequired`: the placeholder state of the signed-in areas.
- `ErrorView`, `NotFoundView`, `StatusTile`: the error, 404 and status screens (the
  design's offline screen pattern: mascot, title, one sentence, one ink action).
- `OfflineBanner`: a warning strip at the top while `navigator.onLine` is false.
- `LazyToaster`: the toast region, loaded after the page is interactive.

`NavLink` and the language switcher read the URL (`usePathname`). On a route whose
parameters are only known per request (the catch-all), Cache Components requires such a
component to be inside `<Suspense>`, and a Suspense fallback would ship in the static
HTML of every page until revealed. So the catch-all not-found route lives outside the
area layouts and renders no URL-reading navigation. A future dynamic page that is not
prerendered for every parameter must do the same or wrap its navigation in Suspense
with a fallback identical to the final markup.

Information pages show a back icon on phones and the wordmark on desktop. The
accessible name follows the visible variant.

## Developer credit and information menu (Built)

Public and account pages end with a centred 13 px credit, 24 px below the content.
The name stays Latin in Arabic, with a lime underline and a mirrored directional arrow.
The optional HTTPS `NEXT_PUBLIC_DEVELOPER_URL` is read at build time; empty means no
credit. Its link opens a new tab with `rel="noopener"` and a translated accessible
announcement. Layout padding clears the mobile bottom bar even when the credit is hidden.
The standalone public 404 also renders the credit directly, keeping URL-reading
navigation outside its request-time route. There is no site footer. Workspaces, sign-in/welcome, dialogs, emails and cards do not
render this component.

The header's native disclosure menu holds About, Contact, privacy and terms. Mobile
language switching is in that menu; desktop keeps its top-bar switcher, and profile has
its own switcher. The menu links to the install guide (`/install`, `InstallLink`, which
opens the browser's install prompt when one is available); on desktop the home page's
lime tile does too.

## Loading states (Built)

Each area has a `loading.tsx` built from `src/components/shell/skeletons.tsx`:
`PageHeaderSkeleton`, `TextTileSkeleton`, `SignInRequiredSkeleton`, `SignInSkeleton`, wrapped in
`LoadingRegion` (`aria-busy`, one translated status and a `TopProgress` bar after 300 ms).
On desktop, the About hero title uses `text-hero` (Arabic keeps its taller line height),
the agency tile title `text-tile`, and the contact and legal page titles are 40 px
(`PageHeader` `titleClassName`, font size only). The About route has a dedicated fallback
for its ink hero, accent tiles and white agency tile. Skeletons use the tone of their tile and a 1.4 s shimmer, reversed in Arabic and
static under reduced motion. Authorization fallbacks use the same region. Skeletons reuse the content's tiles and
paddings, and every text line is exactly one line tall in the real text style
(`h-[1lh]` with `text-h1`, `text-body`…), so the content takes their place without
moving anything. `/fr/dev/skeletons` renders each skeleton above its content and an
end-to-end test compares their positions and sizes in French and Arabic. When you add
a skeleton, add its pair to that page. The reference page links to
`/fr/dev/skeletons?slow=1`, a bounded streaming fixture for testing progress, skeletons
and the eventual content with request latency. It is unavailable in production.

## Error and not-found pages (Built)

- `error.tsx` in `[locale]`, `(public)`, `(catalogue)`, `(account)`, `organizer`, `admin` and `scan`:
  keeps the area's layout, shows a calm translated message and a retry, and reports the
  error once. Their strings come from the `boundary` namespace, which the root layout's
  client provider carries (error boundaries receive no props).
- `src/app/global-error.tsx`: replaces the whole document if the root layout fails; it
  has its own three-language dictionary and reports the error.
- `[locale]/not-found.tsx`: the translated 404 with a link to the calendar, for unknown
  addresses (through `[locale]/[...rest]/page.tsx`) and for `notFound()` anywhere.

In production builds, Next.js replaces the message of an error thrown on the server
with a generic one and a digest before it reaches the browser; the boundaries never
display an error's message anyway. An end-to-end test throws an error containing SQL on
`/fr/dev/error` and checks that neither the HTML nor the page contains it.

## Toasts (Built)

Use toasts for background actions; confirm foreground actions in place. Messages are
already translated:

```ts
import { notify } from "@/components/notify";

notify.success(t("saved")); // from a prop or a scoped provider
notify.actionError(result.error); // the action's translated message
```

## Screens

French and Arabic at 360 px, desktop at 1280 px:

| Account area                                                        | Organizer workspace                                         | Not found                                                   | Error                                                                                 |
| ------------------------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| ![Registrations, French](images/app-shell/fr-inscriptions-360.png)  | ![Organizer, French](images/app-shell/fr-organizer-360.png) | ![Not found, French](images/app-shell/fr-not-found-360.png) | ![Error, Arabic](images/app-shell/ar-error-360.png)                                   |
| ![Registrations, Arabic](images/app-shell/ar-registrations-360.png) | ![Organizer, Arabic](images/app-shell/ar-organizer-360.png) | ![Not found, Arabic](images/app-shell/ar-not-found-360.png) | ![Offline banner and form errors, Arabic](images/app-shell/ar-offline-banner-360.png) |

![Account area on desktop](images/app-shell/fr-inscriptions-1280.png)
![Organizer workspace on desktop](images/app-shell/fr-organizer-1280.png)

## Developer credit comparisons

Each board compares the reference credit area with all eight existing public/account
pages. Existing home, contact/legal and account placeholders remain intentional; their
full feature layouts are still planned. The standalone 404 retains its existing
logo/home navigation rather than adding URL-reading navigation to a dynamic route. Shared French references stand in where a
separate Arabic page reference is unavailable. The link keeps a 44 px touch target for
accessibility while matching the specified typography and underline.

![French mobile comparison](images/developer-credit/fr-360-comparison.png)
![Arabic mobile comparison](images/developer-credit/ar-360-comparison.png)
![French desktop comparison](images/developer-credit/fr-1280-comparison.png)
![Arabic desktop comparison](images/developer-credit/ar-1280-comparison.png)
