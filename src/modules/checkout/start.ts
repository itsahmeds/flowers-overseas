/**
 * `POST /api/checkout/start` (spec 010 §2 "The entry from the product page", §5.2, §8, AC-6;
 * §14 A-founder-2026-10-22 items 1 D6, D7, D12, 4 and 7; AC-54, AC-55, AC-56, AC-62; TASK-203,
 * TASK-348). The route file is one line; the contract is here, testable without a server.
 *
 * The product page's submits ("Try a demo order" or, live, "Continue", and "Add to basket")
 * sit inside its existing form, so the body is a form post of `CheckoutStartSchema`: the
 * selection, the total and currency the page displayed, `then` (`checkout` or `basket`) and the
 * card message typed there (§14 A-orchestrator-2026-12-10e), which the new line keeps for step 2
 * and nothing else reads: no log line, `Location` or cookie carries it. In order:
 *
 *  1. **405** for anything but `POST` (the route exports `GET` only to say so);
 *  2. **403** unless `Origin` names this host (`x-forwarded-host`, else `Host`), the check Next's
 *     server actions make for themselves; a missing `Origin` is foreign;
 *  3. the body parsed by `CheckoutStartSchema`; an unknown product, tier or country, a malformed
 *     body, a price the provider cannot give or a product the database does not hold answers
 *     **303 to the product page with no query string** (or to the locale's home when there is no
 *     product page to go back to), and writes nothing;
 *  4. the basket the cookie names, when it is active and unplaced; with no cookie, an expired one
 *     or one for a placed basket, a new basket is started instead and the placed one is left as
 *     it was (AC-54);
 *  5. `currentCheckoutMode()` for the destination; `closed` stores no line (AC-56): back to the
 *     basket when there is one, else **303 to the checkout's closed state**
 *     (AC-3; TASK-531), carried by the `fo_checkout_echo` cookie and not the URL (AC-34;
 *     TASK-556), which says so and links back to the product;
 *  6. into an existing basket, **refusals write no line and 303 to `/{locale}/basket`**, which
 *     renders the notice from `checkout_draft.pending_notice`, never a query string: a mode other
 *     than the basket's (`other_mode`), a basket already at `BASKET_MAX_LINES` (`full`, also
 *     re-checked under the row lock), a line the provider cannot price in the basket's currency
 *     (`other_currency`);
 *  7. the price through spec 005, **in the basket's currency** (a new basket's is the one the
 *     product page showed for the locale); the line stores what the page displayed as its
 *     last-seen amount, so the next screen's notice names both amounts when they differ (AC-6);
 *  8. **append under the basket's row lock**, or a new basket with its first line and a fresh
 *     token; then **303** to `/{locale}/checkout` (`then=checkout`) or `/{locale}/basket`
 *     (`then=basket`, with the `added` notice).
 *
 * Cookies (item 7, AC-62): a new basket sets `fo_checkout` (its token, 30 days); an append sets
 * none (AC-6: no new token); every response that changes the number of lines sets `fo_basket` to
 * that number. Every response is `no-store` and carries no body; `/api/` is disallowed to crawlers
 * (spec 001), and robots directives are `modules/seo`'s alone. The one personal value is the card
 * message, stored on the line exactly where step 2 stores it; the logs name the draft by id with
 * codes and counts only (§8, AC-78). Nothing reads the buyer's residence, `Accept-Language`, an IP or a geo header (AC-76).
 */
import { z } from "zod";

import {
  BASKET_MAX_LINES,
  CHECKOUT_LIMITS,
  CHECKOUT_MAX_CODE_UNITS_PER_GRAPHEME,
} from "@/config/checkout";
import { PLAN_PRODUCT_SKU } from "@/config/plans";
import { type CountryIso2, isCountryIso2 } from "@/config/countries";
import type { CurrencyCode } from "@/config/currencies";
import { type LocaleCode, isLocaleCode } from "@/config/locales";
import { EnvValidationError } from "@/lib/env.schema";
import { logger } from "@/lib/logger";
import {
  type Quote,
  getProduct,
  listTiers,
  planPagePath,
  productAlternatePaths,
} from "@/modules/catalog";

