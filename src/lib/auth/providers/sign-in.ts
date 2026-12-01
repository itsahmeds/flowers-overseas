/**
 * "Continue with Google" and "Continue with Apple" for buyers: the start, the two callbacks and
 * linking without takeover (spec 018 §14 A-founder-2026-10-25a S.1 to S.3, S.6, S.10; AC-49 as
 * amended, AC-64, AC-65, AC-66, AC-70, AC-73; TASK-414).
 *
 *  - `startBuyerProviderSignIn` (the server action's work): Zod `provider` and `return`; `return`
 *    maps to C.4's targets (`checkout` to `/{locale}/checkout`, anything else to the account). Flag
 *    off or configuration absent answers `?state=provider-error` without any request to the
 *    provider (`flag_off`, `config_missing`). Otherwise Auth.js's redirect, the transient cookies
 *    and the return path in `callback-url`.
 *  - `buyerProviderCallback` (the two route handlers): in one transaction, Auth.js checks `state`,
 *    PKCE and `nonce`, and S.3 decides before anything is written:
 *      1. a link for (provider, `sub`) exists: that user signs in, whatever the email says now;
 *      2. no email, or one under `invalid`: refused (`no_email`);
 *      3. trusted (`isTrustedEmail`): the user with that email gains the link, or a user is created
 *         (`emailVerified` now, `image` null), then C.4's customer link (`linkBuyerCustomer`: a
 *         redacted customer is never linked) and the provider's name on a null `customer.name`;
 *      4. untrusted: nothing linked or created and no session; one `auth_pending_link` (hashes
 *         only, one hour), the `pending-link` cookie, T14 through the core, `?state=confirm-email`.
 *    The answer is a `303` with `Referrer-Policy: no-referrer` to a URL that carries none of the
 *    provider's query: the stored return path, or the account page with our own `state`.
 *  - `consumePendingLink` (the email confirm's `afterSignIn`): the same browser, the same email
 *    hash, inside the confirm's transaction: the `accounts` row is inserted and the pending row
 *    deleted. Another browser has no cookie, so it links nothing.
 *
 * Logs (S.10, AC-73): `auth.buyer.provider_start {provider}`, `provider_link {provider, outcome}`,
 * `provider_error {provider, code}`, `signed_in {method, first}`. Never an email, a name, a `sub`,
 * a `code`, a `state`, a `nonce` or a token.
 */
import { randomBytes } from "node:crypto";

import type { Adapter } from "@auth/core/adapters";
import type { Provider } from "@auth/core/providers";
import type { Account, Profile } from "@auth/core/types";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import {
  accounts,
  authPendingLink,
  sessions,
  users,
} from "../../../../db/schema/auth";
import { customer } from "../../../../db/schema/customers";
import { isLocaleCode } from "@/config/locales";

import {
  appleProviderConfig,
  authSecret,
  googleProviderConfig,
  type AppleProviderConfig,
  type GoogleProviderConfig,
} from "../../env.auth";
import { isEnabled } from "../../flags";
import { logger } from "../../logger";
import { raiseLegacyAlert } from "../../../modules/ops";

import {
  type AuthRunner,
  createAuthAdapter,
  systemAuthRunner,
} from "../adapter";
import {
  accountPath,
  buyerAuth,
  isBuyerAllowedAddress,
  linkBuyerCustomer,
} from "../buyer";
import {
  clearedTransientCookies,
  completeOAuth,
  startOAuth,
  type OAuthFailure,
} from "../oauth";
import { type OAuthProviderId, oauthProviderIds } from "../schema";
import {
  AUTH_RESPONSE_HEADERS,
  type AuthSurface,
  type SetCookie,
  serialiseSetCookie,
} from "../surface";
import { hashIdentifier, normaliseEmail } from "../tokens";

