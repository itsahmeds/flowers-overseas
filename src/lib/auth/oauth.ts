/**
 * The sign-in core's OpenID Connect half (spec 018 §14 A-founder-2026-10-25a S.2, the core
 * extension; spec 012 §2.2; TASK-413, TASK-414). Generic: the surface's configuration, plus the
 * providers and the `signIn` decision a surface hands in (the buyer's are in
 * `src/lib/auth/providers/`). Admin and florist never reach this file.
 *
 * Auth.js does the protocol, in process, with its `raw` answer so nothing is written to a
 * response we did not build:
 *
 *  - `startOAuth`: Auth.js's sign-in action for one provider (`skipCSRFCheck`: the caller is a
 *    server action, which Next has already Origin-checked). It answers the provider's authorisation
 *    URL (`response_type=code`, PKCE `S256`, `state`, `nonce`) and the three transient cookies,
 *    which this file writes with exactly `Secure; HttpOnly; SameSite=None; Path={basePath};
 *    Max-Age=900`.
 *  - `completeOAuth`: Auth.js's callback for the request the provider sent back. Auth.js checks
 *    `state`, PKCE and `nonce`, exchanges the code, validates the ID token and calls the surface's
 *    `signIn` decision before it links or creates anything. The session cookie and the
 *    `callback-url` cookie are removed from the request first: a provider sign-in always starts a
 *    fresh session (C.10) and never links to whoever is signed in already, and the return path is
 *    the surface's to read. The answer is the session token, or the reason it failed.
 */
import { Auth, raw, skipCSRFCheck, type AuthConfig } from "@auth/core";
import type { Adapter } from "@auth/core/adapters";
import { AccessDenied, AuthError, InvalidCheck } from "@auth/core/errors";
import type { Provider } from "@auth/core/providers";
import type { Account, Profile, User } from "@auth/core/types";

import type { OAuthProviderId } from "./schema";
import {
  type AuthSurface,
  OAUTH_TRANSIENT_MAX_AGE_SECONDS,
  type SetCookie,
  oauthCookieNames,
} from "./surface";
import { TextBodySchema } from "@/lib/boundary";

/** Why a provider sign-in did not produce a session (spec 018 S.10's codes, minus our own). */
export type OAuthFailure =
  "access_denied" | "state_mismatch" | "refused" | "provider_unavailable";

export interface OAuthCall {
  readonly surface: AuthSurface;
  readonly secret: string;
  readonly siteOrigin: string;
  readonly provider: Provider;
  /** The provider's id, as its routes name it (`{basePath}/callback/{id}`). */
  readonly providerId: OAuthProviderId;
  /** The adapter the call writes through (the caller's transaction). */
  readonly adapter: Adapter;
  /** The surface's decision, before anything is linked or created. False refuses. */
  readonly signIn?: (params: {
    user: User;
    account?: Account | null | undefined;
    profile?: Profile | undefined;
  }) => Promise<boolean>;
}

/** The Auth.js configuration of one call: the surface's, with this call's provider and adapter. */
function callConfig(call: OAuthCall): AuthConfig {
  const base = call.surface.authConfig();
  return {
    ...base,
    secret: call.secret,
    adapter: call.adapter,
    providers: [call.provider],
    callbacks: {
      ...base.callbacks,
      signIn: async (params) =>
        call.signIn === undefined ? true : call.signIn(params),
    },
  } as AuthConfig;
}

/** Auth.js's internal answer (`raw`): a redirect and the cookies it would set. */
interface RawAnswer {
  readonly redirect?: string;
  readonly cookies?: readonly {
    name: string;
    value: string;
  }[];
}

/** The transient cookie `name` holding `value` (empty clears it), with exactly S.2's attributes. */
export function transientCookie(
  basePath: string,
  name: string,
  value: string,
): SetCookie {
  return {
    name,
    value,
    path: basePath,
    maxAge: value === "" ? 0 : OAUTH_TRANSIENT_MAX_AGE_SECONDS,
    sameSite: "None",
  };
}

/** The three transient cookies of a surface, cleared. */
export function clearedTransientCookies(surface: AuthSurface): SetCookie[] {
  const { basePath, cookiePrefix } = surface.config;
  return Object.values(oauthCookieNames(cookiePrefix)).map((name) =>
    transientCookie(basePath, name, ""),
  );
}

/**
 * Auth.js's sign-in action for one provider: the authorisation URL and the transient cookies.
 * Throws when Auth.js answers no redirect (a configuration it refuses).
 */