import {
  basketCookieHeader,
  checkoutCookieHeader,
  draftTokenFromCookieHeader,
} from "./cookie";
import {
  type Draft,
  type DraftConnection,
  type PendingNotice,
  appendLine,
  createDraft,
  loadDraft,
  saveDraft,
} from "./draft";
import { dateRefusalReason } from "./dates";
import { closedEchoCookieHeader } from "./echo";
import { type CheckoutFlagReader, currentCheckoutMode } from "./mode";
import { planFirstDateStatus, planPriceFor } from "./plan";
import { currentPlanCheckoutMode } from "./plan-mode";
import {
  BasketCurrencyUnavailable,
  deriveLineQuote,
  deriveQuote,
} from "./pricing";
import { CheckoutStartSchema, PlanStartSchema } from "./schemas";

/** What a test injects; production passes nothing. */
export interface StartDependencies {
  readonly now?: () => Date;
  readonly connection?: DraftConnection;
  readonly flags?: CheckoutFlagReader;
}

const BASE_HEADERS = { "Cache-Control": "no-store" } as const;

function respond(
  status: number,
  headers: Record<string, string> = {},
  cookies: readonly string[] = [],
): Response {
  const all = new Headers({ ...BASE_HEADERS, ...headers });
  for (const cookie of cookies) all.append("Set-Cookie", cookie);
  return new Response(null, { status, headers: all });
}

function seeOther(location: string, cookies: readonly string[] = []): Response {
  return respond(303, { Location: location }, cookies);
}

/** `GET` and every other method: 405 with `Allow: POST`. */
export function methodNotAllowed(): Response {
  return respond(405, { Allow: "POST" });
}

/** Does `Origin` name the host this request was sent to? */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (origin === null || origin === "null") return false;
  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ??
    request.headers.get("host");
  if (host === null || host === "") return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Where the product page's two submits post (`formaction`, AC-5): `config/checkout-entry.ts`. */
export { CHECKOUT_START_PATH } from "@/config/checkout-entry";

/**
 * The product page's form as `CheckoutStartSchema` reads it (AC-5, TASK-206): the size radio is
 * named `tier` (the page's `GET` form shares it with the size island), and the page carries what
 * it displayed for **each** size as `expect-{tierKey}`, because the size can change after the
 * page was served; the one matching the posted size is `expectedTotalMinor`. A body already in the
 * schema's own shape passes unchanged.
 */
export function startFields(
  fields: Readonly<Record<string, string>>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (key === "tier" || key.startsWith("expect-")) continue;
    out[key] = value;
  }
  const tier = fields["tier"];
  if (out["tierKey"] === undefined && tier !== undefined) out["tierKey"] = tier;
  const shown =
    out["tierKey"] === undefined
      ? undefined
      : fields[`expect-${out["tierKey"]}`];
  if (out["expectedTotalMinor"] === undefined && shown !== undefined) {
    out["expectedTotalMinor"] = shown;
  }
  return out;
}

/** The longest value a posted field may have, in UTF-16 code units, before anything reads it. */
const FIELD_MAX_CODE_UNITS = 256;

/**
 * The card message's raw bound: step 2's own (`CARD_MESSAGE_MAX` graphemes at
 * `CHECKOUT_MAX_CODE_UNITS_PER_GRAPHEME` units each), so a message step 2 takes is never refused
 * here (spec 010 §14 A-orchestrator-2026-12-10e).
 */
const CARD_MESSAGE_MAX_CODE_UNITS =
  CHECKOUT_LIMITS.cardMessage * CHECKOUT_MAX_CODE_UNITS_PER_GRAPHEME;

