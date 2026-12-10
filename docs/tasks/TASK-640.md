# TASK-640 — Combined screenshot refresh after the 12-10 builds

Row: `TASKS.md` → TASK-640. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-640`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### BASE-1: one combined screenshot refresh after the 12-10 builds
- Refresh every stale baseline (visual, consent-active, e2e baseline cases) through `.github/workflows/visual-baselines.yml` with `e2e` inputs, after TASK-636 part 2 (de/pl shown) and TASK-639 merge. Known stale: pl basket and checkout, /de consent sheet and panel, /de and /pl footer and header with notice bar, `listing-mobile`, payment pl and ar-XB mobile, the four hub/category phone boards (44 px chips), product page boards (TASK-627), picker row. Look at every image; refuse any that shows a layout fault rather than a planned change (that becomes a finding). Rendering-noise-only diffs keep their bytes.

Start after TASK-636 part 2 and TASK-639 merge.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: baseline images, the visual manifest, the e2e sha256 list, `docs/tasks/TASK-640.md`, the TASK-640 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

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

- 2026-12-11: worktree on origin/main 4c903f35d; draft PR opened with `ci:full` to read which visual, consent-active and e2e screenshot cases fail on main's base. Next: render through `visual-baselines.yml` with `e2e` inputs, look at every image.
- 2026-12-11: ci run 48651012368 on 8b594fd5b: `visual` 148 passed, `consent-active` 68 passed, all four e2e baseline cases per project passed; only `test-unit` red (`admin-scans`, held for the founder). Render run 48651115687 (`update=changed`, e2e basket-gates + checkout-gates, grep `baselines`) rewrote one image, `country-shop-desktop`, with failed product photos: refused. Nothing stale; no image committed.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

**BASE-1 is not real on current main (4c903f35d): no baseline is stale, so no image is committed.** PR 867. Re-proved on main's base with `ci:full`, ci run 48651012368 on head 8b594fd5b: `visual` 148 passed (0 failed), `consent-active` 68 passed, and the e2e screenshot cases (`basket-gates` "basket baselines" and `checkout-gates` "baselines", en-gb and pl, on `e2e-desktop` and `e2e-mobile`: 8 cases, 52 PNGs) all passed. The listed stale images were evidently refreshed by the tasks that moved them (TASK-636 part 2, TASK-639, TASK-642). Render run 48651115687 (`visual-baselines.yml`, `update=changed`, `e2e=tests/e2e/basket-gates.spec.ts tests/e2e/checkout-gates.spec.ts`, `e2e_grep=baselines`): 148 visual and 8 e2e cases passed; the e2e sha256 list it produced is identical to the committed one (52 of 52 PNGs byte-identical); it rewrote exactly one visual image, which I looked at and refused (below). Images changed: visual 0, pseudo-rtl 0, consent-active 0, e2e 0. Proof on the head: `pnpm visual:baselines --verify tests/visual/__screenshots__/visual-baselines-manifest.json` says 309 committed linux baselines match byte for byte (exit 0); `shasum -a 256 -c tests/e2e/__screenshots__/e2e-baselines.sha256`, 52 OK (exit 0). Only `test-unit` is red (`tests/unit/admin-scans.test.ts` AC-6, two cases), the known red held for the founder. No local build, Playwright or server was run.

**Refused image (finding, for a later row):** `tests/visual/country-shop.spec.ts` "the shop root at 1440px matches country-shop-desktop", run 48651115687: the regenerated `country-shop-desktop.png` (8.4 % of pixels changed) shows at least five product cards (Baltic Dawn, Baltic Dawn + Vase, the first card of the third row, Field of Gold + Chocolates, Garden Crate) with a blurred placeholder and the alt text instead of the photograph, i.e. the image requests failed on that runner. The same case passed against the committed baseline in ci run 48651012368, so this is a transient media-origin failure, not a page change. The fault behind it: `tests/support/settle-images.ts` treats a failed load as terminal, so an update run writes a baseline with broken photos and a compare run fails red with no hint that the cause is the network. Suggested fix: in update mode (or always, for `main`-mode shots) refuse to shoot when any image in the subject reached the failed state, naming the URLs.