import {
  type ProviderClaims,
  ProviderClaimsSchema,
  isTrustedEmail,
} from "./claims";
import { appleName, appleProvider, googleProvider } from "./config";
import {
  PENDING_LINK_COOKIE,
  PENDING_LINK_MAX_AGE_SECONDS,
  sha256,
} from "./pending-link";

/** S.10's error codes. */
export type ProviderErrorCode =
  | "access_denied"
  | "state_mismatch"
  | "no_email"
  | "flag_off"
  | "config_missing"
  | "provider_unavailable";

/** S.10's link outcomes. */
export type ProviderLinkOutcome =
  | "existing"
  | "linked"
  | "created"
  | "confirmation_required"
  | "pending_confirmed";

/** The flag of each provider (S.6). */
export const PROVIDER_FLAGS = {
  google: "auth.provider.google",
  apple: "auth.provider.apple",
} as const;

/** The alert of S.10: more than this many errors other than `access_denied` in an hour. */
export const PROVIDER_ERROR_ALERT_ABOVE = 10;
export const PROVIDER_ERROR_ALERT = "auth.buyer.provider_errors";

const DEFAULT_LOCALE = "en";

export interface ProviderSignInDeps {
  readonly auth?: AuthSurface;
  readonly run?: AuthRunner;
  readonly flagOn?: (provider: OAuthProviderId) => Promise<boolean>;
  readonly google?: () => GoogleProviderConfig | null;
  readonly apple?: () => AppleProviderConfig | null;
  readonly secret?: () => string;
  readonly siteOrigin?: () => string;
  readonly now?: () => Date;
  /** Raises the founder alert (default: `raiseLegacyAlert`). */
  readonly alert?: (count: number) => void;
}

/** The form of the start action (S.1). `return` other than `checkout` lands on the account. */
export const StartProviderSignInSchema = z.object({
  provider: z.enum(oauthProviderIds),
  return: z.enum(["account", "checkout"]).default("account").catch("account"),
  locale: z
    .string()
    .max(16)
    .refine((value) => isLocaleCode(value))
    .catch(DEFAULT_LOCALE)
    .default(DEFAULT_LOCALE),
});

/** The locale of an admitted return path (`/{locale}/…`), or the default. */
function localeOfPath(path: string | null): string {
  const locale = path?.split("/")[1] ?? "";
  return isLocaleCode(locale) ? locale : DEFAULT_LOCALE;
}

/** `/{locale}/account?state={state}`. */
function accountState(locale: string, state: string): string {
  return `${accountPath(locale)}?state=${state}`;
}

/** Errors other than `access_denied` in the trailing hour (one replica, ADR-0018). */
const recentErrors: number[] = [];

function logProviderError(
  provider: OAuthProviderId,
  code: ProviderErrorCode,
  deps: ProviderSignInDeps,
): void {
  logger.warn({ provider, code }, "auth.buyer.provider_error");
  if (code === "access_denied") return;
  const at = (deps.now ?? (() => new Date()))().getTime();
  recentErrors.push(at);
  while ((recentErrors[0] ?? at) <= at - 60 * 60 * 1000) recentErrors.shift();
  if (recentErrors.length > PROVIDER_ERROR_ALERT_ABOVE) {
    (
      deps.alert ??
      ((count: number) => {
        raiseLegacyAlert(
          PROVIDER_ERROR_ALERT,
          { count },
          { fingerprint: [PROVIDER_ERROR_ALERT] },
        );
      })
    )(recentErrors.length);
  }
}

/** The provider's Auth.js configuration, or why there is none (S.6). No request is made here. */
async function resolveProvider(
  provider: OAuthProviderId,
  deps: ProviderSignInDeps,
): Promise<{ provider: Provider } | { code: "flag_off" | "config_missing" }> {
  const flagOn =
    deps.flagOn ?? ((id: OAuthProviderId) => isEnabled(PROVIDER_FLAGS[id]));
  if (!(await flagOn(provider))) return { code: "flag_off" };
  if (provider === "google") {
    const config = (deps.google ?? (() => googleProviderConfig(process.env)))();
    return config === null
      ? { code: "config_missing" }
      : { provider: googleProvider(config) };
  }
  const config = (deps.apple ?? (() => appleProviderConfig(process.env)))();
  return config === null
    ? { code: "config_missing" }
    : { provider: appleProvider(config, deps.now) };
}