/** The posted form: string fields only (a file part is refused), each key once, each bounded. */
const StartBodySchema = z
  .record(z.string().max(FIELD_MAX_CODE_UNITS), z.string())
  .refine((fields) =>
    Object.entries(fields).every(
      ([key, value]) =>
        value.length <=
        (key === "cardMessage"
          ? CARD_MESSAGE_MAX_CODE_UNITS
          : FIELD_MAX_CODE_UNITS),
    ),
  );

/**
 * The posted form as strings, the way `CheckoutStartSchema` reads it, or `null` for a body that is
 * not a form (`formData()` throws on any other content type) or carries a file.
 */
async function formFields(
  request: Request,
): Promise<Record<string, string> | null> {
  try {
    const parsed = StartBodySchema.safeParse(
      Object.fromEntries((await request.formData()).entries()),
    );
    return parsed.success ? startFields(parsed.data) : null;
  } catch {
    return null;
  }
}

/**
 * Where a refused start goes back to: the product page for this product, destination and locale
 * when it exists, else the locale's home, else the site root. Never with a query string.
 */
async function backTo(fields: Record<string, string> | null): Promise<string> {
  const locale = fields?.["locale"];
  const countryIso = fields?.["countryIso"];
  const sku = fields?.["sku"];
  if (locale === undefined || !isLocaleCode(locale)) return "/";
  if (
    countryIso !== undefined &&
    sku !== undefined &&
    isCountryIso2(countryIso) &&
    (await getProduct(sku).catch(() => null)) !== null
  ) {
    const paths = await productAlternatePaths({ sku, countryIso }).catch(
      () => ({}) as Readonly<Record<string, string>>,
    );
    const path = paths[locale];
    if (path !== undefined) return path;
  }
  return `/${locale}`;
}

function refused(code: string): void {
  logger.info({ code }, "checkout.refused");
}

/**
 * The product page offered the product but the runtime database holds no row for it: a database
 * migrated but not seeded (`pnpm db:seed --insert-only`), an operator's fault, so it is loud.
 */
function notInDatabase(): void {
  logger.error({ code: "product_not_in_database" }, "checkout.refused");
}

/** A refusal into an existing basket (item 4): the notice is stored, no line is (AC-78 keys). */
async function refuseIntoBasket(
  draft: Draft,
  locale: LocaleCode,
  code: PendingNotice | "closed",
  countryIso: string,
  now: Date,
  connection: DraftConnection | undefined,
): Promise<Response> {
  if (code !== "closed") {
    await saveDraft(draft.id, { pendingNotice: code }, now, connection);
  }
  logger.info(
    {
      draft_id: draft.id,
      code,
      country_iso: countryIso,
      mode: draft.mode,
    },
    "checkout.basket_refused",
  );
  return seeOther(`/${locale}/basket`);
}

/**
 * The name and Postgres `SQLSTATE` of an unexpected failure, for the log line: never its message,
 * which can quote a row (`Key (…)=(…)`), a query's parameters or a connection string. Drizzle
 * wraps the driver's error, so the `SQLSTATE` is looked for along the `cause` chain: `42P01` (a
 * table missing: the runtime database is not migrated), `42501` (a role or grant), `28P01` (the
 * login), `3D000` (no such database).
 */
export function failureFields(error: unknown): Record<string, string> {
  const fields: Record<string, string> = {
    error_name: error instanceof Error ? error.name : typeof error,
  };
  for (
    let current: unknown = error, depth = 0;
    typeof current === "object" && current !== null && depth < 5;
    current = (current as { cause?: unknown }).cause, depth += 1
  ) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string" && /^[0-9A-Z]{5}$/u.test(code)) {
      fields["sql_state"] = code;
      break;
    }
  }
  return fields;
}

/**
 * `POST /api/checkout/start`. Never a 500 (TASK-504): whatever the steps below throw (a database
 * that is unreachable or not migrated, a role without a grant, an environment that fails
 * validation) is logged once at error level with the code `start_failed`, the error's name and
 * its `SQLSTATE`, and the buyer is sent back to the product page, which shows the destination's
 * state, exactly like any other refusal. Nothing is written by a start that failed.
 */
