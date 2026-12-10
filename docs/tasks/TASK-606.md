# TASK-606 — Info, footer, consent, schema and single e2e reds triaged and fixed

Row: `TASKS.md` → TASK-606. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-606`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### QA-7: info, footer, consent, schema, tracking robots and other single reds
- Severity: P2
- Where: various (see TASK-578 Result)
- Proof: e2e `info-pages`, `info-pages-crawl`, `footer`, `consent-banner`, `schema`, `head-dash-scan`, `honesty`, `tracking`, `locale-not-found`, `florist-surface`, `basket-gates` and `checkout-gates` (no linux baselines).

For each red test named above (assertions in `docs/tasks/TASK-578.md` `## Result`): decide whether the app is wrong or the test was left behind by a later approved design (cite the `docs/design/` file or spec amendment). Fix the app where the spec and design still want the tested behaviour; update the test only where an approved later change made it stale, and say which in `## Result`. Never weaken an assertion to go green. Do not build or run Playwright locally: prove green with the `qa:sweep` label on your PR (CI run), at most three runs.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the files each QA-7 test's suspect line names, `messages/*.json` (no new copy without the copy rule), the e2e files QA-7 names, linux baselines under `tests/e2e/__screenshots__/` via the refresh job only, `docs/tasks/TASK-606.md`, the TASK-606 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-10, to the orchestrator, `open`:** `locale-not-found` and `head-dash-scan` are one app fault, CRAWL-1, still live after TASK-599 (its own escalation is open). The build prerenders paths whose page always calls `notFound()` (business and sent pages in locales that do not own the segment, the flag-gated subscription, reviews and review-policy pages), and Next 16.4.6 serves those as `<html id="__next_error__">` with no `lang` and an empty body. The fix is in the route files (`generateStaticParams` on the `@header` slots of `kwiaty-dla-firm`, `blumen-fuer-firmen` and their sent pages, and a decision on prerendering flag-gated pages), outside this task's Only touch. It needs a row of its own.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10: failure detail read from qa-sweep run 48437008365's job logs and the `qa-e2e-1` JSON report. Seven stale tests updated (consent, tracking, info-pages, info-pages-crawl, florist-surface x2, honesty, schema); PR #803 draft. Footer next, then head-dash-scan and locale-not-found traced to CRAWL-1.
- 2026-12-10: qa:sweep run 1 (48466300300, `cae5f8cbe`): eight of the nine updated tests green; `tracking` passed its robots step and failed on the form `action` (TASK-339 server action). Fixed; run 2 next.
- 2026-12-10: qa:sweep run 2 (48479972131, `785c3ea52`): `tracking` L23 green in both locales and both projects. The new JavaScript-off case (L76) is red: with JavaScript off the not-working page has no lookup form (the CRAWL-1 shell), an app fault recorded below. Done; no third run needed.

## Carry-forwards from this task

