# Runbook: payment webhook down or failing

| Field | Value |
|---|---|
| Severity | P1 (Stripe, Mollie), P2 (Resend for `webhook.dead`) |
| Detect | `webhook.dead`, `webhook.error_rate` (more than 2 % failed or dead in 10 minutes, at least 2 rows), `webhook.silent_24h` (no Stripe webhook for 24 hours while orders exist) |
| Owner | founder (on-call) |
| Spec | 013 §11, 025 §5.7 row 2 |
| Last tested | none yet (fill at the Phase 1 gate) |

Every alert opens `/admin/alerts/{alertId}` from its push or email. The alert page shows the
order reference or the component, the act-by time, the context and every push and email sent.
No alert carries a name, an address, a phone, an email or a card message: find a person through
the order in admin.

## Symptom

- <a id="webhook-dead"></a>**`webhook.dead`** (P1 for Stripe and Mollie, P2 for Resend): a stored webhook (`webhook_inbox`) failed its last processing attempt and is `dead`. The context has `inbox_id` and `provider`. For Resend see also `email-deliverability.md`.
- <a id="webhook-error-rate"></a>**`webhook.error_rate`** (P1): many webhooks of one provider are failing right now.
- <a id="webhook-silent-24h"></a>**`webhook.silent_24h`** (P1): Stripe has sent nothing for 24 hours although orders exist: the endpoint, the secret or Stripe's delivery is broken.

What a buyer sees: an order stays at "placed" after paying, and no confirmation email arrives.

## Check

1. Stripe dashboard, Developers, Webhooks, the production endpoint: recent attempts and their HTTP status.
2. `webhook_inbox` by status for the provider, read-only in the Neon SQL editor:
   `SELECT status, count(*) FROM webhook_inbox WHERE provider = 'stripe' GROUP BY status`.
   Never copy `raw` anywhere: it can hold personal data.
3. The row's `last_error` holds the error class only: `signature_invalid` means the signing secret
   of this environment is wrong; `schema_invalid` means the provider changed a payload.
4. Railway variables of `production`: is the provider's webhook signing secret set for this environment?
5. The endpoint answers: `curl -s -o /dev/null -w '%{http_code}\n' -X POST https://flowersoverseas.com/api/webhooks/stripe`.
   `400` is healthy (no signature, nothing stored); `503` means `STRIPE_SECRET_KEY` or
   `STRIPE_WEBHOOK_SECRET` is missing in Railway; a Cloudflare challenge page means the WAF skip
   rule for `/api/webhooks/stripe` is missing (`payments.md`, Webhook endpoints and types).

## Fix

1. A wrong or rotated signing secret: paste the endpoint's current secret into Railway (founder only), redeploy.
2. A code error: fix in a task; for `schema_invalid` record a scrubbed fixture first.
3. Replay what failed since the start, from your machine with `INTERNAL_CRON_SECRET` of the target
   environment in your shell (the command calls the deployment, which holds the Stripe key):
   `pnpm jobs:replay-webhooks --since <ISO time> --dry-run --base-url https://flowersoverseas.com`
   prints the counts it would ingest from Stripe's `events.list` (30 days at most) and writes nothing; run it again
   without `--dry-run` to ingest. One stored row again: `--inbox-id <uuid>`. Processing is
   idempotent and never moves an order backwards.
4. Check every affected order moved on: `/admin/orders` filtered by the time window; a paid order must
   be `paid` or later.
5. Stripe retries failed deliveries for three days, so nothing is lost if the fix lands inside that
   window.
6. <a id="webhook-silent-24h-response"></a>**`webhook.silent_24h`**: payments were taken in the
   last 7 days but no Stripe webhook of this environment's mode arrived in 24 hours. Open the
   endpoint in Stripe's dashboard (Developers, Webhooks): disabled, failing, or pointed at another
   host. Fix it as in 1, then replay as in 3 with `--since` 24 hours before the alert. A
   test-mode endpoint sending to production (or live to staging) counts as silent: its events are
   stored `ignored` (`livemode_mismatch`). The alert resolves itself once a row arrives.

## Contact

Stripe support from the dashboard, Mollie support (`contacts.md`).

## After

Write the five-line incident note in `docs/releases/incidents.md`: what happened, when it
started and ended, who or what was affected (order ids only), the cause, and the follow-up task.
Resolve the alert in `/admin/alerts` with the resolution that fits (Fixed, False alarm or
Accepted risk) unless the monitor already resolved it. Fill "Last tested" above when this
runbook was used or rehearsed.
