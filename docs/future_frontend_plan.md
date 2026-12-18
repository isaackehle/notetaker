# Future Frontend Plan — parked

**Status: parked, not active.** The notetaker repo is scoped as a **backend service** only. This file preserves the
frontend research from 2026-12-18 so it is not lost if a UI is added later.

Nothing here has been scaffolded or installed. No frontend code exists in this repo.

---

## Verified facts (as of 2026-12-18)

| Thing               | Value                             | Source        |
| ------------------- | --------------------------------- | ------------- |
| Next.js latest      | **16.5.3** (published 2026-12-17) | npm registry  |
| React latest        | **19.3.1**                        | npm registry  |
| Next 16.0.0 shipped | 2025-10-22                        | npm registry  |
| Node requirement    | `>=20.9.0`                        | npm `engines` |

The `Next.js 15 / React 19` baseline used elsewhere is a **previous major**. A new app should start on 16.x.

---

## The bundler decision — the one genuinely time-sensitive fact

From the Next.js blog post _"Deprecating webpack support as Next.js moves to Turbopack"_ (2026-12-18):

- Turbopack already powers **90.4%** of Next 16 production builds and **91.0%** of dev sessions.
- **Next.js 17 (early 2027) removes webpack entirely** — Turbopack becomes the only bundler.
- Next.js 16 LTS is extended to roughly **18 months past Next 17** shipping, i.e. support through **late 2028**.
- Turbopack cut median `next build` time by **70%** on 4-core machines, up to **85%** on 30-core.

**Implication:** start on Next 16.x. It is the LTS line and Turbopack is already the default path, so there is no reason
to chase 17 in early 2027, and no webpack config to migrate.

---

## Architecture: is "React frontend + server components backend" still current?

Yes. React Server Components with Server Actions under the App Router is still the current paradigm — nothing has
replaced it. The description was accurate; only the version reference was stale.

---

## Scaffold options

### A. `create-next-app` — official

Flags verified from `bunx create-next-app@latest --help` (16.5.3):

```text
--ts / --js              TypeScript (default) or JavaScript
--tailwind               Tailwind CSS (default)
--app                    App Router
--src-dir                put code under src/
--eslint / --biome       linter choice
--react-compiler         enable React Compiler
--cache-components       enable Cache Components
--rspack                 use Rspack instead of Turbopack
--api                    headless API using the App Router
--empty                  minimal project
--agents-md              include AGENTS.md (default)
--import-alias <prefix/*>  default "@/*"
--use-bun                bootstrap with Bun
--example <name|github-url>
--disable-git            skip git init
```

Notable: there is **no `--turbopack` flag** because Turbopack is the default in 16. Also `--react-compiler` and
`--cache-components` exist and were not explored here.

Bun is this project's mandated package manager, so `--use-bun` applies.

### B. shadcn CLI scaffolds the project itself

shadcn/ui can create the Next.js project, not just decorate an existing one:

```sh
bunx shadcn@latest init -t next          # interactive: base, preset, monorepo
bunx shadcn@latest init -t next --monorepo
bunx shadcn@latest add card              # add a component afterwards
```

### C. `shadcn/create` — visual preset

Build the preset in a browser at shadcn/create (style, colors, fonts, icons), then copy a generated command:

```sh
bunx dlx shadcn@latest init --preset <CODE> --template next
```

Good when you want a specific look decided up front rather than answering CLI prompts.

---

## Supabase wiring

From the Supabase Next.js quickstart (updated 2026-12-03):

- `create-next-app -e with-supabase` scaffolds a project with Supabase already wired in.
- Env vars are `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- Note the key name: Supabase now calls it a **publishable key**; older docs and blog posts say "anon key". Supabase has
  a dedicated migration guide for legacy API keys.
- Supabase exposes `llms.txt` and serves a `.md` version of any guide page by appending `.md` — useful for feeding docs
  to an agent.

**Open question this raises:** Supabase can be used as a plain Postgres host (Drizzle ORM, own auth) or as a full
platform (Supabase Auth, row-level security, storage). That choice changes the backend design here too, not just the
frontend.

---

## Not verified — do not trust these without checking

- **Vercel deployment.** `vercel.com/docs/frameworks/full-stack-frameworks/nextjs` returned 404. The general flow
  (import the GitHub repo, zero-config Next.js detection) is assumed but was **not** confirmed against current docs.
- The full Next.js 16.0–16.5 release notes were **not** read. Only version numbers, release dates, and blog post titles
  were pulled. There may be breaking changes or features in 16.x that matter and are not captured above.
- `--cache-components`, `--react-compiler`, and `--api` were seen in the CLI help but their behaviour was not
  investigated.
- shadcn component and theming APIs may have moved; only the install paths were read.

---

## If this is ever picked up

1. Re-check the current Next.js version — the numbers above are a snapshot from 2026-12-18.
2. Decide the Supabase role (Postgres host vs full platform) before scaffolding, since it shapes the backend.
3. Read the actual 16.x release notes before committing to a version.
