# Runbook: exchange rates stale

| Field | Value |
|---|---|
| Severity | P3 (`fx.aging`), P2 (`fx.stale`) |
| Detect | `alerts.monitor` every 15 minutes reads `fxAsOf` from `/api/health` against spec 005's `fxRateStaleAfter()` |
| Owner | founder (on-call) |
| Spec | 005, 025 §5.7 row 9 (see `pricing.md` §4) |
| Last tested | none yet (fill at the Phase 1 gate) |

Every alert opens `/admin/alerts/{alertId}` from its push or email. The alert page shows the
order reference or the component, the act-by time, the context and every push and email sent.
No alert carries a name, an address, a phone, an email or a card message: find a person through
the order in admin.

## Symptom

- <a id="fx-aging"></a>**`fx.aging`** (P3): the rates will go stale within 24 counted weekday hours.
- <a id="fx-stale"></a>**`fx.stale`** (P2): the rates are stale: prices fall back to the destination currency until they are refreshed.

## Check

1. `/api/health`: `fxAsOf`.
2. GitHub Actions: the fx-refresh workflow's last run.
3. The ECB reference rates page: has today's file been published (none on weekends and TARGET holidays)?

## Fix

1. Run fx-refresh by hand (`pricing.md` §4).
2. If it fails, check the Railway token and URL variables the workflow uses.
3. On a weekend or a TARGET holiday the ECB publishes nothing; `fx.aging` then clears with the next file.
The monitor resolves both when the rates are refreshed.

## Contact

ECB status (public), Railway support (`contacts.md`).

## After

Write the five-line incident note in `docs/releases/incidents.md`: what happened, when it
started and ended, who or what was affected (order ids only), the cause, and the follow-up task.
Resolve the alert in `/admin/alerts` with the resolution that fits (Fixed, False alarm or
Accepted risk) unless the monitor already resolved it. Fill "Last tested" above when this
runbook was used or rehearsed.
