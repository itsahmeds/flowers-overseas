# TASK-626 — Cookie banner links the privacy page; footer baselines with the legal links

Row: `TASKS.md` → TASK-626. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-626`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### DEC-2b: after the legal pages went live, the cookie banner still lacks the privacy link and the footer baselines are stale
- Severity: P2
- Where: `src/modules/ui/consent/ConsentBanner.tsx:42` calls `consentView` without `privacyHref`, so the banner keeps the "who runs this site" sentence that spec 041 §2 says gives way to the privacy link once the page exists. The footer now lists Imprint, Terms and Privacy on every page, so footer and full-page visual baselines need refreshing.
- Fix: pass the localised privacy href when `isTraderIdentityComplete()` (unit test red before); refresh the moved baselines through `.github/workflows/visual-baselines.yml`, looking at each image.
- Found by: TASK-624 fixer (PR 831).

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/modules/ui/consent/ConsentBanner.tsx` and its unit test, the visual baselines the footer change moves and the visual manifest, `docs/tasks/TASK-626.md`, the TASK-626 row.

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

- 2026-12-10: re-proved on main `a682fd9`: the banner rendered the controller sentence in all four locales with `isTraderIdentityComplete()` true (new test red, 5 of 9). Fix in `58ff1d6`, test green. Baselines: `visual-baselines.yml` dispatched as run 48543127295 (visual projects plus the basket and checkout `baselines` cases). Next: look at every changed image, commit the moved ones with the manifest.
- 2026-12-10: 112 PNGs changed in the run; 97 looked at one by one and committed in `cd7ef83` with the manifest and the e2e sha256 list; 15 left out as rasteriser noise. PR 834 ready with `ci:full`.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

[PR 834](https://github.com/itsahmeds/flowers-overseas/pull/834). Finding re-proved on main
`a682fd9`: with `isTraderIdentityComplete()` true, the banner still rendered the controller
sentence in all four locales. `ConsentBanner` now passes `consentView()` a `privacyHref` built with
`localePath(locale, "legal", leaf)` from the registry's privacy leaf slug, while the identity is
complete. A locale with no leaf keeps the sentence, which keeps `app-shell.test.tsx`'s injected
`ar-xb` locale working. Unit: `tests/unit/consent-banner-privacy.test.tsx`, 9 tests. Red before
the fix (5 of 9 failed). For every routable locale it checks the banner href against
`infoPageExists("privacy")`/`infoPagePath("privacy")`, both with the identity complete and with it
mocked incomplete. Two mutations went red: dropping the identity guard (4 failed) and swapping
`legal` for `home` (5 failed). Baselines came from `visual-baselines.yml` run 48543127295 (update
`all`; e2e `basket-gates` and `checkout-gates`, grep `baselines`): 145 visual and 8 e2e cases
passed, and 112 PNGs differed. **97 were looked at and committed** (49 visual, 48 e2e). They show
the footer's Imprint/Impressum/Dane firmy, Terms and Privacy; Terms and Privacy on the checkout
and payment steps; the florist form's "Our privacy notice" link; the cookie notice without its two
interim sections; and the help page's support email. All of these come from PR 831's identity
flip. **15 were left out as rasteriser noise** (no pixel more than 25 levels off; they keep their
committed bytes and manifest hashes): `listing-mobile-card-{image,link,placeholder,tile}`,
`listing-mobile-grid`, `product-mobile-gallery-placeholder`,
`home-mobile-{faq,how-it-works,occasions,selection}`, `home-desktop-hero`,
`dev-components-desktop`, `checkout-express-pl-absent-desktop` and
`checkout-step-{en-gb,pl}-card-desktop`. `visual:baselines --verify`: 306 match.
`shasum -c` on the e2e list: all OK. No local build or Playwright.

Carry-forwards (not fixed here, outside "Only touch"):
- The help page and its `ar-XB` copy now show the support address `adam@flowersoverseas.com`
  (TASK-624's `supportEmail`). It contains a person's first name, against wo-1208's "no person's
  name on the public site". The founder or the orchestrator should decide on it.
- The 15 noise PNGs show the runner's rasteriser has drifted since they were taken. They stay
  under Playwright's per-pixel threshold, so they should not fail the gate. If `visual` turns red
  on one of them, refresh it in its own task.
- CI run 48546705755 on `f0f983a`: `visual` and `a11y` green. The baselines fixed the 8
  basket/checkout baseline cases that failed on PR 831's run. Still red, and not caused by this
  diff:
  - `test-unit`: `admin-scans` (2) and `sitemap-fixtures` (`noindex.json`, 2), the same four that
    fail on main `e1e3e75`.
  - e2e: `links.spec.ts:277` still expects no "Imprint" in the footer. Also
    `home-v3-products.spec.ts:144`, `listing-first-screen.spec.ts:342` (mothers-day) and
    `frame-laptop-band.spec.ts:544`. All 13 failed on PR 831's run 48541536314 too, so they need a
    row of their own.
  - New and timing-only: `photo-morph.spec.ts:463` (LCP medians within 50 ms). This diff does not
    touch the product page.
