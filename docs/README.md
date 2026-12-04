# Documentation

Everything a developer needs to understand, run and extend the platform. Start with the
root [README](../README.md) to get the app running, then read these in order.

| Page                                  | Read it to learn                                                                |
| ------------------------------------- | ------------------------------------------------------------------------------- |
| [Product](product.md)                 | What the platform does, for whom, and what is deliberately excluded             |
| [Architecture](architecture.md)       | How the system is built: boundaries, caching, data, access, rules               |
| [Conventions](conventions.md)         | Coding rules every change must follow                                           |
| [Design system](design-system.md)     | Tokens, fonts, components, right-to-left rules and the reference page           |
| [Internationalisation](i18n.md)       | Locales, URLs, messages, formatting, translated content and the checks          |
| [App shell](app-shell.md)             | Area layouts, navigation, loading, error and not-found pages, toasts            |
| [Error handling](error-handling.md)   | Error codes, results, safe Server Actions, forms, logging                       |
| [Security review](security-review.md) | Entry-point access matrix, browser controls, and personal-data flows            |
| [Operations runbook](runbook.md)      | Incident response, code rollback, database recovery and credential rotation     |
| [Observability](observability.md)     | Error capture, privacy, source maps and service verification                    |
| [Authentication](authentication.md)   | Email-code flow, sessions, Turnstile, permissions, audit and administrator seed |
| [Email](email.md)                     | Sending codes and queued email, budget, templates, cron, Resend setup           |
| [Administrator console](admin.md)     | Console shell, queues, organizer verification, private documents, daily summary |
| [Events and organizers](events.md)    | Schema, pure rules, ownership guards and development/preview fixtures           |
| [Registrations](registrations.md)     | Capacity-safe registering and cancelling, consent snapshot, actions, tests      |
| [QR scanning](scanning.md)            | Agent grants, offline camera and search, queue sync and duplicate reporting     |
| [Paid options](options.md)            | Quotes, offline payment, activation, `hasOption`, invoices, history             |
| [Participation reports](reports.md)   | Aggregates, gating, caching, charts, Excel and PDF exports, report-ready email  |
| [Sponsor inquiries](sponsors.md)      | Public form, abuse protection, reply-to email, organizer inbox, retention       |
| [Support requests](support.md)        | Organizer requests to the agency, admin pipeline, data boundary, summary        |
| [Personal-data requests](privacy.md)  | Download, correction, deletion, erasure, admin queue and audit                  |
| [Search and discovery](seo.md)        | Metadata, structured data, landing pages, sitemaps and preview budgets          |
| [Media](media.md)                     | Cloudinary uploads, variants, loader, private documents, cleanup, credits       |
| [Installable app](pwa.md)             | Manifest, service worker caching, offline page, updates, offline hooks          |
| [Notifications](notifications.md)     | Web push and the in-app list: rules, tables, permission flow, keys, tests       |
| [Taxonomy](taxonomy.md)               | Domains, event types and cities: tables, seed, cached queries, slugs and merges |
| [Development](development.md)         | Day-to-day workflow: branches, commits, pull requests, environments             |
| [Deployment](deployment.md)           | Preview databases, production delivery, rollback and environment setup          |
| [Staging](staging.md)                 | The acceptance copy, its demo data, who can sign in and how to redeploy         |
| [Decisions](decisions.md)             | Why key technical choices were made, newest first                               |

## Status markers

Pages describe both what exists and what is planned, so the direction is clear before
the code is:

- **Built**: implemented on `main`.
- **Planned**: designed and agreed, not implemented yet.

## Keeping these pages current

Documentation ships in the same pull request as the change it describes. When you add a
feature, a route, an environment variable, a table, a dependency or a convention, update
the page that covers it and move its status from Planned to Built. A pull request that
changes behaviour without updating the docs is not finished.

- [Profiles, private interests and preferences](profile.md)

- [Registration cards](cards.md): private links, offline storage, QR keys and email.

