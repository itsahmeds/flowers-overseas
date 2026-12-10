# TASK-596 — Admin lists never stop silently: pagers or 'showing N of M' on media, reviews queue, audit log, applications and catalogue products, and the products query runs once

Row: `TASKS.md` → TASK-596. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-596`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### ADM-8: Media library stops at the newest 200 photos with no pager and no "showing 200 of N" note
- Severity: P2
- Persona: owner, content
- Where: `src/modules/admin/media.ts:730-757` (`ORDER BY a.created_at DESC, a.id LIMIT 200`); `src/app/admin/(signed-in)/media/page.tsx` (no page parameter and no truncation note)
- Owning spec and AC: specs/012b §2.7
- What happens: the totals line counts every photo, but the grid shows only the newest 200. After the 144-image batch lands, the oldest approved photos disappear from the unfiltered list without warning. The state, source and SKU filters still reach them.
- Proof: `LIMIT 200` with no offset; the page reads no page value.
- Fix: add `?page=` with an offset, or at least a "Showing the newest 200 of {photos}" note with a hint to filter.
- Confidence: high

#### ADM-9: Reviews queue shows only the 100 oldest reviews per tab, with no pager
- Severity: P2
- Persona: staff, owner
- Where: `src/modules/reviews/moderate.ts:223-239`; `src/app/admin/(signed-in)/reviews/page.tsx:56-66,120-130`
- Owning spec and AC: specs/022a AC-16
- What happens: on the Published, Withheld, Removed and All tabs the list is the oldest 100 reviews, while the tab shows the full count (for example 250). The newest reviews, the ones most likely to need removing, cannot be reached.
- Proof: `reviewQueue(executor, filter, limit = 100)` with `ORDER BY r.created_at, r.id LIMIT ${limit}`; no `page` read, no pager.
- Fix: add `?page=` with an offset and a pager as `/admin/subscriptions` does, or sort the non-pending tabs newest first.
- Confidence: high

#### ADM-13: Audit log cannot answer "who changed this order or price", and shows only the newest 100 rows
- Severity: P2
- Persona: owner
- Where: `src/modules/admin/audit.ts:28-40,86,120-153` (`AUDIT_ENTITIES` and `AuditFilterSchema`), `:242-280` (`.limit(AUDIT_PAGE_SIZE)`, no offset), `:297-306` (`selectDistinct` over all of `audit_log`); `src/app/admin/(signed-in)/audit/page.tsx:82-90,327-329`
- Owning spec and AC: specs/012 §2.3 ("filter by entity, actor, action and date")
- What happens:
  - About 20 migrations attach the audit trigger. The entity filter offers only the 11 spec 012 tables plus `order` and the payout tables. Order actions, reviews, risk reviews and the blocklist, discount codes, products and prices, subscriptions, alerts, referrals and blog posts cannot be chosen. A hand-edited `?entity=` is silently dropped and the full log shows.
  - There is no entity-id filter and no second page: only the newest 100 matching rows, with a note. Every order opening writes an `order.viewed` row, so a busy day's views push edits off the visible page.
  - The action dropdown runs `SELECT DISTINCT action` over the whole log on every page view. This gets slower as the view rows build up (low confidence on the timing).
- Proof: `AUDIT_ENTITIES = [...AUDITED_TABLES, "order", ...PAYOUT_AUDIT_TABLES]`; `entity: z.enum(AUDIT_ENTITIES).optional().catch(undefined)`; `.orderBy(desc(auditLog.at), desc(auditLog.id)).limit(AUDIT_PAGE_SIZE)`.
- Fix: build the entity list from every audited table. Add an `entityId` filter, which the existing `audit_log_entity_idx (entity_table, entity_id, at)` already serves, and an older-rows link keyed on `(at, id)`.
- Confidence: high (performance part: low)

#### ADM-16: Applications list has no limit, and every open or action reloads every application
- Severity: P2
- Persona: staff, owner
- Where: `src/modules/partners/admin/applications.ts:75-95,144,184,257`; `src/modules/partners/application/admin.ts:107-137`; `src/app/admin/(signed-in)/applications/page.tsx:73-78`
- Owning spec and AC: specs/012 §2.5; specs/011 (public apply form)
- What happens: the list query has no LIMIT, and the page filters by status in memory. `applicationById` and each command (contacted, convert, reject) call `listFloristApplications(actor, {}, ...)` and then `.find(id)`. The rows come from a public form. With 1,000 spam or old applications, every open and every button press reads and parses all of them inside the admin transaction, and the list renders them all.
- Proof: `const rows = await listFloristApplications(actor, {}, run); return rows.find((row) => row.id === id);`; the query ends at `.orderBy(desc(partnerApplication.createdAt), desc(partnerApplication.id))` with no `.limit`.
- Fix: add a by-id query for the detail page and commands, and paginate the list as business enquiries does.
- Confidence: medium. It is correct today and only matters at volume.

#### ADM-17: Catalogue product list has no pager or search, and runs its query twice
- Severity: P2
- Persona: owner, content
- Where: `src/app/admin/(signed-in)/catalogue/products/page.tsx:59-62` (`catalogueList(actor, {})` and `catalogueList(actor, filter)`); `src/modules/admin/catalogue.ts:1311-1342` (no LIMIT, three correlated subqueries per product)
- Owning spec and AC: specs/012b §5.3
- What happens: every product is rendered, and fetched twice (once for the counts, once filtered). The only filters are status, type and source, so finding "FO-BQ-031" or "Amber Hour" means scrolling or using the browser's find. This is fine at today's catalogue size. With hundreds of florist bouquets it costs time on every visit.
- Proof: the two `catalogueList` calls; the SQL has `ORDER BY p.created_at DESC, p.sku` and no `LIMIT`.
- Fix: add a `q` filter (SKU or English name) and an offset pager. Compute the counts with one `GROUP BY` instead of a second full read.
- Confidence: medium

---

Use one shared pager component if the admin already has one; otherwise add a small one in the admin UI module. Audit log: add the entity, actor, action and date filters spec 012 §2.3 names.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the admin media, reviews, audit, applications and catalogue products list pages and their query functions, a shared admin pager component, their tests, `docs/tasks/TASK-596.md`, the TASK-596 row.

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

- 2026-12-10: re-proved all five findings on main 188aef0c7 (the new unit tests are 12/12 red on main's sources). Shared helper `src/lib/paging.ts` + `AdminListPager`, wired into the five lists; tests green; PR #796.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #796. All five findings were real on main 188aef0c7. One pure helper, `src/lib/paging.ts`
(`parsePage`, `pager`, `pageHref`; the URL carries `?page=N` only), and one component,
`src/app/admin/(signed-in)/list-pager.tsx` (`AdminListPager` over the existing `AdminPager`,
"{first} to {last} of {total}", Previous page / Next page). Each read counts its filtered rows,
clamps the page, then reads `LIMIT`/`OFFSET`. Media 100 a page (ADM-8); reviews 50 a page per
tab, still oldest first (ADM-9); audit 100 a page, the entity filter now offers every table a
migration attaches `audit_row_change()` to plus the view and export entities, and a "Record id"
filter (`entityId`, free text dropped) (ADM-13); applications 50 a page with one grouped count
for the tabs, and the detail page and the three moves read one row by id through spec 011's new
`floristApplicationById` (ADM-16); catalogue products 50 a page, one aggregate read for the
header counts and the filtered total, and `q` for a SKU or English name (ADM-17). Tests: unit
`tests/unit/paging.test.ts` (22) and `tests/unit/admin-list-pagers.test.ts` (12), plus two cases
in `tests/unit/admin-audit.test.tsx`; the url-pii entry for `entityId`; the integration caller of
`reviewQueue` updated (not run: no database). New copy: `admin.pager.{label,summary,previous,next}`,
`admin.audit.entityId`, `admin.catalogue.filters.search`; `admin.audit.newest` removed. No
build, no browser run (none needed: server-rendered admin lists behind sign-in, no new page).

Carry-forwards (not fixed here):
- The audit action dropdown still runs `SELECT DISTINCT action` over the whole log on each view
  (ADM-13's low-confidence performance part).
- `/admin/reviews`' country filter offers only the countries of the rows on the current page (it
  did the same with the old 100-row cap).
- `tests/unit/url-pii.test.ts` "is green with EXTERNAL_QUERY_KEYS" fails on current main from
  TASK-598's `src/app/admin/(signed-in)/risk/outcome.ts` (`result`, `code`) and its stale
  `risk/actions.ts#result` entry; not this task's files.
- `pageHref` keeps a list's filter keys from an object, so the url-pii scan does not see those keys
  (they are the same keys each list's GET form already submits).