- **CRAWL-1 (app, P1):** `locale-not-found`, `head-dash-scan` and the new `tracking` L76 (JavaScript off: the not-working page at `/{locale}/track/{token}` renders no lookup form, so AC-7's "the body offers the lookup form" fails for a visitor or crawler without JavaScript) stay red; see Escalations. 52 prerendered locale paths answer 404 (16 business and sent pages in non-owning locales or with no de/pl page, 28 subscription pages, 4 reviews pages, 4 review-policy pages), and `/en` and `/de/kwiaty-dla-firm` are the `__next_error__` shell.
- **e2e screenshot baselines:** `basket-gates` L229 and `checkout-gates` L378 have no `linux` baseline, and no job can make one: `.github/workflows/visual-baselines.yml` renders only `pnpm test:visual` (the `visual` and `pseudo-rtl` projects), never the `e2e-*` projects whose `__screenshots__` these tests write. The job needs an e2e option (or the shots move to `tests/visual`); a `.github` change outside this task. Mac shots are never committed.
- **Translator (de, pl):** the help page drafts do not link the business page (spec 048 AC-6); the cookie register purposes for the staff sign-in rows (`consent.cookies.signInReturn`, `csrf`, `staffSession`) and the category names on `/de/rechtliches/cookies` and `/pl/informacje-prawne/cookies` render English; the de menu entry "Sympathy" is English. No German or Polish was written here.

## Result

PR #803. Every QA-7 test was traced to its failing assertion in qa-sweep run 48437008365 (job logs and the `qa-e2e-1` JSON report). No app file changed; no assertion was loosened: each updated expectation names the one value the cited change produces, and three gained a planted case that is red with the change removed.

| Test | Verdict | Cause and citation |
|---|---|---|
| `consent-banner` L310 | stale, updated | `_ga` is 365 days since spec 023 AC-32 / §13 Q7 (approved 2026-10-24, TASK-491). Now read from `_ga`'s own row: `365 days`. No consent wording changed. |
| `tracking` L23 (en-gb, pl) | test wrong and stale, updated | (1) Next 16 inserts `<meta name="robots" content="noindex">` for every `notFound()` (`make-get-server-inserted-html.js`), so the page has two robots metas and the strict locator threw: now exactly one `noindex,nofollow` and none without `noindex`. (2) Run 1 then showed the form had no `action="/{locale}/track"`: since TASK-339 (spec 018 AC-8) the lookup form posts to the bound server action `lookupTrackingAction`, which redirects 303 to `/{locale}/track?sent=1`. Now: `form[data-fo-track-lookup]` with both fields, bodies compared without the action's per-render hidden fields (green in run 2). New JavaScript-off case L76 submits the form and must land on `/{locale}/track?sent=1`: **red, app** (no form in the JS-off document; CRAWL-1). |
| `info-pages-crawl` L161 (en, en-gb help) | stale, updated | Spec 048 AC-6 / §13 Q8 (TASK-479): the help page links the business page. Expected per locale, with its href. |
| `info-pages` L256 (de, pl cookies), L317 (en, en-gb cookies) | test wrong, updated | The relay scan joined two table cells (`__Secure-fo-florist.callback-url` and "…take you back…", the cookie register since TASK-537) into one sentence. Cells are now blocks; planted "Our florist takes your order." in one cell still fails. Legal text untouched. |
| `florist-surface` L74 | stale, updated | `/demo/vendor-inbox/` is not in AC-2; spec 007 §14 A6 and plan/02 §7 resolve a trailing slash by a permanent redirect to the bare URL. Now 301/308 to `/demo/vendor-inbox`, which is a 404. |
| `florist-surface` L269 | test wrong, updated | A non-indexing deployment (every CI origin, spec 007 §6) announces no sitemap URL, so "> 0" could never hold. Now walks every level and, when empty, requires `robots.txt` `Disallow: /` (the `sitemap.spec.ts` rule). |
| `honesty` L51 (/de) | test wrong, updated | The "German shop name" pattern matched "Blumen Anlässe", two menu entries joined by `innerText`. Now matched within one line; planted "Blumenhaus Müller" and "Blumen Kowalski" still fail. No German changed. |
| `schema` L514 | stale, updated | Spec 008 24 per page (§14 A-founder-2026-10-24a, TASK-390): 15 roses are one page, `?page=2` is a 404. Paged fixture is the 50 mixed flowers (as TASK-603's `listing-depth4-params`). |
| `footer` L117 (/en) | test wrong, updated | The postcode outside the footer was Next's flight payload (the colophon and the Organization JSON-LD serialised again). The flight is now counted apart: no more postcodes than the allowed nodes hold; the document outside them must hold none. |
| `head-dash-scan` L370 | app (CRAWL-1), left red | 52 prerendered paths answer 404 where the test requires 200. See Escalations. |
| `locale-not-found` L33 | app (CRAWL-1), left red | `/en` and `/de/kwiaty-dla-firm` are `<html id="__next_error__">`. See Escalations. |
| `basket-gates` L229, `checkout-gates` L378 | no baseline job, left red | See carry-forwards. |

Gates: `typecheck`, `lint`, `format:check`, `i18n:check`, `check:no-db`, `codebase:map --check` exit 0. No unit file touched. No local build or Playwright. CI proof: qa:sweep run 2, 48479972131 on `785c3ea52`. Green there: `consent-banner` L310, `info-pages` L256 and L317, `info-pages-crawl` L161, `florist-surface` L74 and L269, `honesty` L51, `schema` L514, `footer` L117, `tracking` L23. Red: `head-dash-scan` L370, `locale-not-found` L33, `tracking` L76 (CRAWL-1), `basket-gates` L229, `checkout-gates` L378 (no baseline job).
