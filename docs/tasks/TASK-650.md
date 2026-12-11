# TASK-650 — LCP and listing image transfer back under the Lighthouse budgets

Row: `TASKS.md` → TASK-650. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-650`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### LH-3: LCP 2 001 to 2 260 ms on homes, listings and products (budget 2 000 ms)
- /en 2001, /en-gb 2014, /de 2006, /en-gb/poland/flowers 2085, product pages 2172 to 2260 (all three runs over). The LCP element is the first card image (homes, listings) or the first gallery photo (products); it is already `loading="eager" fetchpriority="high"`, served from `media.flowersoverseas.com`, a second origin with no `preconnect` in the page. Try a preconnect (or preload of the LCP image) and anything else in the LCP chain; prove under the budget on CI. Never raise the budget. Found by: TASK-648.

#### LH-4: image transfer 260 KB on /en/poland/flowers and /en-gb/poland/flowers (budget 204 800 B)
- Both listings load 45 card images. Cards below the fold should not load at first paint (lazy loading, smaller first page, or right-sized srcset). Never raise the budget. Found by: TASK-648.

Launch blocker. Never raise a budget; prove on CI's lighthouse job.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the root layout head, the product card and gallery image code, the listing grid, their tests; never lighthouserc.json, `docs/tasks/TASK-650.md`, the TASK-650 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-11 — LH-3 cannot be closed inside this brief's files: the LCP image has to come from the
  site's own origin (orchestrator/founder; answered 2026-12-11 by the orchestrator under the
  founder's delegation of 2026-10-31: option (A), the only-touch list widened to `next.config.ts`,
  `src/lib/media-origin.ts`, `src/modules/ui/media/loader.ts` and their tests;
  `docs/decisions/2026-12-11-lcp-image-site-origin.md`).** Re-proved on main from run `48677522775`, and
  the finding's premise is half wrong: the media origin **is** preconnected (a `Link: <…>;
  rel=preconnect` response header on every document since TASK-138, `src/lib/media-headers.ts`)
  and the LCP image **is** preloaded from `<head>` with `fetchpriority=high` (`MediaAsset`'s
  `preload()`). Neither moves the number, because CI's Lighthouse (12.6.1, `throttlingMethod:
  simulate`) does not model either: its Lantern `ConnectionPool` estimates connection reuse with
  `forceCoarseEstimates: true` (the first request to an origin always opens a fresh connection),
  `DNSCache` charges 2 RTT for a host's first lookup, and `NetworkAnalyzer` says so in a comment
  ("Origin was preconnected, which we don't have instrumentation for"). So the first card or
  gallery photograph pays DNS 300 ms + TCP 3 × ~86 ms + TLS ~172 ms before its first byte on
  `media.flowersoverseas.com`, where a request to the document's origin pays none of the DNS or
  TLS. The evidence that this chain is the limit and not the other bytes: runs in which no other
  image finished before the observed LCP still measured 2 100 ms (`/en`), 2 134 and 2 184 ms
  (`/en-gb/poland/flowers`), 2 216-2 349 ms (`/de/polen/produkt/amber-hour`); text-only pages
  measure 1 553-1 766 ms. It is TASK-138's finding again: the founder's option (a) of 2026-10-03
  put the home's LCP image (`hero` slot) on the site origin, and the v3 home, the listings and the
  product page have since made a bucket photograph the LCP element. **Options:** (A) serve the
  page's one `priority` image from the site origin through a fallback rewrite `/media/:path*` →
  `${MEDIA_ORIGIN}/media/:path*` (same object keys, the existing `/media/*` immutable header,
  Cloudflare caches it at the edge, no committed bytes), the loader returning the site path for
  `priority` only — touches `next.config.ts`, `src/lib/media-origin.ts` and
  `src/modules/ui/media/loader.ts`, outside this brief, and widens the founder's "every other
  photograph stays on the bucket"; (B) commit every priority variant under `public/media/` — every
  product's first photograph, past the 6 MB committed-bytes cap; (C) nothing in the repository:
  the budget stays red. Recommended: (A). Not improvised here. The LH-4 half ships in PR #879.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-11: LH-4 — every non-priority card photograph box is `content-visibility: auto`
  (`ProductCard.tsx` `DEFERRED_CARD_PHOTO_CLASS`); unit test red then green; e2e
  `tests/e2e/listing-image-transfer.spec.ts` for CI. PR #879 (draft). LH-3 escalated (above):
  preconnect and preload already exist and Lighthouse's simulation models neither.
- 2026-12-11: CI run 48692741838: listing image transfer 135.5 KB (was 260 KB), LCP unchanged as
  predicted; deferring every card broke the at-rest helper and beyond-viewport photographs, so the
  listing grid now defers only the cards after the twelfth (`EAGER_PHOTO_CARDS`), the at-rest
  helper skips animations in skipped boxes, and the two listing visuals settle and paint deferred
  boxes.
- 2026-12-11: option (A) built: `priorityVariantLoader()` moves the `priority` image's URLs to
  `/media/{key}` on this origin, `mediaProxyRewriteRules()` in `afterFiles` answers them from the
  bucket; unit `tests/unit/media-priority-site-origin.test.tsx`, e2e `media-delivery.spec.ts`
  updated. The `Link` preconnect stays: every other photograph is still on the bucket.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
