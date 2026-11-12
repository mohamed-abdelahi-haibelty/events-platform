# Events Platform

Events platform (working name; see `APP_NAME` in `src/lib/config.ts`) built with
Next.js 16 (App Router, Cache Components), React 19, TypeScript, Tailwind CSS v4 and
shadcn/ui.

## Run it locally

Requirements: Node 24 (see `.nvmrc`) and pnpm 11.

```sh
pnpm install
cp .env.example .env.local   # then fill in the values you have
pnpm dev                     # http://localhost:3000
```

`next dev` and `next build` stop with a list of problems if a required environment
variable is missing or malformed. The variables and their rules are in
`src/lib/env.ts`; `.env.example` lists them all. Never commit a `.env` file.

Health check: `GET /api/health` → `{ "status": "ok", "commit": "<sha>" }`.

## Scripts

| Script              | What it does                                                   |
| ------------------- | -------------------------------------------------------------- |
| `pnpm dev`          | Development server (Turbopack)                                 |
| `pnpm build`        | Production build                                               |
| `pnpm start`        | Serve the production build                                     |
| `pnpm typecheck`    | Generate route types, then `tsc --noEmit`                      |
| `pnpm lint`         | ESLint, zero warnings allowed                                  |
| `pnpm format`       | Format everything with Prettier                                |
| `pnpm format:check` | Check formatting                                               |
| `pnpm check`        | Typecheck, lint and format check (tests are added in Task 002) |

A pre-commit hook (husky + lint-staged) lints and formats staged files.

## Where things live

- `src/app/` — routes only; `src/features/<domain>/` — domain logic and components;
  `src/lib/` — shared infrastructure; `src/db/` — schema and migrations;
  `src/components/ui/` — shadcn/ui components; `tests/` — integration and e2e tests.
- Dependency direction `app → features → lib/db` is enforced by ESLint, as is the use
  of logical (start/end) Tailwind classes instead of left/right ones.
- The specification (`context/`), task files (`tasks/`) and design export (`design/`)
  are kept on the owner's machine and are not committed.
