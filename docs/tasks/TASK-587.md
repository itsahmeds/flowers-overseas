# TASK-587 — Search rate limit holds when CF-Connecting-IP is missing (direct hits on the Railway address)

Row: `TASKS.md` → TASK-587. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-587`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### SITE-6: Search's per-client rate limit is skipped when `CF-Connecting-IP` is absent
- Severity: P2
- Persona: crawler (abusive client)
- Where: `src/modules/search/gate.ts:150-158` (`if (address === null) return { admitted: true }`), `:213-216` (`clientAddress`); `src/proxy.ts:208-242`; same rule in `addressLimiter` `gate.ts:192-206`
- Owning spec and AC: spec 045 §2.8, AC-26
- What happens: the per-client budget (60 result pages and 120 suggestions a minute) is keyed only on
  `CF-Connecting-IP`. A request without that header is never limited, and a request that reaches the
  origin directly can set any value it likes. The Railway service has a public `*.up.railway.app`
  domain (runbook `docs/runbooks/railway-cloudflare-setup.md:70`), so anything that talks to the
  origin directly bypasses the per-client limit; only the process-wide cap of 32 concurrent searches
  remains, which a single client can then hold (503 for everyone else).
- Proof: the two code lines above. Whether the Railway domain is still publicly routable today is not
  something this static review can see.
- Fix: refuse or tightly limit `address === null` on search routes when `APP_ENV` is `production` or
  `staging` (one shared bucket for "no address"), and remove the public Railway domain or lock the
  origin to Cloudflare so the header cannot be forged.
- Confidence: medium

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/modules/search/gate.ts`, `src/proxy.ts` only if needed, their tests, `docs/tasks/TASK-587.md`, the TASK-587 row.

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

- 2026-12-10: SITE-6 and SEC-3 re-proven on main fab81b8f0 (`gate.ts:158` and `:201-203` admit `null`; proxy `:214` and waitlist route `:104` pass `clientAddress()`, which is `null` without the header). Red tests written (6 failing), fix in `visitorKey()`, green, mutations red; PR #782.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #782 fixes SITE-6 and SEC-3 (the orchestrator added SEC-3, the same fault in the waitlist
limiter, so `src/app/api/waitlist/[locale]/join/[[...rest]]/route.ts` and the search barrel
`src/modules/search/index.ts` joined the touched files). One key function, `visitorKey(headers,
environment)` in `src/modules/search/gate.ts`, feeds both per-visitor limiters: the
`CF-Connecting-IP` address when it parses as IPv4 or IPv6 (lower-cased), else, on `production` and
`staging`, one shared `UNIDENTIFIED` bucket at a quarter of one client's limit (search 15 results
and 30 suggestions a minute, waitlist 2 posts a minute); off a deployed host (laptop, unit tests,
CI preview with `APP_ENV` empty) no client limit, as before, so the e2e suites are not throttled.
`X-Forwarded-For` is never read, nothing logs an address. Tests: 5 unit tests added (3 in
`tests/unit/search-gate.test.tsx`, 2 in `tests/unit/waitlist.test.tsx`), 1 updated (gate imports);
6 red before, 36/36 green after; 6 mutations each turned a test red. Carry-forwards: (1) a forged
`CF-Connecting-IP` that is a valid IP still gets its own bucket on a direct origin hit; only locking
the origin closes that: remove the public `*.up.railway.app` domain on production and staging, or
check a Cloudflare-only header secret in the proxy (founder's Railway/Cloudflare step, not code
here). (2) IPv6 clients are keyed per address, not per /64, as spec 045 §2.8 words it; a /64 key
would need a spec amendment.
