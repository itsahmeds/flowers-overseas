# TASK-590 — Hardening: waitlist confirm and stop land on a page with a POST button (mail scanners cannot confirm), Origin check on the four admin upload POST handlers, no X-Powered-By header

Row: `TASKS.md` → TASK-590. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-590`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### SEC-4: The waitlist double opt-in confirms on a GET, so mail scanners confirm it for the recipient
- Severity: P2
- Persona: buyer
- Where: `src/app/api/waitlist/[locale]/[act]/route.ts:33-60` (`export async function GET` runs `confirmWaitlistSignup` / `stopWaitlistSignup`); links built at `src/app/api/waitlist/[locale]/join/[[...rest]]/route.ts:50-58`
- Owning spec and AC: spec 004 L4283 ("double opt-in", GDPR Art. 7) and Q-24j; contrast spec 012 §2.2, whose sign-in links deliberately land on a page with a POST button "so a mail scanner's or a chat app's preview cannot burn the token" (`src/lib/auth/surface.ts:16-17`)
- What happens: anyone can enter a victim's address on the waitlist form; corporate link scanners (Microsoft Safe Links, Proofpoint, Gmail previews) fetch every link in the confirm email, which records `confirmed_at`, so the victim is "double opted in" without ever clicking; the same prefetch hits the stop link too, so a real signup can also be silently stopped. Consent proof for the launch email is then not valid.
- Proof: the handler is `GET` and mutates on first fetch; no interstitial page or POST.
- Fix: make `/confirm` and `/stop` a GET page with one button that POSTs (same pattern as `/admin/sign-in/confirm`), and keep the GET side free of writes.
- Confidence: medium (behaviour is certain; scanner prefetch depends on the recipient's mail provider)

#### SEC-5: Admin POST route handlers have no Origin check (same-site CSRF)
- Severity: P2
- Persona: staff
- Where: `src/app/admin/api/media/route.ts:91-92`, `src/app/admin/(signed-in)/partners/[code]/contracts/upload/route.ts:71-75`, `src/app/admin/api/catalogue/import/route.ts:52-53`, `src/app/admin/api/catalogue/import/[id]/photos/route.ts:69-73` (none calls `sameOrigin`); compare the florist routes, which all do (`src/app/vendor/api/orders/[assignmentId]/respond/route.ts:26`)
- Owning spec and AC: spec 012 §2.2 (CSRF; the core's own POSTs use `sameOrigin`, `src/lib/auth/surface.ts:299-310`)
- What happens: these are route handlers, so Next's server-action Origin check does not run. The admin cookie is `SameSite=Lax`, which stops cross-site posts but not same-site ones: a page on any sibling of `flowersoverseas.com` (for example `staging.flowersoverseas.com`, which runs the florist demos) can submit a multipart form that uploads a photo, a contract PDF or a catalogue import into production as the signed-in admin.
- Proof: grep of the four files shows no `sameOrigin`, `origin` or `sec-fetch-site`; `multipart/form-data` is a simple request with no preflight.
- Fix: call `sameOrigin(request)` (from `@/lib/auth/surface`) right after `requirePermission` in each admin POST handler and answer 403 when it fails.
- Confidence: medium (needs control of, or script on, a sibling subdomain)

#### SEC-7: `X-Powered-By: Next.js` is sent on every response
- Severity: P2
- Persona: all
- Where: `next.config.ts` (no `poweredByHeader: false`; Next defaults it on)
- Owning spec and AC: spec 004 §5.2 security headers (AC-23)
- What happens: every response names the framework, which helps an attacker match the next Next.js advisory to this site.
- Proof: `grep -n poweredBy next.config.ts src` returns nothing.
- Fix: add `poweredByHeader: false` to `nextConfig`.
- Confidence: high

---

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/app/api/waitlist/**`, a new waitlist confirm page under `src/app/[locale]/` if needed with its message keys (en, en-gb approved by orchestrator delegation; de/pl machine drafts), the four admin route files named in SEC-5, `next.config.ts` (poweredByHeader only), their tests, `docs/tasks/TASK-590.md`, the TASK-590 row.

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

- 2026-12-10: all three findings re-proved on main and fixed with red-then-green tests (SEC-4 page + POST, SEC-5 four handlers, SEC-7 config). Next: cheap gates, codebase map, PR.
- 2026-12-10: page copy moved to four counted `waitlist.link.*` keys (the `emails.*` keys are email-scoped); gates green; PR #785 opened, rebased on main.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #785. All three findings were real on main. **SEC-4:** `GET /api/waitlist/{locale}/{act}?t=`
now writes nothing and answers one `303` to a new page `/{locale}/waitlist/{act}?t=` (the
account sign-in confirm card, one heading and one button), whose button `POST`s `t` back to the
API address; the `POST` is the only write and refuses `Sec-Fetch-Site: cross-site` or an `Origin`
on another host (`sameOrigin`, 404 like the join route). The email's links are unchanged, so
links already sent keep working. **SEC-5:** the four admin upload handlers call `sameOrigin`
right after `requirePermission` and answer 403. **SEC-7:** `poweredByHeader: false`. Unit tests:
`tests/unit/waitlist-link-page.test.tsx` (14), `tests/unit/admin-upload-origin.test.ts` (20), one
in `tests/unit/csp.test.ts`; each red on main or under a mutation, green after. Four new `en` keys
`waitlist.link.{confirmTitle,confirmSubmit,stopTitle,stopSubmit}` (de/pl machine drafts), queued
in `AWAITING_FOUNDER_REVIEW` for the orchestrator's delegated approval record. No build, e2e or
browser run locally (CI's).

Carry-forwards:
- The approval record run for the four `waitlist.link.*` keys (orchestrator).
- `tests/unit/admin-scans.test.ts`'s two "public source" tests are red on main already
  (`src/config/cookies.ts` names `/admin` and the admin cookie); not this task's scope.
- No design board exists for the link page; it reuses the account sign-in confirm card exactly.
