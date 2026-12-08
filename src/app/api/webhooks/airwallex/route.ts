/**
 * @purpose POST: Airwallex webhook endpoint, verify, store before process, 200 (spec 014 AC-12)
 *
 * `POST /api/webhooks/airwallex` (spec 014 §5.2 "Webhook route"; TASK-501). Thin, like Stripe's:
 * the body is `ingestAirwallexWebhook` in `payments`, which verifies the HMAC of `x-timestamp`
 * and the raw body under this environment's secret, stores the event in the shared inbox with
 * `provider = 'airwallex'` and asks for `webhook.process` before the 200. Node runtime, never
 * cached, `noindex`. Without the four `AIRWALLEX_*` keys it answers 503 and stores nothing.
 */
import { enqueue, ensureQueues, withBoss } from "@/jobs/runtime";
import { environment } from "@/lib/env";
import {
  airwallexProviderFromEnv,
  ingestAirwallexWebhook,
} from "@/modules/payments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export function POST(request: Request): Promise<Response> {
  return ingestAirwallexWebhook(request, {
    provider: () => airwallexProviderFromEnv(),
    livemode: environment === "production",
    enqueue: (inboxId) =>
      withBoss(async (boss) => {
        await ensureQueues(boss);
        await enqueue(
          boss,
          "webhook.process",
          { inboxId },
          { requestId: "system:payments.webhook" },
        );
      }),
  });
}