/**
 * Which buttons render (S.1, S.6): a provider whose flag is on and whose configuration is present.
 * Reads the flags and the environment only; nothing contacts a provider.
 */
export async function availableProviders(
  deps: ProviderSignInDeps = {},
): Promise<Record<OAuthProviderId, boolean>> {
  const shown = async (id: OAuthProviderId): Promise<boolean> => {
    try {
      return !("code" in (await resolveProvider(id, deps)));
    } catch {
      // A flag that cannot be read hides the button; the email form still works.
      return false;
    }
  };
  const [google, apple] = await Promise.all(oauthProviderIds.map(shown));
  return { google: google === true, apple: apple === true };
}

const secretOf = (deps: ProviderSignInDeps): string =>
  (deps.secret ?? (() => authSecret(process.env)))();

const originOf = (deps: ProviderSignInDeps): string =>
  (
    deps.siteOrigin ??
    (() => process.env["NEXT_PUBLIC_SITE_URL"] ?? "http://localhost:3000")
  )();

/** What the start action answers: where to go, and the cookies to set first. */
export interface ProviderStart {
  readonly location: string;
  readonly cookies: readonly SetCookie[];
}

/**
 * The start action (S.1, S.6, AC-64, AC-70): Auth.js's redirect to the provider, or `303` to
 * `?state=provider-error` without contacting it.
 */
export async function startBuyerProviderSignIn(
  fields: Record<string, unknown>,
  deps: ProviderSignInDeps = {},
): Promise<ProviderStart> {
  const auth = deps.auth ?? buyerAuth;
  const parsed = StartProviderSignInSchema.safeParse(fields);
  if (!parsed.success) {
    return {
      location: accountState(DEFAULT_LOCALE, "provider-error"),
      cookies: [],
    };
  }
  const { provider, locale } = parsed.data;
  const failed = accountState(locale, "provider-error");
  const resolved = await resolveProvider(provider, deps);
  if ("code" in resolved) {
    logProviderError(provider, resolved.code, deps);
    return { location: failed, cookies: [] };
  }
  const landing =
    parsed.data.return === "checkout"
      ? `/${locale}/checkout`
      : accountPath(locale);
  try {
    const started = await startOAuth({
      surface: auth,
      secret: secretOf(deps),
      siteOrigin: originOf(deps),
      provider: resolved.provider,
      providerId: provider,
      adapter: createAuthAdapter(deps.run ?? systemAuthRunner),
    });
    logger.info({ provider }, "auth.buyer.provider_start");
    return {
      location: started.location,
      cookies: [...started.cookies, auth.returnPathCookie(landing)],
    };
  } catch (error) {
    logger.error(
      { provider, error_name: error instanceof Error ? error.name : "unknown" },
      "auth.buyer.provider_start_failed",
    );
    logProviderError(provider, "provider_unavailable", deps);
    return { location: failed, cookies: [] };
  }
}

/** What S.3 decided inside the `signIn` callback. */
type Decision =
  | { readonly kind: "none" }
  | {
      readonly kind: "sign_in";
      readonly outcome: "existing" | "linked" | "created";
      readonly name: string | null;
    }
  | {
      readonly kind: "pending";
      readonly email: string;
      readonly cookie: string;
    }
  | { readonly kind: "refused"; readonly code: ProviderErrorCode };

/**
 * The name this answer carries (S.2): Google's `name` claim, or Apple's `user` form field, which
 * Apple sends on the first authorisation only. Never the stored user's name.
 */
