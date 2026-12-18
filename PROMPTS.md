# Prompt Log

A running log of the prompts given to Claude in this project, in the order they were given.

Newest entry at the bottom. Append only — earlier entries are not edited or reordered, so the log stays an accurate record of how the project was directed over time.

Each entry records the prompt verbatim and the time it was given.

---

## 1. Repo setup

**2026-12-18 13:09 EST**

> ok, first, create a github repo named notetaker. It will be a public repo. First file is a running log of prompts I give you, including this one.
>
> GH_TOKEN is available in ~/.env using `op`

Result: public repo `isaackehle/notetaker` created; this file is its first commit.

---

## 2. Skill search for planning

**2026-12-18 13:12 EST**

> do an npx skills search for plan creating and implementing. There are two from the same author I want added so we can plan this. I do not have as much time as allotted due to a drumming appointment at 4:45pm

Result: searched the skills registry; identified `obra/superpowers@writing-plans` and `obra/superpowers@executing-plans` as the same-author pair, installed both globally.

---

## 3. Stack direction — Next.js

**2026-12-18 13:13 EST**

> While that is going, I want this to be a NextJs application. The frontend will be React, back end will use Server components. IIRC that is the latest iteration. If there is something newer, tell me and explain it.

---

## 4. Confirmation of skill pair

**2026-12-18 13:14 EST**

> obra/superpowers@writing-plans 342.4K installs	└ obra/superpowers/writing-plans
> obra/superpowers@executing-plans 297K installs	└ obra/superpowers/executing-plans

Result: confirmed the pair; both were already installed by this point.

---

## 5. Scaffolding, UI, database, and deploy

**2026-12-18 13:15 EST**

> Read the NextJs install page to look for how to do their scaffolding install. I want to use ShadCN for the front end. Look into other options for the install. I want to use my supabase account for the database, and vercel for deployment since I have an account there too.

---

## 6. License

**2026-12-18 13:17 EST**

> and, for the project, Apache 2.0 license

Result: added `LICENSE` with the canonical Apache License 2.0 text.

---

## 7. Scope correction — backend only

**2026-12-18 13:19 EST**

> ok pause. I just reread the question at hand.
>
> this was only wanting a BACKEND service. Not a full stack implementation. Argh.
>
> So, pause NextJs.

Result: Next.js / shadcn / frontend scaffolding research halted; nothing scaffolded. Repo holds only this log and the license.

---

## 8. Preserve the frontend research

**2026-12-18 13:21 EST**

> whatever you have for frontend work, save into docs/future_frontend_plan.md

Result: created `docs/future_frontend_plan.md` with the version findings, the Turbopack/webpack timeline, the three scaffold paths, and an explicit list of what was verified versus assumed.

---

## 9. Changesets and package.json

**2026-12-18 13:35 EST**

> glad you are using semantic commits.
>
> Let's add changesets to the repo now. Start building a package.json, and call this version 0.0.1

Result: `package.json` created at version 0.0.1; `@changesets/cli` added; `.changeset/config.json` configured.

---

## 10. Plan skills must be repo-referenced

**2026-12-18 13:36 EST**

> for those two plan skills, they need to be referenced in this repo.
>
> and yes, I am good with bun. that is my project builder manager of choice

---

## 11. Backend is TypeScript

**2026-12-18 13:37 EST**

> the backend is going to be typescript based, and we'll need a schema, framework, storage, REST endpoints, what's in scope.

---

## 12. Tooling: rumdl, oxfmt, oxlint, lefthook

**2026-12-18 13:38 EST**

> make the prompt log ignore rumdl formatting.
>
> add to the package.json rumdl, and oxfmt and oxlint for ts tooling, lefthook for that automation. and default config files, with the common line width of 120.

Result: all four added as dev dependencies; `.rumdl.toml`, `.oxfmtrc.json`, `.oxlintrc.json`, `lefthook.yml` created; line width 120 set in both formatters.

---

## 13. Skills must be installed locally if not global

**2026-12-18 13:40 EST**

> if the skills are not global, they need to be installed locally.

Result: plan skills installed project-locally into `.agents/skills/`, with relative symlinks in `.claude/skills/`.

---

## 14. Markdown tables readable in raw form

**2026-12-18 13:41 EST**

> and for md tables, ensure the are formatted well for reading the raw file

Result: oxfmt confirmed to align tables prettier-style; `MD013` tables exempted from the line-length rule so alignment is not fought.

---

## 15. License exempt from rumdl

**2026-12-18 13:42 EST**

> LICENSE.md is also not checked via rumdl

Result: `LICENSE`, `LICENSE.md`, and `LICENSE.txt` added to the rumdl exclude list.

---

## 16. Search for Supabase and Vercel skills

**2026-12-18 13:45 EST**

> search for supabase and vercel skills too. those will be needed for connecting to my databases and deployment pipelines

Result: searched; installed `supabase/agent-skills@supabase`, `supabase/agent-skills@supabase-postgres-best-practices`, and `vercel-labs/agent-skills@deploy-to-vercel` project-locally.

---

## 17. Create lefthook.yml

**2026-12-18 13:47 EST**

> no please create the lefthook.yaml. I tried accepting them

Result: `lefthook.yml` written and hooks installed. Note the file uses the `.yml` extension, which is lefthook's documented default; `.yaml` is also auto-detected.

---

## 18. Node 24 minimum

**2026-12-18 13:48 EST**

> and for package.json too.
>
> and make the minimum node version 24

Result: `engines.node` set to `>=24`; `.nvmrc` added with `24`.

---

## 19. Ignore cache folders

**2026-12-18 13:50 EST**

> update .gitignore for the cache folders

Result: corrected `.rumdl-cache/` to the real `.rumdl_cache/` (underscore), plus generic `.cache/` and `*.cache/`.

---

## 20. Fix over-length lines

**2026-12-18 13:52 EST**

> when the lines are longer than the rule, can you fix them?

Result: already resolved — `proseWrap: "always"` in `.oxfmtrc.json` makes oxfmt rewrap prose to 120. Verified every line in `docs/future_frontend_plan.md` is within 120 characters.

---

## 21. Commit version 0.0.1

**2026-12-18 13:54 EST**

> you did not commit a v0.0.1 version of the repo