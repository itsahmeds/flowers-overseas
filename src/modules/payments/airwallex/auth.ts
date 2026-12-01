/**
 * Airwallex token authentication with an in-memory cache (spec 014 §5.2 "Auth"; TASK-500).
 *
 * `POST /api/v1/authentication/login` with `x-client-id` and `x-api-key` returns a bearer token
 * and its `expires_at`. The token is reused until 60 seconds before that instant (one replica,
 * ADR-0018, so one cache). Concurrent callers share one login in flight: two requests that find
 * the cache stale make one login, not two. A 401 on a call clears the cache (only if it still
 * holds the token that was refused, so a fresh token another caller fetched is kept) and the
 * caller retries once (`adapter.ts`).
 *
 * Neither the token nor the key is ever logged, thrown or returned in a failure: a failed login
 * is `unavailable` with Airwallex's error code at most.
 */
import { providerFailure, type ProviderFailure } from "../provider.ts";
import { AirwallexErrorSchema, AirwallexLoginSchema } from "./schemas.ts";
import { AIRWALLEX_API_VERSION } from "./version.ts";

/** How long before `expires_at` a token stops being reused. */
export const AIRWALLEX_TOKEN_REFRESH_MARGIN_MS = 60_000;

export const AIRWALLEX_LOGIN_PATH = "/api/v1/authentication/login";

export interface AirwallexCredentials {
  readonly clientId: string;
  readonly apiKey: string;
}

export interface AirwallexTokenSource {
  /** A token valid for at least the refresh margin, or why none could be had. */
  token(): Promise<string | ProviderFailure>;
  /** Forget `token` if the cache still holds it (Airwallex refused it with a 401). */
  invalidate(token: string): void;
}

/** A login response that does not match the pinned version. A bug: it throws. */
export class AirwallexLoginInvalid extends Error {
  constructor() {
    super(
      `Airwallex login response does not match API version ${AIRWALLEX_API_VERSION}`,
    );
    this.name = "AirwallexLoginInvalid";
  }
}

export function createAirwallexTokenSource(options: {
  readonly baseUrl: string;
  readonly credentials: AirwallexCredentials;
  readonly fetch: typeof fetch;
  readonly now: () => Date;
}): AirwallexTokenSource {
  let cached: { readonly token: string; readonly reuseUntil: number } | null =
    null;
  let inFlight: Promise<string | ProviderFailure> | null = null;

  async function login(): Promise<string | ProviderFailure> {
    let response: Response;
    try {
      response = await options.fetch(
        `${options.baseUrl}${AIRWALLEX_LOGIN_PATH}`,
        {
          method: "POST",
          headers: {
            "x-client-id": options.credentials.clientId,
            "x-api-key": options.credentials.apiKey,
            "x-api-version": AIRWALLEX_API_VERSION,
            "content-type": "application/json",
          },
          body: "{}",
        },
      );
    } catch {
      return providerFailure("unavailable");
    }
    let text: string;
    try {
      text = await response.text();
    } catch {
      return providerFailure("unavailable");
    }
    if (!response.ok) {
      let code: string | undefined;
      try {
        const error = AirwallexErrorSchema.safeParse(JSON.parse(text));
        code = error.success ? error.data.code : undefined;
      } catch {
        code = undefined;
      }
      return providerFailure("unavailable", code ?? "authentication_failed");
    }
    let parsed: ReturnType<typeof AirwallexLoginSchema.safeParse>;
    try {
      parsed = AirwallexLoginSchema.safeParse(JSON.parse(text));
    } catch {
      throw new AirwallexLoginInvalid();
    }
    if (!parsed.success) throw new AirwallexLoginInvalid();
    cached = {
      token: parsed.data.token,
      reuseUntil:
        parsed.data.expires_at.getTime() - AIRWALLEX_TOKEN_REFRESH_MARGIN_MS,
    };
    return parsed.data.token;
  }

  return {
    token() {
      if (cached !== null && options.now().getTime() < cached.reuseUntil) {
        return Promise.resolve(cached.token);
      }
      inFlight ??= login().finally(() => {
        inFlight = null;
      });
      return inFlight;
    },
    invalidate(token) {
      if (cached?.token === token) cached = null;
    },
  };
}
