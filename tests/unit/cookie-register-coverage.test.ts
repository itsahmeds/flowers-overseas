/**
 * TASK-537 (spec 004 §2 "Consent", AC-22; TASK-535 E3): every cookie the code sets is in the
 * register, with the lifetime and path the code gives it.
 *
 * Two sources of names, because the code names its cookies in two ways:
 *
 *  1. **Literals.** Every `fo_*` and `__Secure-fo-*` token in a source file under `src/` (the
 *     register file itself aside, which would vouch for itself). A token preceded by `/`, `.` or a
 *     word character is part of something else (`…/fo_direct`, a database name), not a cookie.
 *  2. **Derived names.** The sign-in surfaces build their cookie names from a prefix
 *     (`cookieNames`, `oauthCookieNames`), so the three surface configs are read and every name
 *     they produce is checked, with the session cookie's lifetime and path.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

import {
  cookieRegistryEntry,
  isRegisteredCookie,
} from "../../src/config/cookies";
import { ADMIN_SURFACE } from "../../src/lib/auth/admin";
import { BUYER_SURFACE } from "../../src/lib/auth/buyer";
import { FLORIST_SURFACE } from "../../src/lib/auth/florist";
import { PENDING_LINK_MAX_AGE_SECONDS } from "../../src/lib/auth/providers/pending-link";
import {
  OAUTH_TRANSIENT_MAX_AGE_SECONDS,
  RETURN_PATH_MAX_AGE_SECONDS,
  cookieNames,
  oauthCookieNames,
} from "../../src/lib/auth/surface";
import { FLORIST_COOKIE_MAX_AGE_SECONDS } from "../../src/lib/florist-headers";
import {
  BASKET_COOKIE_NAME,
  CHECKOUT_COOKIE_MAX_AGE_SECONDS,
  CHECKOUT_COOKIE_NAME,
} from "../../src/modules/checkout/cookie";
import {
  CHECKOUT_ECHO_COOKIE_NAME,
  CHECKOUT_ECHO_MAX_AGE_SECONDS,
} from "../../src/modules/checkout/echo";

const ROOT = process.cwd();
const SRC = join(ROOT, "src");
const REGISTER_FILE = "src/config/cookies.ts";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return walk(path);
    return /\.(ts|tsx)$/u.test(name) && !/\.test\.tsx?$/u.test(name)
      ? [path]
      : [];
  });
}

const COOKIE_TOKEN =
  /(?<![\w/.-])(?:fo_[a-z][a-z0-9_]*|__Secure-fo-[a-z]+\.[a-z][a-z._-]*[a-z])/gu;

/** Every cookie-name literal in `src/`, with the first file that names it. */
function cookieNamesInSource(): Map<string, string> {
  const found = new Map<string, string>();
  for (const file of walk(SRC)) {
    const path = relative(ROOT, file);
    if (path === REGISTER_FILE) continue;
    for (const match of readFileSync(file, "utf8").matchAll(COOKIE_TOKEN)) {
      if (!found.has(match[0])) found.set(match[0], path);
    }
  }
  return found;
}

function maxAgeOf(name: string): number | "session" | undefined {
  const lifetime = cookieRegistryEntry(name)?.lifetime;
  if (lifetime === undefined) return undefined;
  return lifetime.kind === "session" ? "session" : lifetime.seconds;
}

describe("every cookie the code names is in the register (TASK-537)", () => {
  it("finds the cookie names in src/ (the scan is not empty)", () => {
    const names = [...cookieNamesInSource().keys()];
    for (const name of [
      CHECKOUT_COOKIE_NAME,
      BASKET_COOKIE_NAME,
      CHECKOUT_ECHO_COOKIE_NAME,
      "fo_currency",
      "__Secure-fo-florist.session-token",
    ]) {
      expect(names, name).toContain(name);
    }
  });

  it("registers every `fo_*` and `__Secure-fo-*` literal in src/ as set today", () => {
    const missing = [...cookieNamesInSource()]
      .filter(([name]) => cookieRegistryEntry(name)?.status !== "set")
      .map(([name, file]) => `${name} (${file})`);
    expect(missing).toEqual([]);
  });

  it.each([
    ["buyer", BUYER_SURFACE],
    ["admin", ADMIN_SURFACE],
    ["florist", FLORIST_SURFACE],
  ] as const)(
    "registers the %s sign-in cookies with the code's path",
    (_, surface) => {
      const names = [
        ...Object.values(cookieNames(surface.cookiePrefix)),
        ...(surface.oauthProviders === undefined
          ? []
          : Object.values(oauthCookieNames(surface.cookiePrefix))),
      ];
      for (const name of names) {
        expect(isRegisteredCookie(name), name).toBe(true);
        expect(cookieRegistryEntry(name)?.status, name).toBe("set");
      }
      const session = cookieNames(surface.cookiePrefix).sessionToken;
      expect(cookieRegistryEntry(session)?.scope).toContain(
        `Path=${surface.cookiePath};`,
      );
      expect(maxAgeOf(session), session).toBe(surface.sessionMaxAgeSeconds);
    },
  );

  it("gives each cookie the lifetime the code that writes it sets", () => {
    const names = cookieNames(BUYER_SURFACE.cookiePrefix);
    const oauth = oauthCookieNames(BUYER_SURFACE.cookiePrefix);
    expect({
      checkout: maxAgeOf(CHECKOUT_COOKIE_NAME),
      basket: maxAgeOf(BASKET_COOKIE_NAME),
      echo: maxAgeOf(CHECKOUT_ECHO_COOKIE_NAME),
      buyerCsrf: maxAgeOf(names.csrfToken),
      buyerReturn: maxAgeOf(names.callbackUrl),
      buyerState: maxAgeOf(oauth.state),
      pendingLink: maxAgeOf("__Secure-fo-buyer.pending-link"),
      adminReturn: maxAgeOf(
        cookieNames(ADMIN_SURFACE.cookiePrefix).callbackUrl,
      ),
      floristSession: maxAgeOf(
        cookieNames(FLORIST_SURFACE.cookiePrefix).sessionToken,
      ),
    }).toEqual({
      checkout: CHECKOUT_COOKIE_MAX_AGE_SECONDS,
      basket: CHECKOUT_COOKIE_MAX_AGE_SECONDS,
      echo: CHECKOUT_ECHO_MAX_AGE_SECONDS,
      // Auth.js's CSRF cookie has no `Max-Age`; on admin and the florist pages Auth.js writes the
      // return-path cookie too, also without one. The buyer's is the core's, one hour.
      buyerCsrf: "session",
      buyerReturn: RETURN_PATH_MAX_AGE_SECONDS,
      buyerState: OAUTH_TRANSIENT_MAX_AGE_SECONDS,
      pendingLink: PENDING_LINK_MAX_AGE_SECONDS,
      adminReturn: "session",
      floristSession: FLORIST_COOKIE_MAX_AGE_SECONDS,
    });
  });
});
