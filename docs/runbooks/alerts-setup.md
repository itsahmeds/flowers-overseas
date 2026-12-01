# Runbook: founder alert setup and the test alert

| Field | Value |
|---|---|
| Severity | P1 (`alerts.channel_failed`, `alerts.test`) |
| Detect | The daily summary email, the alert log's channel tiles, `alerts.channel_failed` |
| Owner | founder |
| Spec | 025 §5.6, §12 step 8 |
| Last tested | none yet (fill at the Phase 1 gate) |

The founder does every step here personally: no secret passes through an agent, a chat or the
repository. Keys are pasted into Railway only. In production, `payments.stripe` cannot be turned on
until the four variables below are set and a test alert was acknowledged within the last 7 days
(spec 025 AC-32); `/admin/flags` names what is missing.

## Symptom

- <a id="alerts-test"></a>**`alerts.test`** (P1): the test you sent with "Send test alert" on
  `/admin/alerts`. It pages even inside quiet hours. Acknowledge it in Pushover; the alert log then
  shows the time, and the go-live gate counts it for 7 days.
- <a id="alerts-channel-failed"></a>**`alerts.channel_failed`** (P1): Pushover refused or kept
  failing (sent by email only), or email kept failing (sent by push only).
- The daily summary did not arrive by 09:00 in your zone: the email path may be broken.

## Check

1. `/admin/alerts`, the tiles: "Push: configured", or the names of the missing variables;
   "Heartbeat: configured", or `ALERT_HEARTBEAT_URL` named as missing; the last acknowledged test.
2. The Pushover app on the phone: is the device active and are Critical Alerts allowed?
3. Resend dashboard: did the last alert emails deliver?
4. healthchecks.io: is the check green, and when was the last ping?

## Fix

First-time setup (in this order):

1. Install Pushover on the phone; allow Critical Alerts for high and emergency priority; set a
   critical-alert volume.
2. Create a Pushover application named "Flowers Overseas alerts". Paste its token as
   `PUSHOVER_APP_TOKEN` and your user key as `PUSHOVER_USER_KEY` into Railway, in `production` and
   `staging`.
3. In Pushover create two e-mail aliases: one at emergency priority (P1) and one at high priority (P2).
   Point Sentry's issue rule and Railway's deploy-crash notification at them (P1 for the site, P2 for
   Sentry spikes and crashes).
4. Set `OPS_ALERT_EMAIL` in Railway to the inbox that receives alert emails.
5. Create a healthchecks.io check: period 1 minute, grace 5 minutes, its Pushover integration at
   emergency priority. Paste its ping URL as `ALERT_HEARTBEAT_URL`.
6. Optional: a second check, period 1 day, grace 2 hours, as `ALERT_SUMMARY_HEARTBEAT_URL`; it pages
   when the daily summary stops.
7. Add the Sentry issue rule: production, seen more than 20 times in 5 minutes, email the P2 alias.
8. Redeploy, open `/admin/alerts`, press "Send test alert" and acknowledge the page on the phone.

When a channel fails:

1. Pushover refused (4xx): a key is wrong or the app hit its monthly limit. Paste the right key, or
   wait for the month; email still goes out.
2. Email failing: check Resend (`email-deliverability.md`); push still goes out.
3. Both failing: Sentry and the logs keep the trail, and the missing daily summary is the signal.
   Fix email first.

## Contact

Pushover support, healthchecks.io, Resend support (`contacts.md`).

## After

Write the five-line incident note in `docs/releases/incidents.md` when a channel failed: what
happened, when it started and ended, what alerts were delayed, the cause, and the follow-up task.
Send a new test alert after any change to a key and acknowledge it. Fill "Last tested" above.
