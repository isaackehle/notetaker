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