/**
 * Search abuse protection (spec 045 §2.8, §11, AC-26; TASK-403): the per-client rate limit and the
 * process's concurrency cap, in front of the results page and the suggestions route.
 *
 * **The client key.** An HMAC-SHA-256 of the connecting address (`CF-Connecting-IP`, the address
 * Cloudflare saw) under a key drawn at random when the process starts. The key is never written,
 * logged or exported, so the same address keys differently after a restart, and a key cannot be
 * turned back into an address without the process's memory. The map holds a key for its window
 * only (60 s): a window that has ended is swept on the next admission. Nothing here writes a log
 * line, a table or a file (GDPR Recital 49, `docs/compliance/ropa.md` "Search abuse protection").
 *
 * **This file is the only reader of `CF-Connecting-IP` in `src/`** (AC-14's scan). The address
 * decides one thing, whether this request is over the limit, and never what a page shows or in
 * what order (ADR-0006). `X-Forwarded-For` is never read: a client sets it. `visitorKey()` is the
 * one key every per-visitor limiter counts under (search here, the waitlist form). A request with
 * no `CF-Connecting-IP`, or one that is not an IP address, did not come through Cloudflare: on a
 * deployed host (`production`, `staging`) every such request shares one bucket at a quarter of one
 * client's limit (`UNIDENTIFIED`), so a direct hit on the origin cannot skip the limit (TASK-587,
 * sweep findings SITE-6 and SEC-3). Off a deployed host (a laptop, a test, a CI preview) there is
 * no client limit and only the concurrency cap applies.
 *
 * **Fixed windows.** 60 results requests and 120 suggestion requests per key per minute
 * (`SEARCH_CONFIG.rateLimit`); the next one answers 429 with `Retry-After` set to the seconds left
 * in the window. A refused request counts too, so hammering does not shorten the wait.
 *
 * **The concurrency cap.** At most 32 searches run at once in the process. The results page calls
 * `enter()` before its search and `leave()` after it (TASK-409's suggestions route will too); while
 * 32 are in, `admit()` answers 503 with `Retry-After: 5` to either kind. The proxy and the page are separate bundles in one Node process, so the one
 * limiter lives on `globalThis` under a registry symbol (`searchGate()`).
 *
 * No regular expression is built from input. Plain Node: `node:crypto`, the configuration, nothing
 * from Next or React, because the proxy imports this file directly (not through the barrel, which
 * carries the page's components).
 */
import { createHmac, randomBytes } from "node:crypto";
import { isIP } from "node:net";

import { SEARCH_CONFIG, type SearchConfig } from "@/config/search";
import type { DeploymentEnvironment } from "@/lib/env.schema";

/** The header the client address is read from (Cloudflare's, ADR-0018). */
export const CLIENT_ADDRESS_HEADER = "cf-connecting-ip";

/** The concurrency cap's `Retry-After`, in seconds (§2.8). */
export const CONCURRENCY_RETRY_AFTER_SECONDS = 5;

/** The window of the per-client limit. */
export const RATE_WINDOW_MS = 60_000;

/**
 * Every request with no usable client address, counted together. `Symbol.for`, because the proxy
 * and the page are separate bundles that must agree on it.
 */
export const UNIDENTIFIED: unique symbol = Symbol.for("fo.search.unidentified");

/**
 * Who a per-visitor limit counts a request against: one client (its address, keyed by HMAC), every
 * unidentified request together (`UNIDENTIFIED`), or nobody (`null`: no client limit).
 */
export type Visitor = string | typeof UNIDENTIFIED | null;

/** The unidentified bucket's limit is one client's divided by this. */
export const UNIDENTIFIED_SHARE = 4;

/** The hosts Cloudflare fronts, where a request with no usable address still meets a limit. */
const LIMITED_ENVIRONMENTS: ReadonlySet<DeploymentEnvironment> = new Set([
  "production",
  "staging",
]);

/** Which limit a request is counted against. */
export type SearchRouteKind = "results" | "suggest";

/** Why a request was refused: §11's `search.rate_limited` `kind`. */
export type RefusalReason = "client" | "concurrency";

export type Admission =
  | { readonly admitted: true }
  | {
      readonly admitted: false;
      readonly status: 429 | 503;
      readonly retryAfterSeconds: number;
      readonly reason: RefusalReason;
    };

export interface RateLimiter {
  /** Count one request of `kind` from `visitor` and decide. */
  admit(visitor: Visitor, kind: SearchRouteKind): Admission;
  /** One search starts. `false` when the cap is already reached (the search must not run). */
  enter(): boolean;
  /** One search ends (in a `finally`). */
  leave(): void;
  /** Searches running now. */
  inFlight(): number;
  /** Keys held now (windows not yet swept). */
  size(): number;
  /** The HMAC key of an address under this process's secret. Exposed for AC-26's restart check. */
  clientKey(address: string): string;
}

type RateConfig = SearchConfig["rateLimit"];

interface Window {
  start: number;
  count: number;
}

/** One hit counted in its key's fixed window: the count so far and when the window started. */
interface Hit {
  readonly count: number;
  readonly start: number;
  readonly now: number;
}

/**
 * Fixed one-minute windows per key (§2.8). `sweep()` drops the windows that have ended, at most
 * once a minute, so a key is held for its window only; every admission calls it first.
 */