export async function startCheckout(
  request: Request,
  dependencies: StartDependencies = {},
): Promise<Response> {
  if (request.method !== "POST") return methodNotAllowed();
  if (!isSameOrigin(request)) {
    refused("foreign_origin");
    return respond(403);
  }

  const fields = await formFields(request);
  try {
    return await startFromFields(request, fields, dependencies);
  } catch (error) {
    logger.error(
      { code: "start_failed", ...failureFields(error) },
      "checkout.refused",
    );
    return seeOther(await backTo(fields).catch(() => "/"));
  }
}

/** A refused plan start: nothing is written and the buyer goes back to the plan page. */
function planRefused(code: string, fields: Record<string, string>): Response {
  refused(code);
  const locale = fields["locale"];
  const countryIso = fields["countryIso"];
  return seeOther(
    locale !== undefined &&
      isLocaleCode(locale) &&
      countryIso !== undefined &&
      isCountryIso2(countryIso)
      ? planPagePath(locale, countryIso)
      : "/",
  );
}

/**
 * A plan page's Continue (spec 049 §2 "Buying a plan", §15 A-orchestrator-2026-10-25; AC-6;
 * TASK-482): always a new subscription draft (a plan is checked out on its own, never in a
 * basket), with one line, the plan product in the posted size on the first date, and the plan's
 * number of deliveries. Refused back to the plan page, writing nothing, for a malformed post, a
 * product other than the plan product, a size it does not have, a plan `closed` for the
 * destination (`currentPlanCheckoutMode`: the flag off, a `demo` checkout, or `live` without
 * `planReadiness()`), or a plan the checkout cannot price as `planPriceProjection()` does. A
 * first date that no longer starts a plan at `now` is not carried: step 1 asks for one.
 *
 * The line's last-seen amount is one delivery's share of the total the page displayed (the
 * page's totals are whole multiples), so the price-changed notice opens on step 1 exactly when
 * the plan's total moved since the page was served.
 */
async function startPlan(
  fields: Record<string, string>,
  dependencies: StartDependencies,
): Promise<Response> {
  const parsed = PlanStartSchema.safeParse(fields);
  if (!parsed.success || !isCountryIso2(parsed.data.countryIso)) {
    return planRefused("invalid_selection", fields);
  }
  const start = parsed.data;
  const countryIso = start.countryIso as CountryIso2;
  const tiers =
    start.sku === PLAN_PRODUCT_SKU
      ? await listTiers(start.sku).catch(() => [])
      : [];
  if (!tiers.some((tier) => tier.tierKey === start.tierKey)) {
    return planRefused("unknown_tier", fields);
  }
  const mode = await currentPlanCheckoutMode({
    countryIso,
    locale: start.locale,
    ...(dependencies.flags === undefined ? {} : { flags: dependencies.flags }),
  });
  if (mode === "closed") return planRefused("plan_checkout_closed", fields);

  const now = (dependencies.now ?? (() => new Date()))();
  const posted = start.date ?? null;
  const firstDate =
    posted !== null &&
    (await planFirstDateStatus(countryIso, posted, start.deliveries, now))
      .status === "ok"
      ? posted
      : null;
  const selection = {
    countryIso,
    sku: start.sku,
    tierKey: start.tierKey,
    deliveryDate: firstDate,
    addonKeys: [] as string[],
  };
  let quote: Quote;
  try {
    quote = await deriveQuote({ locale: start.locale, ...selection }, now);
  } catch {
    return planRefused("no_price", fields);
  }
  const line = {
    countryIso,
    sku: start.sku,
    tierKey: start.tierKey,
    deliveryDate: firstDate,
    quote,
    lastSeen: {
      amountMinor: Math.floor(start.expectedTotalMinor / start.deliveries),
      currency: start.expectedCurrency,
    },
  };
  const price = await planPriceFor(line, start.deliveries, start.locale).catch(
    () => null,
  );
  if (price === null) return planRefused("no_price", fields);

  const created = await createDraft(
    {
      locale: start.locale,
      mode,
      line,
      expected: {
        amountMinor: start.expectedTotalMinor,
        currency: start.expectedCurrency,
      },
      planDeliveries: start.deliveries,
      now,
    },
    dependencies.connection,
  );
  if (created === null) {
    notInDatabase();
    return planRefused("product_not_in_database", fields);
  }
  logger.info(
    {
      draft_id: created.draftId,
      country_iso: countryIso,
      mode,
      deliveries: start.deliveries,
    },
    "checkout.plan_started",
  );
  return seeOther(`/${start.locale}/checkout`, [
    checkoutCookieHeader(created.token),
    basketCookieHeader(1),
  ]);
}