export async function startOAuth(
  call: OAuthCall,
): Promise<{ location: string; cookies: SetCookie[] }> {
  const { basePath, cookiePrefix } = call.surface.config;
  const request = new Request(
    new URL(`${basePath}/signin/${call.providerId}`, call.siteOrigin),
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        callbackUrl: call.surface.config.pages.home,
      }),
    },
  );
  const answer = (await Auth(request, {
    ...callConfig(call),
    raw,
    skipCSRFCheck,
  })) as RawAnswer;
  if (answer.redirect === undefined) {
    throw new Error("oauth: no authorisation redirect");
  }
  const transient = new Set(Object.values(oauthCookieNames(cookiePrefix)));
  return {
    location: answer.redirect,
    cookies: (answer.cookies ?? [])
      .filter((cookie) => transient.has(cookie.name))
      .map((cookie) => transientCookie(basePath, cookie.name, cookie.value)),
  };
}

/** The request's `Cookie` header without the cookies a provider callback must not see. */
function callbackCookies(
  surface: AuthSurface,
  header: string | null,
): string | null {
  if (header === null) return null;
  const dropped = new Set([
    surface.cookies.sessionToken,
    surface.cookies.callbackUrl,
  ]);
  const kept = header
    .split(";")
    .filter((part) => !dropped.has(part.split("=", 1)[0]?.trim() ?? ""))
    .join(";");
  return kept.trim() === "" ? null : kept;
}

/** What `completeOAuth` answers. */
export type OAuthResult =
  | { readonly ok: true; readonly sessionToken: string }
  | { readonly ok: false; readonly failure: OAuthFailure };

/** The failure of a thrown Auth.js error. */
export function oauthFailureOf(error: unknown): OAuthFailure {
  if (error instanceof AccessDenied) return "refused";
  if (error instanceof InvalidCheck) return "state_mismatch";
  // oauth4webapi's own checks (a `nonce` or `state` that does not match the stored one) reach us
  // wrapped in Auth.js's `CallbackRouteError`; their message names the check.
  const inner: unknown =
    error instanceof AuthError &&
    typeof error.cause === "object" &&
    error.cause !== null &&
    "err" in error.cause
      ? error.cause.err
      : error;
  const message = inner instanceof Error ? inner.message : "";
  return /\b(?:nonce|state|code_verifier)\b/iu.test(message)
    ? "state_mismatch"
    : "provider_unavailable";
}

/**
 * Auth.js's callback for `request` (`GET` with a query, or Apple's form `POST`), answered as the
 * new session's token or the failure. The query and body never leave this function.
 */
export async function completeOAuth(
  call: OAuthCall,
  request: Request,
): Promise<OAuthResult> {
  const { basePath } = call.surface.config;
  const url = new URL(
    `${basePath}/callback/${call.providerId}`,
    call.siteOrigin,
  );
  url.search = new URL(request.url).search;
  const headers = new Headers();
  const cookie = callbackCookies(call.surface, request.headers.get("cookie"));
  if (cookie !== null) headers.set("cookie", cookie);
  const contentType = request.headers.get("content-type");
  if (contentType !== null) headers.set("content-type", contentType);
  const body =
    request.method === "POST"
      ? TextBodySchema.parse(await request.text())
      : undefined;
  // The provider's own refusal (`error=…`, a cancelled consent or a provider fault) creates
  // nothing, so it is answered before Auth.js runs: Auth.js's error drops the provider's code.
  const refusal = new URLSearchParams(body ?? url.search).get("error");
  if (refusal !== null) {
    return {
      ok: false,
      failure:
        refusal === "access_denied" || refusal === "user_cancelled_authorize"
          ? "access_denied"
          : "provider_unavailable",
    };
  }
  const internal = new Request(url, {
    method: request.method,
    headers,
    ...(body === undefined ? {} : { body }),
  });
  let answer: RawAnswer;
  try {
    answer = (await Auth(internal, { ...callConfig(call), raw })) as RawAnswer;
  } catch (error) {
    return { ok: false, failure: oauthFailureOf(error) };
  }
  const session = (answer.cookies ?? []).find(
    (entry) =>
      entry.name === call.surface.cookies.sessionToken && entry.value !== "",
  );
  return session === undefined
    ? { ok: false, failure: "provider_unavailable" }
    : { ok: true, sessionToken: session.value };
}
