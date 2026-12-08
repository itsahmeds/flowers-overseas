# Runbook: background jobs stuck

| Field | Value |
|---|---|
| Severity | P1 (`jobs.backlog`, `routing.sla_overdue`, heartbeat lost), P2 (`jobs.failed_spike`), P3 (`orders.close_backlog`) |
| Detect | `alerts.monitor` reading pg-boss; healthchecks.io when the heartbeat stops |
| Owner | founder (on-call) |
| Spec | 025 §5.7 row 7 |
| Last tested | none yet (fill at the Phase 1 gate) |

Every alert opens `/admin/alerts/{alertId}` from its push or email. The alert page shows the
order reference or the component, the act-by time, the context and every push and email sent.
No alert carries a name, an address, a phone, an email or a card message: find a person through
the order in admin.

## Symptom

- <a id="jobs-backlog"></a>**`jobs.backlog`** (P1): a job is waiting more than 10 minutes past its start time, or running longer than its expiry plus 10 minutes.
- <a id="jobs-failed-spike"></a>**`jobs.failed_spike`** (P2): five or more jobs failed in the last hour.
- <a id="routing-sla-overdue"></a>**`routing.sla_overdue`** (P1): an offer is 5 minutes or more past its answer-by time and still open: the timeout job did not run. Context: `assignment_id`, `minutes`.
- <a id="reminders-daily-failed"></a>**`reminders.daily_failed`** (P2): the daily occasion reminder run threw; no reminder went out that day. Read the job's error in Sentry, fix it, and let the next daily run send.
- <a id="orders-close-backlog"></a>**`orders.close_backlog`** (P3): more than 20 orders are waiting for the close sweep.
- <a id="heartbeat-lost"></a>**Heartbeat lost** (P1, from healthchecks.io, no alert row): the minute tick stopped reaching the database, or the monitor stopped. Our stack may be down, so this page comes from outside it.

## Check

1. Railway, `worker` service: is it running, and what do its last logs say (error classes only)?
2. `/api/internal/db-health`: `pending_jobs` and whether the database answers.
3. pg-boss counts by state for the queue the alert names (context `job`).

## Fix

1. Restart `worker` in Railway.
2. If the database is down or at its limits, follow `database-limits.md`.
3. After recovery, check every order in `routed` past its answer-by time: the timeout jobs run and the
   cascade moves on by itself; nothing to do on each order.
4. A job failing again and again: read its `job.failed` log line (error class only) and open a task.
5. `orders.close_backlog` alone: the sweep catches up by itself (200 a run); if it keeps growing, open a
   task.

## Contact

Railway support (`contacts.md`).

## After

Write the five-line incident note in `docs/releases/incidents.md`: what happened, when it
started and ended, who or what was affected (order ids only), the cause, and the follow-up task.
Resolve the alert in `/admin/alerts` with the resolution that fits (Fixed, False alarm or
Accepted risk) unless the monitor already resolved it. Fill "Last tested" above when this
runbook was used or rehearsed.
