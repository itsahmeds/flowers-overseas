# TASK-410 — Search gates: the timed fixture query set (p95 at most 50 ms, index build at most 300 ms, load average printed), Lighthouse on `/en/search?q=roses&to=pl` and every Lighthouse URL's script against `main`, axe on every §2.7 state at 390 and 1440 px, the header form, the open listbox and `/admin/search`, `<bdi>` and 44 px targets

Row: `TASKS.md` → TASK-410. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-410`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 045 approved by the founder 2026-10-24 ("search ok, strong boost"), as amended by §14 A-orchestrator-2026-10-24 (design PR 404): no default search country, a search with no country goes through the chooser (spec 004 §14 A-founder-2026-10-24a, AC-73), "Did you mean" only on zero results, the header search is an icon opening a panel form. §13 Q14 and Q15 are open; their defaults bind until the founder answers. Build from the spec text on `main` once PR 404 has merged.
- **Self-review (founder 2026-10-22):** `## Self-review` in the PR with every owned AC at file:line and its test, the mutation that turned each AC assertion red, and, where the class keeps the breaker, the awkward cases. CI green on the head SHA. `pnpm gates:cheap` block pasted.
- **Countries are data** (founder 2026-10-24): no country literal, no `DEMO_DESTINATION_ISO2`, no `defaultSearchDestination` under `src/modules/search/` or the search routes. Never read IP, `cf-ipcountry`, `Accept-Language` or `fo_dest` to decide what to show (ADR-0006).
- **Class (DoD §4): review-only** (tests and gates). The spec's one gates task: Lighthouse, axe, the timing set and the `<bdi>` check run once here, not in every page task. A defect it finds in a page becomes a new row.
- AC-28 (T-28): CI only, the timed fixture set (50 queries per locale, four locales, warm index) with the runner's load average printed; Lighthouse on `/en/search?q=roses&to=pl` (LCP under 2,000 ms, CLS under 0.05, script at most 131,072 B) and every Lighthouse URL's script at most `main`'s.
- AC-29 (T-29): axe zero serious or critical on every §2.7 state at 390 x 844 and 1440 x 900, the header form, the opened listbox (slice 2, config true in the test) and `/admin/search` with data and empty; `<script>alert(1)</script>` as text inside `<bdi>`; every control at least 44 x 44 CSS px.
- Take the build slot only for the Lighthouse URL addition if CI cannot judge it; say so in `## Result`.

## Read

- `specs/045-site-search.md`: `## 0. Index` first, then only the sections named here
- `docs/codebase-map.md`
- spec 045 §2.11, §6, §8 (accessibility), AC-28, AC-29
- the Lighthouse URL list and the axe suite under `tests/`

## Carry-forwards

One dated bullet per `/review`, newest last.

- 2026-12-08 (I410, self): **axe `nested-interactive` (serious) on the open suggestions listbox**:
  each `li[role=option]` holds an `<a>` (`src/modules/ui/search/SearchSuggest.tsx` L278 to L299, the
  shape AC-44 and `tests/e2e/search-everywhere.spec.ts` L179 word), flagged on every option at 390 and
  1440 px. `tests/a11y/search.spec.ts` marks the listbox case `test.fail` until a new row fixes the
  options (and AC-44's "each an `<a>`" with them); the marker then goes. Needs a row.
- 2026-12-08 (I410, self): **`/admin/search` axe (data and empty) not written**: the a11y job serves
  the preview build with `.env.example` (no admin session, no database), so the page redirects to
  sign-in. Needs an admin-session harness on a throwaway database; AC-29's admin half stays open.
- 2026-12-08 (I410, self): **"every Lighthouse URL's script at most `main`'s"** is held only by
  `budget:client-js` against `tests/fixtures/seo/bundle-baseline.json` with a 5 120 B allowance over
  the prerendered set; AC-44/AC-46 word `main` plus 512 B, and the dynamic search URLs have no
  prerendered document to measure. A per-URL Lighthouse comparison against `main` does not exist.
- 2026-12-08 (I410, self): **"Date hides some"** is not reachable on a built site (no destination
  takes delivery dates), so its axe case is absent; it joins the file when a destination opens dates.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-08 (I410): timed fixture set (`tests/fixtures/search/timing-queries.json`,
  `tests/integration/search-timing.test.ts`) and the two search URLs in the Lighthouse set, PR 676
  draft. Next: `tests/a11y/search.spec.ts` run once on a local build in the slot.
- 2026-12-08 (I410): `tests/a11y/search.spec.ts` written (axe per state and size, header, listbox,
  accessible name, `<bdi>`, 44 px). Next: the local run, gates, ready.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

[PR 676](https://github.com/itsahmeds/flowers-overseas/pull/676). **Integration (CI's
`test-integration`):** `tests/integration/search-timing.test.ts` over the committed
`tests/fixtures/search/timing-queries.json` (50 queries in each of `en`, `en-gb`, `de`, `pl`,
rotating `to=pl`, `to=de` and none): p95 of `search()` on a warm index at most 50 ms over three
measured passes (600 searches), median of three index builds at most 300 ms, each printed with the
load average. Local, 2026-12-08 10:58: p95 8.30 ms, build median 176.28 ms, load 3.80 2.85 2.89 on
8 cores (CI is the gate of record). **Lighthouse:** `/en/search?q=roses&to=pl` and
`/en/search?q=roses` join `tests/fixtures/seo/lighthouse-urls.json` under the 131 072 B script entry
(pinned in `tests/unit/lighthouse-budgets.test.ts`); not run locally. **a11y:**
`tests/a11y/search.spec.ts`, 21 cases: axe on eight states (empty, too short, results, no results,
each with and without a destination where reachable; rate limited) at 390 x 844 and 1440 x 900, with
every control in `<main>` and the header form at least 44 x 44 px; the header form at both sizes and
its accessible name; the open listbox (expected failure, carry-forward); the script query as text in
`<bdi>` with no dialog. Run once on a local clean-env build in the build slot (the new spec needed a
real page to be judged): 21 passed, 2 of them the expected listbox failures; the 44 px check went red
with the minimum raised to 400 px. Carry-forwards above.
