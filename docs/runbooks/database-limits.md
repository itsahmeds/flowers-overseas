# Runbook: database limits and backups

| Field | Value |
|---|---|
| Severity | P3 at 70 %, P2 at 90 % (`db.usage_high`); P2 (`db.backup_failed`) |
| Detect | `neon.usage_probe` and `db.backup_verify` (spec 002) through `raiseAlert` |
| Owner | founder (on-call) |
| Spec | 002, 025 §5.7 row 8 |
| Last tested | none yet (fill at the Phase 1 gate) |

Every alert opens `/admin/alerts/{alertId}` from its push or email. The alert page shows the
order reference or the component, the act-by time, the context and every push and email sent.
No alert carries a name, an address, a phone, an email or a card message: find a person through
the order in admin.

## Symptom

- <a id="db-usage-high"></a>**`db.usage_high`** (P3 at 70 %, P2 at 90 %): Neon compute or storage use is high for the month.
- <a id="db-backup-failed"></a>**`db.backup_failed`** (P2): the backup workflow's verify failed, or no backup was verified for 36 hours.
- Neon outage: connection errors in Sentry and `/api/internal/db-health` failing.

## Check

1. Neon console: usage for the month, and the status page.
2. GitHub Actions: the backup workflow's last run and its log.

## Fix

1. At 90 %: ADR-0015's options in order: throttle or delete preview branches, move to a paid plan, or
   move the database.
2. A failed backup: re-run the backup workflow; if it fails again, run the restore drill against a
   scratch branch before anything else changes.
3. A Neon outage: nothing to fix on our side; watch the status page and `jobs-stuck.md` once it is back.

## Contact

Neon support (`contacts.md`).

## After

Write the five-line incident note in `docs/releases/incidents.md`: what happened, when it
started and ended, who or what was affected (order ids only), the cause, and the follow-up task.
Resolve the alert in `/admin/alerts` with the resolution that fits (Fixed, False alarm or
Accepted risk) unless the monitor already resolved it. Fill "Last tested" above when this
runbook was used or rehearsed.
