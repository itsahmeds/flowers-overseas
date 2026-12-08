# Runbook: support contacts

| Field | Value |
|---|---|
| Severity | n/a (reference) |
| Detect | n/a |
| Owner | founder |
| Spec | 025 §5.7 |
| Last tested | none yet (fill at the Phase 1 gate) |

Vendor support routes, as public URLs only. Account sign-ins live in the founder's password manager,
never here. A florist's phone and email live on their admin partner page (`/admin/partners/{code}`),
never in the repository.

| Vendor | For | Where |
|---|---|---|
| Stripe | payments, webhooks, disputes | https://support.stripe.com (open a case from the dashboard) |
| Mollie | payments fallback | https://help.mollie.com |
| Resend | email delivery, bounces, suppressions | https://resend.com/help |
| Railway | hosting, `web` and `worker` services | https://station.railway.com and https://status.railway.com |
| Cloudflare | DNS, cache, edge | https://www.cloudflarestatus.com and the dashboard's support page |
| Neon | the database, backups, limits | https://neon.tech/docs/introduction/support and https://neonstatus.com |
| Pushover | founder push alerts | https://pushover.net/help |
| healthchecks.io | the heartbeat | https://healthchecks.io/docs/ |
| Sentry | errors and the issue rule | https://sentry.io/support/ |
| ECB | reference exchange rates | https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html |
| GitHub | Actions, backups workflow | https://www.githubstatus.com |
