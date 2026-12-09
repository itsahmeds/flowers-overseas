# TASK-560 — Main reds left by the 12-09 merges: `tests/unit/i18n-drafts.test.ts` fails on `de:checkout.basket.included` (TASK-556's draft is not registered as a draft), and `tests/unit/url-pii.test.ts` fails on the `[surface]` route segment (since TASK-343)

Row: `TASKS.md` → TASK-560. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-560`; keep it current by editing this file, not the row.

## Binding

Make both main tests green without weakening either: (1) register TASK-556's `de` and `pl` `checkout.basket.included` texts as unreviewed drafts the way other drafts are registered, so `tests/unit/i18n-drafts.test.ts` passes; (2) find why `tests/unit/url-pii.test.ts` fails on the `[surface]` route segment (TASK-343) and fix the route or the rule's segment list as the spec intends, with a case that is red without the fix. Do not touch `tests/unit/catalog-barrel.test.ts` (left for the founder). No copy changes. Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-09, to the orchestrator (open):** binding (1) cannot be done without weakening a
  check. `checkout.basket.included` is not missing a draft registration: its `de`/`pl` meta is
  already `{ source: "machine" }`, as every draft's is. It is red because the key is on
  `content/i18n/draft-policy.json` `excluded` (reason `price-display`, added by TASK-185), and
  spec 003 §14 A15 clause 4 says price-display legal text is never machine-drafted: "An excluded
  key keeps its current value, English included, until a person writes it"; clause 2 says an
  agent never writes `source: "human"`. TASK-556 machine-drafted it anyway. The ways out are
  (a) restore the `en` value in `messages/{de,pl}.json` for that key (a copy change the brief
  forbids; the de/pl basket note reads English again, TASK-208's finding), or (b) the founder or
  a native reviewer writes or attests the two texts by `docs/runbooks/i18n-translations.md` §4
  (`source: "human"`), which only a person may do. Removing the key from `excluded` or marking
  the meta `human` by an agent would weaken the check, so this PR does neither. Until (a) or (b)
  lands, T-35's two cases ("leaves every excluded de/pl key English or human-written", "goes red
  when consent.headline gets a German machine draft") stay red.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-09: url-pii pins `surface`; the messages-schema queue re-pinned (TASK-406, TASK-555); the drafts checker reads seed copy with A11's lists (a
  third red in `i18n-drafts.test.ts`, FO-PT-001 "woche" beside "blüht", left by TASK-557).
  Binding (1) escalated (see Escalations). PR 712.

## Result

PR 712 (partial). (2) `tests/unit/url-pii.test.ts`: `[surface]` under
`src/app/(dev)/dev/components/spec-018/[locale]/` (TASK-343) is a fixture name checked against
`SPEC_018_SURFACES` (anything else a 404), dev UI only and `noindex`, and not a PII key
(`isRedactedKey` rejects it, so AC-55 (a) already passed); only the pinned list of today's
segments lacked it. The list gains `surface` with its reason and reads "twenty-two". Red
without the fix: the pin itself (red on main). (3) A third red in `i18n-drafts.test.ts`, from
TASK-557: `draftValueProblems` scanned seed product copy with `FRESHNESS_TERMS`, so FO-PT-001's
de care sentence ("mit ein wenig Wasser pro Woche blüht sie lange") failed T-38's three seed
cases. Spec 009 A-orchestrator-2026-12-09d ruling 3 keeps product descriptions on A11's lists,
as `CATALOGUE_FRESHNESS_TERMS` already says; seed copy (`icu: false`) now reads those, message
values keep the full list. Two unit cases added: "blüht 7 Tage" in a de message value fails;
seed copy passes "pro Woche blüht sie lange" and fails "Bleibt 7 Tage frisch". (1) is escalated:
T-35's two cases stay red on `de:checkout.basket.included` until the orchestrator chooses (a)
or (b). (4) Added by the orchestrator: `tests/unit/i18n-messages-schema.test.ts` pins the
unreviewed `en` queue key-exact. TASK-406's two `*.disclosureWithMargin` texts were approved
under the delegation (`seed/data/attestations.json`, record-approval-406.py; their `retained`
flag removed), so they leave the queue; TASK-555's five new texts
(`confirmation.postPurchase.accountNudge`, `...accountNudgeButton`, `...accountNudgeSent`,
`footer.link.account`, `nav.account.link`) are unreviewed and join it, each with its source.
The pin stays key-exact; no meta or copy changed. No copy changed anywhere. Unit runs:
url-pii all green, i18n-messages-schema 27/27, i18n-drafts 43 of 45 (2 new), the 2 red are
T-35's escalated cases.
