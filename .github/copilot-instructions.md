# Project Instructions — Strapi-Click-Frame (Photorium)

## Before Starting Work
Read `docs/project_notes/` (local-only, gitignored): `key_facts.md`, `decisions.md`, `bugs.md`, `issues.md`. They hold the ground truth for architecture and current state. Update them after completing work.

## Layout
Two-project monorepo (no root `package.json`):

| Project | Dir | Stack | Local URL | Production |
|---|---|---|---|---|
| Backend | `photorium/` | Strapi 5.46 (SQLite local, Postgres on Railway) | http://localhost:1337 | https://strapi.chipncheddar.com |
| Frontend | `react/` | Astro 6 SSR (`@astrojs/node`) + React islands | http://localhost:4321 | https://chipncheddar.com |

Hosting: Railway project `strapi-photorium` (services `Strapi`, `Chipncheddar`, `Postgres`), auto-deploy from `main`. Media: ImageKit. Email: nodemailer (from/reply-to `support@chipncheddar.com`). PayPal stays in sandbox until E2E sign-off; credentials live only in Railway/local `.env`, never in the repo.

## Commands
```bash
cd photorium && npm run dev      # Strapi with autoreload
cd photorium && npm run build    # strapi build (includes TS check)
cd react && npm run dev          # Astro dev server
cd react && npx astro check && npm run build
```

## Domain model
`photo`, `reaction` (classic/cheddar munches), `comment` (1 reply max), `category` ("flavors"), `donation`, `notification`, `tag`, `profile-config`/`global`/`about` (single types), extended `user` (follows, munch counters). Custom APIs: `user-ext` (self-scoped profile/follow), `donation.record`, `donations/paypal/*`, `notifications/mine`, `reactions/give`, `categories/:id/merge` (editor only), `community-stats`.

## Key conventions
- **Security**: never grant `user.update`, public `donation.create`, or upload admin actions. `global::force-author` owns `author`/`user` on create. `email`, `real_name`, `special_date` are private. Bootstrap (`photorium/src/index.ts`) both grants and revokes stale permissions.
- **Strapi 5 plugin extensions**: controllers/services are factories — wrap the factory, never assign methods on it (see `strapi-server.ts`).
- **No `/api/users/me?populate=...`** from clients; `me` is enriched server-side.
- **Populate syntax**: never mix `populate=*` with nested populate; prefer object syntax in Document Service calls.
- **Atomic economy**: munch/view counters use `strapi.db.transaction()` and SQL increments.
- **Strict TS**: no `any`, no `unknown` annotations, no `as unknown as`.
- **Client code** never hardcodes backend URLs; use same-origin Astro API routes or `PUBLIC_STRAPI_URL`.
- Do not edit `dist/`, `.tmp/`, `node_modules/`. `/docs/` is local-only.

<!-- mermaid-ai-skills:start -->
## Mermaid Diagrams

When the user asks to create, edit, or visualize a diagram, follow the
instructions in `.github/instructions/mermaid.instructions.md`.
<!-- mermaid-ai-skills:end -->