function fixedWindows(clock: () => number) {
  const windows = new Map<string, Window>();
  let lastSweep = clock();
  return {
    sweep(): void {
      const now = clock();
      if (now - lastSweep < RATE_WINDOW_MS) return;
      lastSweep = now;
      for (const [held, window] of windows) {
        if (now - window.start >= RATE_WINDOW_MS) windows.delete(held);
      }
    },
    hit(key: string): Hit {
      const now = clock();
      const current = windows.get(key);
      const window =
        current === undefined || now - current.start >= RATE_WINDOW_MS
          ? { start: now, count: 0 }
          : current;
      window.count += 1;
      windows.set(key, window);
      return { count: window.count, start: window.start, now };
    },
    size: () => windows.size,
  };
}

/** The HMAC key of an address under `secret`: never the address itself. */
function keyOf(secret: Buffer, address: string): string {
  return createHmac("sha256", secret).update(address).digest("base64url");
}

/**
 * The bucket a visitor is counted in and its limit, or `null` for no client limit. The shared
 * key cannot meet an HMAC key, which is 43 base64url characters.
 */
function bucketOf(
  secret: Buffer,
  visitor: Visitor,
  perClient: number,
): { readonly key: string; readonly limit: number } | null {
  if (visitor === null) return null;
  if (visitor === UNIDENTIFIED) {
    return {
      key: "unidentified",
      limit: Math.max(1, Math.floor(perClient / UNIDENTIFIED_SHARE)),
    };
  }
  return { key: keyOf(secret, visitor), limit: perClient };
}

/**
 * A limiter with its own random secret. `clock` is injected so the window can be tested without
 * waiting; `secret` only so a test can pin it, never from configuration.
 */
export function rateLimiter(
  config: RateConfig = SEARCH_CONFIG.rateLimit,
  clock: () => number = Date.now,
  secret: Buffer = randomBytes(32),
): RateLimiter {
  const windows = fixedWindows(clock);
  let running = 0;

  function clientKey(address: string): string {
    return keyOf(secret, address);
  }

  function limitFor(kind: SearchRouteKind): number {
    return kind === "results"
      ? config.resultsPerMinute
      : config.suggestPerMinute;
  }

  return {
    admit(visitor, kind) {
      windows.sweep();
      if (running >= config.maxConcurrent) {
        return {
          admitted: false,
          status: 503,
          retryAfterSeconds: CONCURRENCY_RETRY_AFTER_SECONDS,
          reason: "concurrency",
        };
      }
      const bucket = bucketOf(secret, visitor, limitFor(kind));
      if (bucket === null) return { admitted: true };
      // One bucket per kind: the suggestions island's keystrokes never use up the results budget.
      const hit = windows.hit(`${kind}:${bucket.key}`);
      if (hit.count <= bucket.limit) return { admitted: true };
      return {
        admitted: false,
        status: 429,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((hit.start + RATE_WINDOW_MS - hit.now) / 1000),
        ),
        reason: "client",
      };
    },
    enter() {
      if (running >= config.maxConcurrent) return false;
      running += 1;
      return true;
    },
    leave() {
      running = Math.max(0, running - 1);
    },
    inFlight: () => running,
    size: windows.size,
    clientKey,
  };
}

/**
 * The same per-address limit for another public form (spec 004 §14 A-founder-2026-10-24a item 3:
 * the waitlist takes "the same rate limit as spec 045 §2.8 per IP"; TASK-395): `perMinute` hits per
 * keyed address per fixed minute, the next refused; `UNIDENTIFIED` shares one bucket at a quarter
 * of that, and `null` is not limited, as in search. Holds nothing but HMAC keys and counts, in
 * memory.
 */
export function addressLimiter(
  perMinute: number,
  clock: () => number = Date.now,
  secret: Buffer = randomBytes(32),
): { admit(visitor: Visitor): boolean } {
  const windows = fixedWindows(clock);
  return {
    admit(visitor) {
      windows.sweep();
      const bucket = bucketOf(secret, visitor, perMinute);
      return bucket === null || windows.hit(bucket.key).count <= bucket.limit;
    },
  };
}

/**
 * The connecting address, or `null` when the header is absent or not an IP address. The one read
 * of `CF-Connecting-IP` in `src/` (AC-14). Trimmed, bounded before parsing (an IPv6 address is at
 * most 45 characters) and lower-cased, so one IPv6 address is one key however it is written.
 */
function clientAddress(headers: Headers): string | null {
  const value = headers.get(CLIENT_ADDRESS_HEADER)?.trim() ?? "";
  return value.length > 64 || isIP(value) === 0 ? null : value.toLowerCase();
}

/**
 * The key every per-visitor limiter counts a request under (TASK-587): the Cloudflare address,
 * else `UNIDENTIFIED` on a deployed host, else `null`. `environment` is `appEnvironment()`'s, read
 * by the caller (the one environment reader, spec 040 §5.2).
 */
export function visitorKey(
  headers: Headers,
  environment: DeploymentEnvironment,
): Visitor {
  const address = clientAddress(headers);
  if (address !== null) return address;
  return LIMITED_ENVIRONMENTS.has(environment) ? UNIDENTIFIED : null;
}

const REGISTRY = Symbol.for("fo.search.gate");

type GateHolder = { [REGISTRY]?: RateLimiter };

/** The process's one limiter, shared by the proxy and the page through `globalThis`. */
export function searchGate(): RateLimiter {
  const holder = globalThis as GateHolder;
  holder[REGISTRY] ??= rateLimiter();
  return holder[REGISTRY];
}

/** Replace the process's limiter (tests only: an injected clock, a clean window). */
export function installSearchGate(limiter: RateLimiter): void {
  (globalThis as GateHolder)[REGISTRY] = limiter;
}
