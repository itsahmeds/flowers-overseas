# TASK-638 — Browser tests green after the two-row header; phone chips 44 px

Row: `TASKS.md` → TASK-638. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-638`; keep it current by editing this file, not the row.

## Binding

- Overnight sweep 2026-12-10, findings E2E-1 and UI-10 (`.claude/state/sweep-1210/qa.md`).
- Fix every browser test red on main's current base (after PRs 839, 847, 850) that no open task owns:
  product page tests belong to TASK-627, florist tests to TASK-629; pure screenshot diffs go to the
  combined baseline refresh; `cloudflare-edge` (staging) is reported, not fixed.
- Fix the page when it is wrong against its spec and boards; change a test only when an approved
  amendment or board changed what it should expect, and cite it in `## Self-review`.
- Spec 004 §5.3 tap targets: the phone hub chips and the country-selector chips are 44 px tall, with
  tokens; spec 043 and spec 004 first-screen bounds still hold.

## Read

- `.claude/state/sweep-1210/qa.md` (E2E-1, UI-10)
- `specs/004-design-system-layout.md` §5.3, `specs/043-site-clarity.md` first-screen bounds
- `docs/codebase-map.md`, then the ui and home areas

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-10, two `en` approval rows: withdrawn.** Raised for this task's first crawl fix (new
  `floristInbox.example.*` keys). TASK-635 (PR 854) fixed the same finding first with no new `en`
  key, so that commit was dropped and nothing is owed.
- **2026-12-10, admin scan against the cookie register (to the orchestrator; spec 012 owner): open.**
  `tests/unit/admin-scans.test.ts` (AC-6 source half) has been red on main since TASK-537 (PR 643)
  put the three `__Secure-fo-admin.*` cookies with `Path=/admin` into `src/config/cookies.ts`,
  which spec 012 T-23 requires. The scan counts that file as a public source. Either the scan
  exempts the register (a test change that needs a ruling) or the public notice stops listing staff
  cookies (TASK-537's open lawyer question (a)). Not changed here: it red-lines `test-unit`, so
  `build`, `container` and `lighthouse` skip on every PR until it is ruled.

## Progress

- 2026-12-10: worktree `../fo-wt-638`, row in_progress; draft PR opened to get a CI run on the current base.
- 2026-12-10: run 48572298074 (base cbc4e3ee1, includes 839, 847, 850) read and grouped by cause (PR 853).
  UI-10 fixed (CountryPicker `max-md:min-h-[40px]` gone). Crawl fix pushed. Two escalations open.
- 2026-12-10: run 48581128870 (head bbb71a230): shard 1 hit its 25 min limit, runner slow. TASK-635
  (PR 854) merged the same crawl fix; branch rebuilt on main without mine. One escalation open.

## Result

PR 853. The run on the current base (48572298074, base cbc4e3ee1 with PRs 839, 847 and 850) was
grouped by cause. Most of qa.md's E2E-1 list (sticky header, H1 at 1024, header-in-context,
corridor first screen and route line, action bar, consent banner, home-v3, basket 44 px) was
already green: TASK-628 and TASK-637 fixed it. What stayed red:
- **Crawl T-54** (English sample note on the de and pl florist guide): fixed on main by TASK-635
  (PR 854).
- **Unit `admin-scans` AC-6** (2 cases): escalated above. It also makes `build`, `container` and
  `lighthouse` skip on every PR.
- **Screenshots only**, for the combined refresh: pl `basket-gates` T-79 and `checkout-gates` T-39
  (e2e), the /de consent sheet (`consent-active`), and in visual the /de consent panel, /de footer,
  /de header, `listing-mobile` and payment pl and ar-XB mobile. This PR adds four phone hub
  baselines, because the chips are 4 px taller: `category-hub-mobile`, `occasion-hub-mobile`,
  `occasion-hub-grandparents-mobile` and `category-hub-empty-mobile`.
- **TASK-627's**: visual `product-mobile-picker` and the flaky e2e `photo-morph` T-9.
- **Not a cause**: T-43's country hub "primary action in view" ✘ marks are `test.fail()` expected
  failures.
- **`cloudflare-edge`**: not red on this base.

Built here: UI-10. `CountryPicker` chips are 44 px in every variant (the hubs' flat picker and
the header selector were 40 on phones). One unit case was added
(`tests/unit/first-screen-targets.test.tsx`, flat and selector): red with the old class, green
after. No local build or browser run: CI is the browser proof.
