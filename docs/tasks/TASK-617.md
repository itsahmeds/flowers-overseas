# TASK-617 — Stop prerendering not-found-only locale paths; real 404s readable without JavaScript

Row: `TASKS.md` → TASK-617. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-617`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### CF-3: 52 prerendered locale paths answer 404 as an empty error shell (CRAWL-1 still live with JavaScript off)
- Severity: P1 for ranking hygiene (empty `<html id="__next_error__">` with no `lang`, no title, no body for crawlers and no-JS readers)
- Where: the build prerenders paths whose page always calls `notFound()`: the business and sent pages in locales that do not own the segment (`[locale]/@header/kwiaty-dla-firm`, `blumen-fuer-firmen` and their sent pages have no `generateStaticParams`), and the flag-gated subscription, reviews and review-policy pages. Next 16.4.6 serves those as the bare error shell. With JavaScript off the tracking 404 page shows no lookup form. Red in CI: `head-dash-scan` L370, `locale-not-found` L33, the new JS-off tracking case in `tracking.spec.ts`.
- Ruling (orchestrator, delegated under the 2026-10-31 blanket approval; answers TASK-599's and TASK-606's open escalations): stop prerendering every path whose page always calls `notFound()`. Give each locale-owned segment and its slots `generateStaticParams` for the owning locale only (with `dynamicParams` so other locales fall to the localised 404). Flag-gated pages are not prerendered while their flag is off. A real 404 must ship the localised 404 page with `lang`, a title and the body (the tracking lookup form included) with JavaScript off.
- Fix proof: the three e2e cases above green in CI; a unit test over the route params that is red before.
- Found by: TASK-606 fixer (PR 803), following TASK-599's escalation.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the route files under `src/app/[locale]/` that the finding names (their `generateStaticParams`/`dynamicParams`), the localised not-found page, the three e2e tests, one new unit test, `docs/tasks/TASK-617.md`, the TASK-617 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-10, E1, to the orchestrator, `open`:** the ruling's "with `dynamicParams` so other locales fall to the localised 404" cannot happen on Next 16.4.6. `src/app/[locale]/layout.tsx` exports `dynamicParams = false` (spec 003's locale gate), and Next takes a route's `dynamicParams` as false when **any** segment says false (`buildAppStaticPaths`, `segments.every(...)`), so `dynamicParams = true` on a page under `[locale]` is inert (`[segment]/[child]/[grandchild]/page.tsx` already says so). A locale path that is not prerendered is refused at the routing layer and answered by the **root** 404 (`src/app/not-found.tsx`), a real document in the x-default locale: `lang="en"`, the English letter, Home `/en` (checked in the preview build of run 48479972131, `_not-found.html`). So after this PR `/en/kwiaty-dla-firm` answers a real 404 and `locale-not-found` L33's `/en` case should turn green, but `/de/kwiaty-dla-firm` answers `lang="en"`, not `de`, and that case stays red. Options: (a) accept the x-default root 404 for paths a locale does not own and change L33's `/de` expectation to it; (b) answer the routing-level 404 in the URL's locale (the proxy already sends `x-fo-locale`, but reading it in `not-found.tsx` makes every page dynamic, because the root boundary renders inside every page; needs a spec 003 AC-8 amendment and a design for a dynamic `/_not-found`); (c) keep those paths prerendered but as real localised 404 documents (a `Suspense` boundary whose fallback is the letter: on the prerender path Next 16.4.6 records the 404 and keeps the HTML outside the boundary) and make `head-dash-scan` accept 404 for them, which reverses the ruling's "stop prerendering".
- **2026-12-10, E2, to the orchestrator, `open`:** "a flag-gated page is not prerendered while its flag is off" conflicts with CLAUDE.md "Country/partner go-live is a data flip in admin, never a code change", so it is not implemented (36 of the 52 paths: 28 plan pages under `subscriptions.open`, 4 `/{locale}/-reviews`, 4 `/{locale}/legal/reviews`). Because of the layout gate above, a path missing from the build's static params can never be served until the next build, whatever the flag says later. Today those paths are prerendered and revalidate hourly, so turning `subscriptions.open` on, or publishing the first review, shows the page within an hour. Filtered out at build, the page would need a redeploy, and with no `DATABASE_BUILD_URL` (the default, `Dockerfile` L74 to L81) the build reads every flag as off, so the page could never go live without a code change. Options: (a) accept redeploy-to-go-live (a founder call); (b) keep them prerendered and make the off state a real localised 404 document (the `Suspense` fallback of E1 (c)), with `head-dash-scan` expecting 404 for them while the flag is off; (c) render them per request. `head-dash-scan` L370 stays red on these 36 paths until this is ruled.
- **2026-12-10, E3, to the orchestrator, `open`:** the JavaScript-off tracking case (`tracking.spec.ts` L76) cannot be green on Next 16.4.6 while L23 keeps its 404. React's server renderer has no error boundaries, so a `notFound()` thrown outside a `Suspense` boundary fails the shell and Next answers `<html id="__next_error__">` with an empty body (`getErrorRSCPayload`, `app-render.js` L1286). Thrown inside a `Suspense` boundary on a per-request page, the body ships but the status stays 200: `renderToStream` sets no status for an error caught in a boundary (only `prerenderToStream` does, L5276), and L23 asserts 404. Options: (a) keep the 404 and accept the form after hydration only (mark L76 `fixme` with this reason); (b) serve the not-working page with status 200 and `noindex` (drops AC-7's 404); (c) a Next upgrade or patch that renders the not-found boundary on the server.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10: finding re-proved on the preview build of qa:sweep run 48479972131: 52 locale paths in `prerender-manifest.json` whose `.meta` says 404, e.g. `/de/kwiaty-dla-firm.html` is `<html id="__next_error__">` with `<body><div hidden=""><!--$--><!--/$--></div>` and scripts only. Cause for the 16 business and sent paths: Next keeps the `[locale]` layout's entry when a deeper `generateStaticParams` answers `[]` (no locale owns `kwiaty-dla-firm` or `blumen-fuer-firmen` while only `en` and `en-gb` have a business page). The `@header` slots' missing `generateStaticParams` is not the cause: Next merges every segment's answer, and the page's own is applied. Reproduced with Next's own `buildAppStaticPaths` in a unit test.
- 2026-12-10: `localeStaticParams()` answers `[{ locale: "" }]` for no owner, which Next drops; `tests/unit/locale-static-params.test.ts` red before (4 paths each), green after. Flag-gated pages and the tracking JS-off case escalated (E2, E3); the `/de` 404 language escalated (E1).

## Result

Partial, PR #820. Fixed: the 16 business and sent paths (`kwiaty-dla-firm`, `blumen-fuer-firmen` and their sent pages in every locale) are no longer prerendered. `localeStaticParams()` (`src/app/[locale]/locale-static-params.ts`) answers an empty-locale entry when no locale owns a route, because Next 16.4.6 keeps the `[locale]` layout's entries when a deeper `generateStaticParams` answers `[]`. Those paths now get the root 404 document (`lang="en"`, title, letter). Tests: unit 1 new file, 4 cases (`tests/unit/locale-static-params.test.ts`, Next's own `buildAppStaticPaths` over the route files), red before (4 paths per route) and green after; no e2e changed. Gates: typecheck, lint, format:check, i18n:check, check:no-db, codebase:map --check all exit 0. No local build or Playwright. qa:sweep run 48499879882 on `7ddf54c7b`: `locale-not-found` L33 `/en/kwiaty-dla-firm` green on desktop and mobile; still red until E1 to E3 are ruled: `locale-not-found` L33 `/de` (answers `en`), `head-dash-scan` L370 (36 flag-gated paths), `tracking` L76 (JavaScript-off form).
