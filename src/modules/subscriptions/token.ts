/**
 * The plan link and the plan reference (spec 049 §2 "What the buyer sees", §5.2 `token.ts`;
 * AC-21; TASK-483).
 *
 * A plan link is spec 018's tracking scheme on the plan's own columns: `signed-link`'s `plan`
 * purpose over exactly `{ publicToken, version }` (`TrackingToken`), so the URL carries no id,
 * reference, date or anything personal. `resolvePlanToken` answers `PLAN_TOKEN_FAILURE` for every
 * cause: a bad MAC or another purpose, a payload that is not exactly the two keys, an unknown
 * plan, a stale `token_version`, and a plan more than `TRACKING_LINK_DAYS` past its last delivery
 * date or 90 days past its cancellation, whichever comes first (spec 018 §13 Q7 read for a plan).
 *
 * The plan reference `FP-XXXX-XXXX` is the plan id's first eight hex digits, upper case: a label
 * for the buyer and the cancel page, never a key (the cancel page and the lookup also need the
 * buyer's email). No column holds it, so no migration was added for it.
 *
 * Nothing here logs a token or a plan's data.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { isLocaleCode } from "@/config/locales";
import { type SignedLinkOptions, sign, verify } from "@/lib/signed-link";
import {
  TRACKING_LINK_DAYS,
  TrackingToken,
  type EngineConnection,
  type OrderExecutor,
  withExecutor,
} from "@/modules/orders";

/** `FP-` and two groups of four upper-case hex digits. */
export const PLAN_REFERENCE_PATTERN = /^FP-[0-9A-F]{4}-[0-9A-F]{4}$/u;

/** The plan's reference, from its id. */
export function planReference(subscriptionId: string): string {
  const hex = z.uuid().parse(subscriptionId).replaceAll("-", "").toUpperCase();
  return `FP-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}

/** The id prefix a reference names (lower case, eight hex digits), or `null`. */
export function referencePrefix(reference: string): string | null {
  const normalised = reference.trim().toUpperCase();
  if (!PLAN_REFERENCE_PATTERN.test(normalised)) return null;
  return normalised.slice(3).replace("-", "").toLowerCase();
}

/** The one failure value of `resolvePlanToken`, for every cause. */
export const PLAN_TOKEN_FAILURE: { readonly ok: false } = Object.freeze({
  ok: false,
});

export type PlanTokenResolution =
  | { readonly ok: true; readonly subscriptionId: string }
  | typeof PLAN_TOKEN_FAILURE;

export interface PlanTokenOptions extends EngineConnection {
  readonly secret?: string;
  readonly now?: () => Date;
  readonly origin?: string;
}

function linkOptions(options: PlanTokenOptions | undefined): SignedLinkOptions {
  return {
    ...(options?.secret === undefined ? {} : { secret: options.secret }),
    ...(options?.now === undefined ? {} : { now: options.now }),
  };
}

const TokenRow = z.object({
  public_token: z.string(),
  token_version: z.coerce.number().int().positive(),
});

const ResolveRow = z.object({
  id: z.uuid(),
  token_version: z.coerce.number().int().positive(),
  expired: z.boolean(),
});

async function tokenFor(
  executor: OrderExecutor,
  subscriptionId: string,
  options: PlanTokenOptions | undefined,
): Promise<string> {
  const [row] = await executor.execute(sql`
    SELECT public_token, token_version FROM subscription
    WHERE id = ${z.uuid().parse(subscriptionId)}`);
  if (row === undefined) throw new Error("plan link: no such plan");
  const { public_token: publicToken, token_version: version } =
    TokenRow.parse(row);
  return sign(
    "plan",
    TrackingToken.parse({ publicToken, version }),
    undefined,
    linkOptions(options),
  );
}

/** `/{locale}/plan/{token}` on the site origin, for S1 to S3 and the lookup email. */
export async function planLinkFor(
  subscriptionId: string,
  locale: string,
  options?: PlanTokenOptions,
): Promise<string> {
  if (!isLocaleCode(locale)) throw new Error("plan link: unknown locale");
  const token = await withExecutor(
    options,
    "subscriptions.plan_link",
    (executor) => tokenFor(executor, subscriptionId, options),
  );
  const origin = z
    .url()
    .parse(
      options?.origin ??
        process.env["NEXT_PUBLIC_SITE_URL"] ??
        "http://localhost:3000",
    )
    .replace(/\/+$/u, "");
  return `${origin}/${locale}/plan/${token}`;
}

/** The plan a link opens, or `PLAN_TOKEN_FAILURE`. */
export async function resolvePlanToken(
  token: string,
  options?: PlanTokenOptions,
): Promise<PlanTokenResolution> {
  const verified = verify("plan", token, linkOptions(options));
  if (!verified.ok) return PLAN_TOKEN_FAILURE;
  const parsed = TrackingToken.safeParse(verified.payload);
  if (!parsed.success) return PLAN_TOKEN_FAILURE;
  const now = (options?.now ?? (() => new Date()))();
  const row = await withExecutor(
    options,
    "subscriptions.plan_resolve",
    async (executor) => {
      // The link's end: local midnight starting the 91st day after the last delivery date in the
      // destination's zone, or 90 days after the cancellation, whichever is earlier.
      const [found] = await executor.execute(sql`
        SELECT s.id, s.token_version,
               ${now.toISOString()}::timestamptz >= LEAST(
                 ((SELECT max(d.scheduled_date) FROM subscription_delivery d
                   WHERE d.subscription_id = s.id) + ${TRACKING_LINK_DAYS + 1}::int)::timestamp
                   AT TIME ZONE c.iana_zone,
                 s.cancelled_at + make_interval(days => ${TRACKING_LINK_DAYS}::int)
               ) AS expired
        FROM subscription s
        JOIN country c ON c.id = s.destination_country_id
        WHERE s.public_token = ${parsed.data.publicToken}`);
      return found;
    },
  );
  if (row === undefined) return PLAN_TOKEN_FAILURE;
  const resolved = ResolveRow.safeParse(row);
  if (!resolved.success) return PLAN_TOKEN_FAILURE;
  if (resolved.data.token_version !== parsed.data.version) {
    return PLAN_TOKEN_FAILURE;
  }
  if (resolved.data.expired) return PLAN_TOKEN_FAILURE;
  return { ok: true, subscriptionId: resolved.data.id };
}