function providerName(
  provider: OAuthProviderId,
  profile: Profile | undefined,
  claims: ProviderClaims,
): string | null {
  if (provider === "apple") return appleName(profile?.["user"]);
  return claims.name?.trim() || null;
}

/** S.3 items 1 to 6, in the callback's transaction, before Auth.js links or creates anything. */
async function decide(
  run: AuthRunner,
  provider: OAuthProviderId,
  account: Account | null | undefined,
  profile: Profile | undefined,
  now: Date,
): Promise<Decision> {
  const claims = ProviderClaimsSchema.safeParse(profile);
  if (account === null || account === undefined || !claims.success) {
    return { kind: "refused", code: "provider_unavailable" };
  }
  const name = providerName(provider, profile, claims.data);
  const linked = await run(async (db) => {
    const [row] = await db
      .select({ userId: accounts.userId })
      .from(accounts)
      .where(
        and(
          eq(accounts.provider, provider),
          eq(accounts.providerAccountId, account.providerAccountId),
        ),
      );
    return row;
  });
  if (linked !== undefined)
    return { kind: "sign_in", outcome: "existing", name };
  const email =
    claims.data.email === undefined ? "" : normaliseEmail(claims.data.email);
  if (email === "" || !isBuyerAllowedAddress(email)) {
    return { kind: "refused", code: "no_email" };
  }
  if (isTrustedEmail(provider, claims.data)) {
    const [existing] = await run((db) =>
      db.select({ id: users.id }).from(users).where(eq(users.email, email)),
    );
    return {
      kind: "sign_in",
      outcome: existing === undefined ? "created" : "linked",
      name,
    };
  }
  const cookie = randomBytes(32).toString("base64url");
  await run((db) =>
    db.insert(authPendingLink).values({
      cookieHash: sha256(cookie),
      provider,
      providerAccountId: account.providerAccountId,
      identifierHash: hashIdentifier(email),
      expiresAt: new Date(now.getTime() + PENDING_LINK_MAX_AGE_SECONDS * 1000),
    }),
  );
  return { kind: "pending", email, cookie };
}

/** C.4's customer link for the session's user and the provider's name on a null name (S.3 8). */
async function afterProviderSignIn(
  run: AuthRunner,
  sessionToken: string,
  name: string | null,
  now: () => Date,
): Promise<{ first: boolean }> {
  const [owner] = await run((db) =>
    db
      .select({ userId: sessions.userId, email: users.email })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(eq(sessions.sessionToken, sessionToken)),
  );
  if (owner === undefined) throw new Error("provider: no session row");
  const { customerId, first } = await linkBuyerCustomer(
    owner.userId,
    owner.email,
    { run, now },
  );
  if (name !== null) {
    await run((db) =>
      db
        .update(customer)
        .set({ name })
        .where(and(eq(customer.id, customerId), isNull(customer.name))),
    );
  }
  return { first };
}

/** A `303` from a callback: no cache, no index, no referrer, and only our own URL. */
function landing(location: string, cookies: readonly SetCookie[]): Response {
  const headers = new Headers(AUTH_RESPONSE_HEADERS);
  headers.set("location", location);
  headers.set("referrer-policy", "no-referrer");
  for (const cookie of cookies) {
    headers.append("set-cookie", serialiseSetCookie(cookie));
  }
  return new Response(null, { status: 303, headers });
}

/** The `OAuthFailure` of the core as S.10's code. */
const codeOf = (failure: OAuthFailure): ProviderErrorCode =>
  failure === "refused" ? "provider_unavailable" : failure;

/**
 * `GET /api/auth/buyer/callback/google` and `POST /api/auth/buyer/callback/apple` (S.2, S.3).
 * No Origin check: Apple's `POST` comes from `appleid.apple.com`; `state`, PKCE and `nonce` are
 * the protection.
 */
