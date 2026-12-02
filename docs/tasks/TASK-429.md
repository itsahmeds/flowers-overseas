# TASK-429 — Page weight before first paint, for the LCP margin: carried from TASK-427 (its fixture lever 2 approved; homes measure 1899 to 1965 ms, the page is now the limit), cut the work before first paint (the 222 KB raw document, the 105 KB raw stylesheet that holds every route's utilities, the script chunks and fonts that land in that window) so every Lighthouse-measured page is at or under 1800 ms on two CI runs, budget unchanged, no visible design change

Row: `TASKS.md` → TASK-429. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-429`; keep it current by editing this file, not the row.

## Binding

- Spec 004 AC-24: the LCP budget is 2000 ms on every page Lighthouse CI measures. The budget is not raised and no assertion is loosened: no `aggregationMethod` change, no URL removed, no fixture change that hides real cost.
- **Target, carried from TASK-427 (PR 436, its `## Result`):** every measured page at or under 1800 ms on the fastest of three, on **two** CI runs on the PR's head. Report each URL's number from both runs in the PR body, with the run ids.
- **Where the time is** (TASK-427, 2026-11-01): with the fixture's encode queue gone (lever 2, approved by the orchestrator 2026-11-01 under the founder's delegation), homes land at 1899 to 1965 ms, `/poland/flowers` at 1865 and 1867, corridors up to about 1837. The observed first paint (the hero is the LCP) comes about 145 ms of main-thread work after the stylesheet; in that window the small script chunks and the Fraunces files land and enter Lantern's LCP graph. The document is 222 KB raw and the stylesheet 105 KB raw (every route's utilities in one sheet), both uncompressed in the measurement's byte count.
- **Levers, shared causes first:** less document (duplicated flight payload, inlined data the first paint does not need), a smaller or split stylesheet (per-route CSS, unused utilities), fewer or later script chunks before first paint, font loading that stays out of the LCP window. A hero-only change does not close this task: home v3 (TASK-386, PR 425) may replace the hero.
- **Keep:** TASK-411's AVIF q40 phone crop and stylesheet order; TASK-427's thread-pool encode. Spec 004 A1's client script budget (`budget:client-js`) still holds.
- **No visible design change:** every page matches its `docs/design/` artboard; the visual job stays green with no new baselines, unless a change is invisible and the refresh says so in the PR.
- **Gates:** `pnpm gates:cheap` block in the PR. Lighthouse is CI's; take the build slot only for a deliberate local measurement and report the load average beside it (DoD §2, §3). Review-only (performance), so `## Self-review` names the mutation for each byte or budget assertion it adds.

## Read

- `specs/004-design-system-layout.md`: `## 0. Index`, then AC-24
- `docs/tasks/TASK-427.md` (PR 436 branch until it merges): Progress, Escalations and Result; `docs/tasks/TASK-411.md`
- `lighthouserc.*` and the Lighthouse job in `.github/workflows/ci.yml`; `scripts/seo/brotli-origin.ts`
- `app/[locale]/layout.tsx`, the global stylesheet and the Tailwind config; `docs/codebase-map.md`

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-02: baseline measured locally on 108c2c7b2's tree (origin/main bb20b360c), clean-env build, `next start` behind the Brotli origin, LHCI collect x3 per URL with the CI config (numbers in the PR body with load averages). Lantern debug traces (`LANTERN_DEBUG=1`) show where the simulated LCP goes: on HTTP/1.1 with six connections every request that finished before the observed paint shares the 1.6 Mbps link, and LCP is the end of the last one. On `/en/help` the last one was Fraunces 300 italic (17.8 KB), fetched only for the footer sign-off. Also found: `PlanBuyForm` and `InboxRefresh` shipped in the localised layout's chunk on every page through the catalog and partners indexes; `BusinessForm` ships on every `[segment]` page (help, how-it-works, corridors, for-florists) because the business page is a branch of that route. The stylesheet is 180 KB raw now (105 KB at TASK-427); restricting its sources to what the localised routes import saves only 13 KB raw / 1.2 KB Brotli, so it was not taken.
- 2026-12-02: lever 1 (`perf(ui)`): the sign-off draws from the matched local italic faces until hydration (`data-fo-footer-face`, `FooterFaceRelease`), so its italic file leaves the first paint on every page whose only italic is the sign-off. A `content-visibility: auto` version measured the same gain but blanked the sign-off in full-page screenshots, so it was dropped. Lever 2 (`perf(web)`): `PlanPage` and `InboxRefresh` imported by path, out of the indexes. Next: rebuild and measure.
- 2026-12-02: after-measurement (same method, same machine, load 1.5 to 6.9 at each URL's start): every text-LCP page whose only italic is the sign-off fell about 150 ms on all three runs (1832 to 1836 to 1679 to 1685); the pages whose heading carries the italic phrase (homes, listings, for-florists) are unchanged, as they must be; image-LCP pages here are bimodal (about 2.2 s or 2.8 s) because this Mac reaches the production media origin at 140 ms RTT, so their local before/after is noise. A test pins the layout's client modules. Railway-style clean build run before ready.
- 2026-12-02 (PR 616, heading font): measured on d51ee9edc (main after PR 614): homes and listings are **image**-LCP (a product card photo, `a.group > div.photo img`), not heading-LCP; for-florists is heading-LCP at 1834 to 1855 ms. Every one of them fetched the 17,851 B Latin italic before its observed LCP. Lever: a third Fraunces 300 italic file, `fraunces-300-italic-em.woff2` (11,176 B: the alphabet, the German and Polish letters, ` .,!?'’-–…`), first in a new italic stack `--font-display-em` that the heading phrase and `display-em` use; the Latin italic stays for any other character. Not preloaded: A21 clause 3 says "never preload the italic". Next: after-measurement.
- 2026-12-02 (PR 616): the for-florists headings set their phrase through `font-display` and the browser's italic `em`, so they still reached the Latin italic; they now name `[&_em]:font-display-em`. After-measurement (same method, load 1.5 to 2.1 at each URL's start): for-florists en 1834 -> 1695 ms, pl 1837 -> 1694 ms on all three runs; homes and listings unchanged within the media-origin noise (image LCP); `/en/help` 1683 -> 1685 (control). Every measured page now fetches `fraunces-300-italic-em` (11,487 B transfer) and not the Latin italic (17,851 B).