async function startFromFields(
  request: Request,
  fields: Record<string, string> | null,
  dependencies: StartDependencies,
): Promise<Response> {
  if (fields?.["kind"] === "subscription") {
    return startPlan(fields, dependencies);
  }
  const parsed = CheckoutStartSchema.safeParse(fields ?? undefined);
  if (!parsed.success) {
    refused("invalid_selection");
    return seeOther(await backTo(fields));
  }
  const start = parsed.data;
  const locale: LocaleCode = start.locale;
  if (!isCountryIso2(start.countryIso)) {
    refused("unknown_country");
    return seeOther(await backTo(fields));
  }
  const countryIso = start.countryIso;

  const product = await getProduct(start.sku).catch(() => null);
  const tiers =
    product === null ? [] : await listTiers(start.sku).catch(() => []);
  if (!tiers.some((tier) => tier.tierKey === start.tierKey)) {
    refused(product === null ? "unknown_product" : "unknown_tier");
    return seeOther(await backTo(fields));
  }

  const now = (dependencies.now ?? (() => new Date()))();
  const connection = dependencies.connection;
  const lookup = await loadDraft(
    draftTokenFromCookieHeader(request.headers.get("cookie")),
    now,
    connection,
  );
  // A placed basket is read-only (AC-52): the next add starts a new one, with a new token.
  const basket =
    lookup.status === "active" && lookup.draft.purchaseId === null
      ? lookup.draft
      : null;

  const mode = await currentCheckoutMode({
    countryIso,
    locale,
    ...(dependencies.flags === undefined ? {} : { flags: dependencies.flags }),
  });
  if (mode === "closed") {
    logger.info(
      { reason: "mode_closed", country_iso: countryIso },
      "checkout.closed",
    );
    return basket === null
      ? seeOther(`/${locale}/checkout`, [
          closedEchoCookieHeader(locale, { countryIso, sku: start.sku }),
        ])
      : refuseIntoBasket(basket, locale, "closed", countryIso, now, connection);
  }
  if (basket !== null && basket.mode !== mode) {
    return refuseIntoBasket(
      basket,
      locale,
      "other_mode",
      countryIso,
      now,
      connection,
    );
  }
  if (basket !== null && basket.lines.length >= BASKET_MAX_LINES) {
    return refuseIntoBasket(
      basket,
      locale,
      "full",
      countryIso,
      now,
      connection,
    );
  }

  // The product page offers a date only when the destination is live (spec 009 AC-8); in `demo`
  // and `test` step 1 shows the demo calendar, so a posted date is not carried over. A live date
  // the destination cannot deliver at `now` (a day already past, a closed Sunday, a holiday, a
  // passed cutoff: a cached page can still show one) is refused here, never stored: the line
  // starts with no date and step 1 asks for one (TASK-504).
  const postedDate = mode === "live" ? (start.date ?? null) : null;
  const dateRefusal =
    postedDate === null ? null : dateRefusalReason(countryIso, postedDate, now);
  if (dateRefusal !== null) {
    logger.info(
      { reason_key: dateRefusal, country_iso: countryIso, mode },
      "checkout.date_refused",
    );
  }
  const deliveryDate = dateRefusal === null ? postedDate : null;
  const selection = {
    countryIso,
    sku: start.sku,
    tierKey: start.tierKey,
    deliveryDate,
    addonKeys: [] as string[],
  };
  const basketCurrency = (basket?.currency ?? null) as CurrencyCode | null;
  let signed: Quote;
  try {
    signed =
      basket === null || basketCurrency === null
        ? await deriveQuote({ locale, ...selection }, now)
        : await deriveLineQuote(selection, basketCurrency, locale, now);
  } catch (error) {
    if (basket !== null && error instanceof BasketCurrencyUnavailable) {
      return refuseIntoBasket(
        basket,
        locale,
        "other_currency",
        countryIso,
        now,
        connection,
      );
    }
    if (error instanceof EnvValidationError) {
      // A deployment without `QUOTE_SIGNING_SECRET` cannot sign a price, so every start is sent
      // back to the product page: an operator's fault, not the buyer's, and loud (TASK-504). The
      // code is the one field, so nothing of the secret can reach a log.
      logger.error({ code: "quote_signing_unavailable" }, "checkout.refused");
    } else refused("no_price");
    return seeOther(await backTo(fields));
  }

  // What the product page displayed: the line's last-seen amount, in its own currency (AC-6).
  const lastSeen = {
    amountMinor: z.number().int().nonnegative().parse(start.expectedTotalMinor),
    currency: start.expectedCurrency,
  };
  // The card message typed on the product page goes on the line, so step 2 opens with it (spec
  // 010 §14 A-orchestrator-2026-12-10e). It is never logged, and no redirect names it.
  const line = {
    countryIso,
    sku: start.sku,
    tierKey: start.tierKey,
    deliveryDate,
    quote: signed,
    lastSeen,
    ...(start.cardMessage === undefined
      ? {}
      : { cardMessage: start.cardMessage }),
  };
  const destination =
    start.then === "basket" ? `/${locale}/basket` : `/${locale}/checkout`;
  const notice: PendingNotice | null = start.then === "basket" ? "added" : null;
  const priceNotice = (draftId: string): void => {
    if (
      lastSeen.amountMinor !== signed.totalMinor ||
      lastSeen.currency !== signed.currency
    ) {
      logger.info(
        {
          draft_id: draftId,
          country_iso: countryIso,
          mode,
          code: "price_changed",
        },
        "checkout.price_changed",
      );
    }
  };

  if (basket !== null) {
    const appended = await appendLine(basket.id, line, now, connection, notice);
    if (appended.status === "full") {
      return refuseIntoBasket(
        basket,
        locale,
        "full",
        countryIso,
        now,
        connection,
      );
    }
    if (appended.status === "appended") {
      logger.info(
        {
          draft_id: basket.id,
          position: appended.position,
          country_iso: countryIso,
          mode,
        },
        "checkout.basket_line_added",
      );
      priceNotice(basket.id);
      // Positions have no gap, so the new line's position is the number of lines.
      return seeOther(destination, [basketCookieHeader(appended.position)]);
    }
    if (appended.status === "missing") {
      notInDatabase();
      return seeOther(await backTo(fields));
    }
    // `placed`: placed between the read and the lock; a new basket below.
  }

  const created = await createDraft(
    { locale, mode, line, expected: lastSeen, pendingNotice: notice, now },
    connection,
  );
  if (created === null) {
    notInDatabase();
    return seeOther(await backTo(fields));
  }
  logger.info(
    { draft_id: created.draftId, position: 1, country_iso: countryIso, mode },
    "checkout.basket_line_added",
  );
  priceNotice(created.draftId);
  return seeOther(destination, [
    checkoutCookieHeader(created.token),
    basketCookieHeader(1),
  ]);
}
