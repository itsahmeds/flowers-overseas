/**
 * The `payments.stripe` go-live precondition (spec 025 §13 Q8, §12 step 8; AC-32; TASK-490).
 *
 * In production, real payments turn on only when the founder can be woken: both Pushover keys,
 * `OPS_ALERT_EMAIL` and `ALERT_HEARTBEAT_URL` are set, and an `alerts.test` was acknowledged in the
 * last 7 days. `goLiveGaps` is the pure rule over those facts; `stripeGoLiveGaps` reads them (the
 * environment by key **name**, never printing a value, and the last acknowledged test from
 * `ops_alert`) inside the flags page's own admin transaction. Outside production nothing is
 * required, so staging and preview rehearse freely.
 */
import { sql } from "drizzle-orm";

import { GO_LIVE_TEST_WITHIN_DAYS } from "@/config/alerts";
import {
  ALERT_HEARTBEAT_URL_KEY,
  PUSHOVER_APP_TOKEN_KEY,
  PUSHOVER_USER_KEY_KEY,
  alertHeartbeatUrl,
  pushoverConfig,
} from "@/lib/env.alerts";
import {
  type EnvSource,
  OPS_ALERT_EMAIL_KEY,
  serverEnvSchema,
} from "@/lib/env.schema";

import { type OpsExecutor, currentEnvironment } from "./context.ts";

/** What can be missing, in the order the flags page lists them. */
export const GO_LIVE_GAPS = [
  PUSHOVER_APP_TOKEN_KEY,
  PUSHOVER_USER_KEY_KEY,
  OPS_ALERT_EMAIL_KEY,
  ALERT_HEARTBEAT_URL_KEY,
  "test_acknowledged",
] as const;
export type GoLiveGap = (typeof GO_LIVE_GAPS)[number];

export interface GoLiveFacts {
  readonly environment: string;
  /** The env keys that are set and valid. */
  readonly configured: ReadonlySet<string>;
  /** The newest `acknowledged_at` of an `alerts.test` in this environment, or null. */
  readonly lastTestAcknowledgedAt: Date | null;
  readonly now: Date;
}

/** Every gap, in `GO_LIVE_GAPS` order; empty means the flip may go ahead. */
export function goLiveGaps(facts: GoLiveFacts): GoLiveGap[] {
  if (facts.environment !== "production") return [];
  const gaps: GoLiveGap[] = GO_LIVE_GAPS.filter(
    (gap) => gap !== "test_acknowledged" && !facts.configured.has(gap),
  );
  const since =
    facts.now.getTime() - GO_LIVE_TEST_WITHIN_DAYS * 24 * 60 * 60 * 1000;
  const acknowledged = facts.lastTestAcknowledgedAt;
  if (acknowledged === null || acknowledged.getTime() < since) {
    gaps.push("test_acknowledged");
  }
  return gaps;
}

/** The env keys of the gate that are set and valid (names only). */
export function configuredAlertKeys(source: EnvSource): Set<string> {
  const keys = new Set<string>();
  const push = pushoverConfig(source);
  const pushMissing: readonly string[] = push.configured ? [] : push.missing;
  for (const key of [PUSHOVER_APP_TOKEN_KEY, PUSHOVER_USER_KEY_KEY]) {
    if (!pushMissing.includes(key)) keys.add(key);
  }
  const email = serverEnvSchema.shape.OPS_ALERT_EMAIL.safeParse(
    source[OPS_ALERT_EMAIL_KEY],
  );
  if (email.success && email.data !== undefined) keys.add(OPS_ALERT_EMAIL_KEY);
  if (alertHeartbeatUrl(source) !== undefined) {
    keys.add(ALERT_HEARTBEAT_URL_KEY);
  }
  return keys;
}

/** The newest acknowledgement of a test alert in `environment`, or null. */
export async function lastTestAcknowledgedAt(
  executor: OpsExecutor,
  environment: string,
): Promise<Date | null> {
  const [row] = await executor.execute(sql`
    SELECT max(acknowledged_at) AS at FROM ops_alert
     WHERE environment = ${environment} AND name = 'alerts.test'`);
  const at = row?.["at"];
  if (at instanceof Date) return at;
  return typeof at === "string" ? new Date(at) : null;
}

/** The gaps before `payments.stripe` may turn on here and now (defaults: this process). */
export async function stripeGoLiveGaps(
  executor: OpsExecutor,
  input: {
    readonly environment?: string;
    readonly source?: EnvSource;
    readonly now?: Date;
  } = {},
): Promise<GoLiveGap[]> {
  const environment = input.environment ?? currentEnvironment();
  if (environment !== "production") return [];
  return goLiveGaps({
    environment,
    configured: configuredAlertKeys(input.source ?? process.env),
    lastTestAcknowledgedAt: await lastTestAcknowledgedAt(executor, environment),
    now: input.now ?? new Date(),
  });
}