## Result

PR 614. Two shared levers, no visible design change, budget and assertions unchanged. (1) The footer sign-off's Fraunces 300 italic waits for hydration (`data-fo-footer-face` on `<html>`, an unlayered rule under `@media (scripting: enabled)` in `src/app/globals.css`, `FooterFaceRelease`): the 17.8 KB italic file leaves the first-paint window of every page whose only italic is the sign-off (11 to 13 of the 25 measured URLs). (2) `PlanPage`/`PlanBuyForm` and `InboxRefresh` no longer ride the catalog and partners indexes into the localised layout's chunk (5.2 KB raw, 1.5 KB Brotli off every page). Tests: unit, `tests/unit/footer-face.test.tsx` (6 cases) and `tests/unit/layout-client-graph.test.ts` (1 case), each red under its mutation. Local Lighthouse, fastest of three: text-LCP pages 1832 to 1836 -> 1679 to 1685 ms; homes and listings unchanged (their headings use the italic); image-LCP pages are dominated locally by the production media origin's 140 ms RTT and are not evidence either way.

**Carry-forward (DoD 3):** the 1800 ms target is judged on two CI runs on the PR's head; until then it is not met. What is left for image-LCP pages (homes 1899 to 1965 in CI at TASK-427): the cross-origin hero pays DNS, TCP and TLS in Lantern (about 675 ms of the chain), and the italic is needed by their headings, so the remaining page-side levers are small: `BusinessForm` ships on every `[segment]` page (help, how-it-works, corridors, for-florists; 2.75 KB Brotli, one request) because the business page is a branch of that route and needs its own route to leave; the stylesheet grew from 105 KB to 180 KB raw since TASK-427 (splitting by route import graph saves only 13 KB). Pre-existing reds seen on files this diff does not touch: `deferred-set.test.tsx` (seven client modules unlisted, among them `BusinessForm`, `PlanBuyForm`, `ExpressCheckoutPanel`), `site-footer.test.tsx` (the corporate-flowers footer link) and `catalog-indexability.test.ts` (TASK-434 owns main's reds).

PR 616 (heading font). Fraunces 300 italic gets a third `unicode-range` file, `fraunces-300-italic-em.woff2` (11,176 B against the Latin italic's 17,540 B; the alphabet, the German and Polish letters, ` .,!?'’-–…`; same instance, so the same glyphs), first in a new italic stack `--font-display-em` that the `display` utility's `em`, the `display-em` utility and the for-florists headings use. The Latin italic is unchanged and still serves any other character, so nothing renders differently; the font budget lines now charge the new file too (71,612 B of 92,160). Not preloaded: spec 004 A21 clause 3 forbids preloading the italic. Tests: unit, `tests/unit/fonts-heading-em.test.ts` (8 cases, among them every `<em>` and starred phrase of the en, en-gb, de and pl catalogues and content pages covered), one case per locale in `tests/unit/florists-pages.test.tsx`, and the face counts in `fonts.test.ts` and `client-js-budget.test.ts`. Local Lighthouse, fastest of three: for-florists 1834/1837 -> 1695/1694 ms; homes and listings are image-LCP (a product card photo) and stay at about 2.2 s locally, where the production media origin's RTT dominates.

**Carry-forwards:** (1) DoD 3: the 1800 ms target is judged on two CI runs on PR 616's head. (2) `/pl/dla-kwiaciarni` measures CLS 0.1213 on all runs before and after this PR (pre-existing; not font-related, the value is identical). (3) Homes and listings: the remaining LCP cost is the product card photo, not a heading font. (4) The italic in `BasketView` (`display … italic`) still uses the roman stack and so the Latin italic; it is no measured page.
