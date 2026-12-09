# TASK-589 — No bearer link token reaches a log line, GA4 or Sentry: the proxy logs a redacted path, and the GA4 private routes and Sentry scrubber cover review, plan, basket and invite tokens

Row: `TASKS.md` → TASK-589. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-589`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### SEC-1: The request logger writes bearer link tokens from the path into every log line
- Severity: P1
- Persona: buyer
- Where: `src/proxy.ts:191` (`const path = request.nextUrl.pathname`), `src/proxy.ts:199` (`log.info({ method, path }, "request start")`), `src/proxy.ts:304-311` ("request end"); `src/lib/logger.ts:245-252` (`scrubText` only knows `?t=`/`?token=`, emails, phones, client secrets)
- Owning spec and AC: spec 018 §5 "Analytics and logs" (L292: "The logger never receives a token"), AC-32; spec 018 C.10 (L626: no token in a log line); spec 001 §8; CLAUDE.md "No PII in logs, URLs, analytics"
- What happens: every request to a token route logs its full path twice. `GET /en/track/<signed token>` (order tracking, delivery photo, valid until 90 days after delivery), `/en/plan/<token>` (plan page: cancel and refund the whole plan, `src/app/[locale]/(track)/plan/[token]/actions.ts:11-20`), `/en/review/<token>` (write a review in the buyer's name), `/en/basket/restore/<token>` (restores the draft with buyer and recipient details into the visitor's browser), `/api/basket-reminders/unsubscribe/<token>`, `/en/invite/<code>`. Anyone with Railway log access, or any log drain, can replay these links.
- Proof: ran the real `redact()` on the proxy's field shape:
  ```
  {"method":"GET","path":"/en/track/eyJwdWJsaWNUb2tlbiI6...fQ.AbCdEfGhIjKlMnOpQrStUv"}
  {"method":"GET","path":"/en/review/Zx9yW8vU7tS6rQ5pO4nM3lK2jI1hG0fE"}
  {"method":"GET","path":"/en/plan/SomePlanToken_abc-123"}
  {"method":"GET","path":"/en/basket/restore/RestoreTok_abcdef123456"}
  {"method":"GET","path":"/en/invite/FRIEND10"}
  ```
  The path segment passes untouched (only the query is dropped, comment at `src/proxy.ts:190`).
- Fix: log a route template instead of the raw path: pass `path` through one shared path-token scrubber (the same list as SEC-2, for `track`, `plan`, `review`, `basket/restore`, `basket/unsubscribe`, `api/basket-reminders/unsubscribe`, `invite`, `r`) before both proxy log lines, and add those cases to `tests/unit/proxy.test.ts`.
- Confidence: high

#### SEC-2: GA4 and Sentry scrubbers miss the review, plan and basket tokens
- Severity: P1
- Persona: buyer
- Where: `src/config/analytics.ts:43-50` (`PRIVATE_ROUTES` has `track`, `r`, `basket/restore`, `basket/unsubscribe`, `account/orders`, `account/invoices`; no `review/:token`, no `plan/:token`); `src/lib/url-tokens.ts` (`TRACK_PATH_TOKEN`, `QUERY_TOKEN`, `INVITE_PATH_CODE` only) used by `src/lib/sentry.ts:254` for Sentry `request.url`; pages `src/app/[locale]/(review)/review/[token]/page.tsx`, `src/app/[locale]/(review)/review/[token]/stop/page.tsx`, `src/app/[locale]/(track)/plan/[token]/page.tsx`, all under the `[locale]` layout that mounts `AnalyticsScripts` (`src/app/[locale]/layout.tsx:169`)
- Owning spec and AC: spec 018 AC-32 and L292 ("Sentry beforeSend scrubs path tokens"); spec 049 (plan token); spec 022 (review token); CLAUDE.md "No PII in logs, URLs, analytics"
- What happens: (a) a consenting buyer opening the review email or the plan email sends `page_location=https://flowersoverseas.com/en/review/<token>` or `/en/plan/<token>` and the real page title to Google Analytics (the client falls back to `page_type: "other"` and still sends, `src/modules/analytics/client/deferred.ts:69-117`). The plan token cancels the plan and refunds it. (b) any server error on a review, plan, basket-restore or basket-unsubscribe URL sends the raw token to Sentry.
- Proof: ran the real `sanitisePageLocation` / `isPrivateLocation` and `scrubUrlTokens`:
  ```
  sanitisePageLocation: https://flowersoverseas.com/en/track/:token        private=true
                        https://flowersoverseas.com/en/review/REVIEWTOKEN123 private=false
                        https://flowersoverseas.com/en/plan/PLANTOKEN123     private=false
  scrubUrlTokens:       .../en/review/REVIEWTOKEN, .../en/plan/PLANTOKEN,
                        .../en/basket/restore/RESTORETOKEN,
                        .../api/basket-reminders/unsubscribe/UNSUBTOKEN   (all unchanged)
  ```
- Fix: add `["review", ":token"]` and `["plan", ":token"]` to `PRIVATE_ROUTES`, and extend `scrubUrlTokens` with the same path list (review, plan, basket/restore, basket/unsubscribe, api/basket-reminders/unsubscribe); better, derive both from one exported list that SEC-1 also uses, with a test that every `[token]`/`[code]` route folder appears in it.
- Confidence: high

One shared path redactor (in `src/lib/url-tokens.ts` or the logger) used by the proxy logger, GA4 and Sentry, with a unit test that feeds every token route pattern and asserts no token survives.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/proxy.ts` (the logging lines only), `src/lib/logger.ts`, `src/lib/url-tokens.ts`, `src/config/analytics.ts`, the Sentry beforeSend config file, their tests, `docs/tasks/TASK-589.md`, the TASK-589 row.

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

- 2026-12-10: PAUSED (battery). Done: shared `TOKEN_PATH_ROUTES` + `scrubPathTokens`/`redactPath` in `src/lib/url-tokens.ts`, proxy's 5 log sites use `redactPath`, `PRIVATE_ROUTES` gains plan/review/invite/api unsubscribe; tests in `tests/unit/url-tokens.test.ts` and `tests/unit/proxy.test.ts` were red before, 98 green after (plus referral, ga4, sentry suites green) before the last test-type fix. Next: re-run the two test files, lint, format:check, i18n:check, check:no-db, codebase:map --check, mutation proofs, draft PR, ## Self-review, `## Result`, TASKS row in_review. Carry-forward to note: GA4 `["plan", ":token"]` also matches `/{locale}/plan/cancel` (location.ts has no literal exception; out of this task's files).

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