export async function buyerProviderCallback(
  request: Request,
  provider: OAuthProviderId,
  deps: ProviderSignInDeps = {},
): Promise<Response> {
  const auth = deps.auth ?? buyerAuth;
  const run = deps.run ?? systemAuthRunner;
  const now = deps.now ?? (() => new Date());
  const cookieHeader = request.headers.get("cookie");
  const stored = auth.readReturnPath(cookieHeader);
  const locale = localeOfPath(stored);
  const cleared = clearedTransientCookies(auth);
  const fail = (code: ProviderErrorCode): Response => {
    logProviderError(provider, code, deps);
    return landing(accountState(locale, "provider-error"), [
      ...cleared,
      auth.returnPathCookie(undefined),
    ]);
  };
  const resolved = await resolveProvider(provider, deps);
  if ("code" in resolved) return fail(resolved.code);

  let decision: Decision = { kind: "none" };
  let result: { sessionToken: string; first: boolean } | OAuthFailure;
  try {
    result = await run(async (db) => {
      const inTx: AuthRunner = (fn) => fn(db);
      const base = createAuthAdapter(inTx);
      const createUser = base.createUser;
      if (createUser === undefined) throw new Error("adapter: no createUser");
      const adapter: Adapter = {
        ...base,
        // S.3 item 3: a created user's email is verified now (the provider vouched for it, or the
        // decision would have refused), and the picture is never stored.
        createUser: (user) =>
          createUser({
            ...user,
            emailVerified: user.emailVerified ?? now(),
            image: null,
          }),
      };
      const outcome = await completeOAuth(
        {
          surface: auth,
          secret: secretOf(deps),
          siteOrigin: originOf(deps),
          provider: resolved.provider,
          providerId: provider,
          adapter,
          signIn: async ({ account, profile }) => {
            decision = await decide(inTx, provider, account, profile, now());
            return decision.kind === "sign_in";
          },
        },
        request,
      );
      if (!outcome.ok) return outcome.failure;
      const name = decision.kind === "sign_in" ? decision.name : null;
      const { first } = await afterProviderSignIn(
        inTx,
        outcome.sessionToken,
        name,
        now,
      );
      return { sessionToken: outcome.sessionToken, first };
    });
  } catch (error) {
    logger.error(
      { provider, error_name: error instanceof Error ? error.name : "unknown" },
      "auth.buyer.provider_callback_failed",
    );
    return fail("provider_unavailable");
  }

  const settled = decision as Decision;
  if (typeof result !== "string") {
    const outcome = settled.kind === "sign_in" ? settled.outcome : "existing";
    logger.info({ provider, outcome }, "auth.buyer.provider_link");
    logger.info(
      { method: provider, first: result.first },
      "auth.buyer.signed_in",
    );
    return landing(stored ?? accountPath(locale), [
      {
        name: auth.cookies.sessionToken,
        value: result.sessionToken,
        path: auth.config.cookiePath,
        maxAge: auth.config.sessionMaxAgeSeconds,
        sameSite: "Lax",
      },
      ...cleared,
      auth.returnPathCookie(undefined),
    ]);
  }
  if (settled.kind === "pending") {
    logger.info(
      { provider, outcome: "confirmation_required" },
      "auth.buyer.provider_link",
    );
    // T14 through the core, after the response: its limits apply, and the answer is the same
    // whether or not a link was sent.
    auth.queueSignInLink(settled.email, locale);
    const confirm = accountState(locale, "confirm-email");
    return landing(
      stored === `/${locale}/checkout`
        ? `${confirm}&${new URLSearchParams({ return: stored }).toString()}`
        : confirm,
      [
        {
          name: PENDING_LINK_COOKIE,
          value: settled.cookie,
          path: "/",
          maxAge: PENDING_LINK_MAX_AGE_SECONDS,
          sameSite: "Lax",
        },
        // The return path stays: the emailed link, confirmed here, lands there (S.5).
        ...cleared,
      ],
    );
  }
  return fail(settled.kind === "refused" ? settled.code : codeOf(result));
}
