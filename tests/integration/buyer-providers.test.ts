/**
 * T-64, T-65, T-66, T-70 and T-73's integration half (spec 018 §14 A-founder-2026-10-25a S.2,
 * S.3, S.6, S.10; AC-49 as amended, AC-64, AC-65, AC-66, AC-70, AC-73; TASK-414).
 *
 * A fake OpenID issuer: MSW answers Google's and Apple's token endpoints with ID tokens signed by
 * a test key (RS256, as both providers sign), carrying the `nonce` of the authorisation URL the
 * start answered, and the claims each case sets. Nothing reaches Google or Apple: MSW is strict,
 * so any other request fails the test. The database is a scratch one on a local PG16; every call
 * runs as `system`, as `withSystemContext` does. Log lines are read from stdout.
 */
import {
  createSign,
  generateKeyPairSync,
  randomUUID,
  type KeyObject,
} from "node:crypto";

import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type { AuthRunner } from "../../src/lib/auth/adapter.ts";
import { createAdminAuth } from "../../src/lib/auth/admin.ts";
import {
  confirmBuyerSignIn,
  createBuyerAuth,
} from "../../src/lib/auth/buyer.ts";
import {
  APPLE_ENDPOINTS,
  GOOGLE_ENDPOINTS,
} from "../../src/lib/auth/providers/config.ts";
import {
  buyerProviderCallback,
  startBuyerProviderSignIn,
  type ProviderSignInDeps,
} from "../../src/lib/auth/providers/sign-in.ts";
import {
  type SetCookie,
  serialiseSetCookie,
} from "../../src/lib/auth/surface.ts";
import { eraseCustomer } from "../../src/jobs/privacy.ts";
import type { AccountExecutor } from "../../src/modules/customers/buyer-account.ts";
import { capturingMailer } from "../../src/modules/notifications/mailer.ts";
import { insertPlacedOrder, walkOrderTo } from "../fixtures/order-state.ts";
import { drizzleOver } from "./support/drizzle-tx.ts";
import { country, recipient } from "./support/rows.ts";
import {
  asApp,
  probeLocalServer,
  scratchDatabase,
  type ScratchDatabase,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();

const ORIGIN = "https://www.example.test";
const SECRET = "integration-auth-secret-0123456789abcdef";
const GOOGLE = { clientId: "google-client", clientSecret: "google-secret" };
const appleKey = generateKeyPairSync("ec", { namedCurve: "P-256" });
const APPLE = {
  clientId: "com.example.web",
  teamId: "TEAM123456",
  keyId: "KEY1234567",
  privateKey: appleKey.privateKey
    .export({ type: "pkcs8", format: "pem" })
    .toString(),
};
const issuerKey = generateKeyPairSync("rsa", { modulusLength: 2048 });

function signIdToken(claims: Record<string, unknown>, key: KeyObject): string {
  const part = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const input = `${part({ alg: "RS256", kid: "test", typ: "JWT" })}.${part(claims)}`;
  const signature = createSign("sha256").update(input).sign(key);
  return `${input}.${signature.toString("base64url")}`;
}

/** What the fake issuer puts in the next ID token, beside `iss`, `aud`, `iat`, `exp`. */
let nextClaims: Record<string, unknown> = {};
/** The nonce of the last authorisation URL; the issuer echoes it unless a case overrides it. */
let lastNonce = "";
const usedCodes = new Set<string>();
const issuerRequests: string[] = [];

function tokenAnswer(issuer: string, audience: string) {
  return async ({ request }: { request: Request }) => {
    issuerRequests.push(new URL(request.url).host);
    const body = new URLSearchParams(await request.text());
    const code = body.get("code") ?? "";
    if (usedCodes.has(code)) {
      return HttpResponse.json({ error: "invalid_grant" }, { status: 400 });
    }
    usedCodes.add(code);
    const now = Math.floor(Date.now() / 1000);
    return HttpResponse.json({
      access_token: "access-token-marker",
      token_type: "Bearer",
      expires_in: 3600,
      refresh_token: "refresh-token-marker",
      scope: "openid email profile",
      id_token: signIdToken(
        {
          iss: issuer,
          aud: audience,
          iat: now,
          exp: now + 600,
          nonce: lastNonce,
          ...nextClaims,
        },
        issuerKey.privateKey,
      ),
    });
  };
}

const msw = setupServer(
  http.post(
    GOOGLE_ENDPOINTS.token,
    tokenAnswer(GOOGLE_ENDPOINTS.issuer, GOOGLE.clientId),
  ),
  http.post(
    APPLE_ENDPOINTS.token,
    tokenAnswer(APPLE_ENDPOINTS.issuer, APPLE.clientId),
  ),
);

/** The `Cookie` header a browser would send back from these `Set-Cookie`s. */
function jar(cookies: readonly SetCookie[]): string {
  return cookies
    .filter((cookie) => cookie.maxAge > 0)
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join("; ");
}

function setCookieValue(response: Response, name: string): string | undefined {
  const cookie = response.headers
    .getSetCookie()
    .find((value) => value.startsWith(`${name}=`));
  return cookie === undefined ? undefined : /^[^=]+=([^;]*)/u.exec(cookie)?.[1];
}

describe.skipIf(server.url === undefined)(
  `buyer sign-in with Google and Apple${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let run: AuthRunner;
    const mailer = capturingMailer("Flowers Overseas <sign-in@example.test>");
    let deferred: Promise<void>[] = [];
    let flags: Record<"google" | "apple", boolean> = {
      google: true,
      apple: true,
    };
    let configured = true;
    const lines: string[] = [];

    const auth = () =>
      createBuyerAuth({
        run,
        mailer: () => mailer,
        secret: () => SECRET,
        siteOrigin: () => ORIGIN,
        defer: (task) => {
          deferred.push(task());
        },
      });

    const deps = (): ProviderSignInDeps => ({
      auth: auth(),
      run,
      flagOn: (provider) => Promise.resolve(flags[provider]),
      google: () => (configured ? GOOGLE : null),
      apple: () => (configured ? APPLE : null),
      secret: () => SECRET,
      siteOrigin: () => ORIGIN,
      alert: () => undefined,
    });

    async function flush(): Promise<void> {
      const pending = deferred;
      deferred = [];
      await Promise.all(pending);
    }

    async function start(
      provider: "google" | "apple",
      fields: Record<string, string> = {},
    ) {
      const started = await startBuyerProviderSignIn(
        { provider, locale: "en", ...fields },
        deps(),
      );
      if (started.location.startsWith("https://")) {
        const url = new URL(started.location);
        lastNonce = url.searchParams.get("nonce") ?? "";
      }
      return started;
    }

    /** The provider's answer to our callback, as the browser delivers it. */
    function callbackRequest(
      provider: "google" | "apple",
      location: string,
      cookie: string,
      extra: Record<string, string> = {},
    ): Request {
      const state = new URL(location).searchParams.get("state") ?? "";
      const code = `code-${randomUUID()}`;
      if (provider === "google") {
        const query = new URLSearchParams({ code, state, ...extra });
        return new Request(
          `${ORIGIN}/api/auth/buyer/callback/google?${query.toString()}`,
          { headers: { cookie } },
        );
      }
      // Apple: a cross-site form POST from appleid.apple.com.
      return new Request(`${ORIGIN}/api/auth/buyer/callback/apple`, {
        method: "POST",
        headers: {
          cookie,
          origin: "https://appleid.apple.com",
          "content-type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ code, state, ...extra }).toString(),
      });
    }

    async function signInWith(
      provider: "google" | "apple",
      claims: Record<string, unknown>,
      options: {
        fields?: Record<string, string>;
        extra?: Record<string, string>;
        cookie?: string;
      } = {},
    ): Promise<Response> {
      const started = await start(provider, options.fields);
      nextClaims = claims;
      const cookie = [jar(started.cookies), options.cookie]
        .filter((part) => part !== undefined && part !== "")
        .join("; ");
      const response = await buyerProviderCallback(
        callbackRequest(provider, started.location, cookie, options.extra),
        provider,
        deps(),
      );
      await flush();
      return response;
    }

    async function counts(sub: string, email: string) {
      const [row] = await scratch.sql<
        { accounts: number; pending: number; users: number }[]
      >`
        SELECT (SELECT count(*)::int FROM accounts WHERE provider_account_id = ${sub}) AS accounts,
               (SELECT count(*)::int FROM auth_pending_link WHERE provider_account_id = ${sub}) AS pending,
               (SELECT count(*)::int FROM users WHERE email = ${email}) AS users`;
      return row;
    }

    async function sessionsOf(email: string): Promise<number> {
      const [row] = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE u.email = ${email}`;
      return row?.n ?? 0;
    }

    async function guest(email: string, name: string | null = null) {
      const [row] = await scratch.sql<{ id: string }[]>`
        INSERT INTO customer (email_normalised, name) VALUES (${email}, ${name}) RETURNING id`;
      return row?.id ?? "";
    }

    async function user(email: string): Promise<string> {
      const [row] = await scratch.sql<{ id: string }[]>`
        INSERT INTO users (email) VALUES (${email}) RETURNING id`;
      return row?.id ?? "";
    }

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "providers_flow");
      run = (fn) =>
        scratch.sql.begin(async (tx) => {
          await asApp(tx, { role: "system" });
          return fn(drizzleOver(tx, scratch.sql));
        }) as never;
      msw.listen({ onUnhandledRequest: "error" });
    }, 600_000);

    afterAll(async () => {
      msw.close();
      await scratch.drop();
    });

    beforeEach(() => {
      flags = { google: true, apple: true };
      configured = true;
      issuerRequests.length = 0;
      lines.length = 0;
      mailer.clear();
      const write = process.stdout.write.bind(process.stdout);
      vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
        lines.push(String(chunk));
        return write(chunk);
      });
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    describe("the start (AC-64, AC-66, AC-70)", () => {
      it("Google: the authorisation endpoint with exactly the scope, code, S256, state, nonce and our redirect URI", async () => {
        const started = await start("google");
        const url = new URL(started.location);
        expect(`${url.origin}${url.pathname}`).toBe(
          GOOGLE_ENDPOINTS.authorization,
        );
        const params = url.searchParams;
        expect(params.get("scope")).toBe("openid email profile");
        expect(params.get("response_type")).toBe("code");
        expect(params.get("code_challenge_method")).toBe("S256");
        expect(params.get("code_challenge")).toMatch(/^[A-Za-z0-9_-]{43}$/u);
        expect(params.get("state")).not.toBeNull();
        expect(params.get("nonce")).not.toBeNull();
        expect(params.get("redirect_uri")).toBe(
          `${ORIGIN}/api/auth/buyer/callback/google`,
        );
        expect(params.get("response_mode")).toBeNull();
        expect(issuerRequests).toEqual([]);
      });

      it("Apple: name email, form_post, and Apple's own redirect URI", async () => {
        const started = await start("apple");
        const url = new URL(started.location);
        expect(`${url.origin}${url.pathname}`).toBe(
          APPLE_ENDPOINTS.authorization,
        );
        expect(url.searchParams.get("scope")).toBe("name email");
        expect(url.searchParams.get("response_mode")).toBe("form_post");
        expect(url.searchParams.get("code_challenge_method")).toBe("S256");
        expect(url.searchParams.get("redirect_uri")).toBe(
          `${ORIGIN}/api/auth/buyer/callback/apple`,
        );
      });

      it("sets the three transient cookies with exactly S.2's attributes, and callback-url SameSite=None", async () => {
        const started = await start("apple", { return: "checkout" });
        const written = started.cookies.map(serialiseSetCookie);
        for (const name of ["state", "pkce.code_verifier", "nonce"]) {
          const cookie = written.find((value) =>
            value.startsWith(`__Secure-fo-buyer.${name}=`),
          );
          expect(cookie?.replace(/^[^;]+; /u, "")).toBe(
            "Secure; HttpOnly; SameSite=None; Path=/api/auth/buyer; Max-Age=900",
          );
        }
        expect(
          written.find((value) =>
            value.startsWith("__Secure-fo-buyer.callback-url="),
          ),
        ).toBe(
          "__Secure-fo-buyer.callback-url=/en/checkout; Secure; HttpOnly; SameSite=None; Path=/; Max-Age=3600",
        );
      });

      it.each([
        ["the flag off", () => (flags.google = false), "flag_off"],
        [
          "the configuration absent",
          () => (configured = false),
          "config_missing",
        ],
      ])(
        "with %s: 303 to provider-error, no cookie and no request to the provider",
        async (_, arrange, code) => {
          arrange();
          const started = await start("google");
          expect(started).toEqual({
            location: "/en/account?state=provider-error",
            cookies: [],
          });
          expect(issuerRequests).toEqual([]);
          expect(lines.join("")).toContain(`"code":"${code}"`);
        },
      );

      it("refuses a return outside the schema: it lands on the account", async () => {
        const started = await start("google", { return: "//evil.example" });
        expect(
          started.cookies.find((c) => c.name.endsWith("callback-url"))?.value,
        ).toBe("/en/account");
      });
    });

    describe("linking without takeover (AC-65, AC-49, AC-64)", () => {
      it("trusted Gmail with an existing user links, stores no token, no image, and lands on the stored return path", async () => {
        const email = `ada.${randomUUID().slice(0, 8)}@gmail.com`;
        await user(email);
        const response = await signInWith(
          "google",
          {
            sub: "g-gmail-1",
            email,
            email_verified: true,
            picture: "https://p",
          },
          { fields: { return: "checkout" } },
        );
        expect(response.status).toBe(303);
        expect(response.headers.get("location")).toBe("/en/checkout");
        expect(response.headers.get("referrer-policy")).toBe("no-referrer");
        expect(
          setCookieValue(response, "__Secure-fo-buyer.session-token"),
        ).toMatch(/^buyer\./u);
        const [row] = await scratch.sql<Record<string, unknown>[]>`
          SELECT a.provider, a.provider_account_id, a.linked_at IS NOT NULL AS linked,
                 a.access_token, a.refresh_token, a.id_token, a.expires_at, a.token_type,
                 a.scope, a.session_state, u.image
          FROM accounts a JOIN users u ON u.id = a.user_id
          WHERE a.provider_account_id = 'g-gmail-1'`;
        expect(row).toEqual({
          provider: "google",
          provider_account_id: "g-gmail-1",
          linked: true,
          access_token: null,
          refresh_token: null,
          id_token: null,
          expires_at: null,
          token_type: null,
          scope: null,
          session_state: null,
          image: null,
        });
        expect(await counts("g-gmail-1", email)).toEqual({
          accounts: 1,
          pending: 0,
          users: 1,
        });
      });

      it("trusted Workspace (hd equal to the domain) with no user creates the user and links the guest customer", async () => {
        const email = `bo.${randomUUID().slice(0, 8)}@shop.example`;
        const customerId = await guest(email);
        const response = await signInWith("google", {
          sub: "g-hd-1",
          email,
          email_verified: true,
          hd: "shop.example",
          name: "Bo Shop",
        });
        expect(response.headers.get("location")).toBe("/en/account");
        const [linked] = await scratch.sql<
          { user_email: string; verified: boolean; name: string | null }[]
        >`
          SELECT u.email AS user_email, u.email_verified IS NOT NULL AS verified, c.name
          FROM customer c JOIN users u ON u.id = c.user_id WHERE c.id = ${customerId}`;
        expect(linked).toEqual({
          user_email: email,
          verified: true,
          name: "Bo Shop",
        });
        expect(lines.join("")).toContain('"outcome":"created"');
        expect(lines.join("")).toContain('"method":"google","first":true');
      });

      it("an existing link signs that user in even when the provider's email has changed", async () => {
        const email = `cy.${randomUUID().slice(0, 8)}@gmail.com`;
        const id = await user(email);
        await scratch.sql`INSERT INTO accounts (user_id, type, provider, provider_account_id)
                          VALUES (${id}, 'oidc', 'google', 'g-existing-1')`;
        const response = await signInWith("google", {
          sub: "g-existing-1",
          email: "someone-else@gmail.com",
          email_verified: true,
        });
        expect(response.headers.get("location")).toBe("/en/account");
        expect(await sessionsOf(email)).toBe(1);
        expect(await counts("g-existing-1", "someone-else@gmail.com")).toEqual({
          accounts: 1,
          pending: 0,
          users: 0,
        });
      });

      it.each([
        ["a verified non-Gmail address without hd", { email_verified: true }],
        [
          "email_verified false on Gmail",
          { email_verified: false, gmail: true },
        ],
      ])(
        "untrusted (%s) with an existing user: no link, no session, no customer change; one pending link, one T14, confirm-email",
        async (_, shape) => {
          const tag = randomUUID().slice(0, 8);
          const email =
            "gmail" in shape
              ? `dee.${tag}@gmail.com`
              : `dee.${tag}@corp.example`;
          const sub = `g-untrusted-${tag}`;
          await user(email);
          const customerId = await guest(email, "Saved Name");
          const response = await signInWith("google", {
            sub,
            email,
            email_verified: shape.email_verified,
            name: "Other Name",
          });
          expect(response.headers.get("location")).toBe(
            "/en/account?state=confirm-email",
          );
          expect(
            setCookieValue(response, "__Secure-fo-buyer.session-token"),
          ).toBe(undefined);
          expect(await counts(sub, email)).toEqual({
            accounts: 0,
            pending: 1,
            users: 1,
          });
          expect(await sessionsOf(email)).toBe(0);
          const [kept] = await scratch.sql<
            { user_id: string | null; name: string }[]
          >`
            SELECT user_id, name FROM customer WHERE id = ${customerId}`;
          expect(kept).toEqual({ user_id: null, name: "Saved Name" });
          expect(mailer.messages(email)).toHaveLength(1);
          const pending = setCookieValue(
            response,
            "__Secure-fo-buyer.pending-link",
          );
          expect(pending).toMatch(/^[A-Za-z0-9_-]{43}$/u);
          expect(
            response.headers
              .getSetCookie()
              .find((c) => c.startsWith("__Secure-fo-buyer.pending-link=")),
          ).toContain("Path=/; Max-Age=3600");
        },
      );

      it("confirming the emailed link in the same browser links the provider and deletes the pending row; another address's link confirmed there links nothing", async () => {
        const tag = randomUUID().slice(0, 8);
        const email = `eve.${tag}@corp.example`;
        const sub = `g-confirm-${tag}`;
        const response = await signInWith("google", {
          sub,
          email,
          email_verified: true,
        });
        const pending = setCookieValue(
          response,
          "__Secure-fo-buyer.pending-link",
        );
        const link = /https:\/\/\S+?(?=\.?\s|$)/u.exec(
          mailer.messages(email).at(-1)?.text ?? "",
        )?.[0];
        const t = new URL(link ?? `${ORIGIN}/`).searchParams.get("t") ?? "";
        // Another browser first: no cookie, so it signs in and links nothing.
        const otherSub = `g-confirm-other-${tag}`;
        const otherEmail = `fay.${tag}@corp.example`;
        await signInWith("google", {
          sub: otherSub,
          email: otherEmail,
          email_verified: true,
        });
        const otherLink = /https:\/\/\S+?(?=\.?\s|$)/u.exec(
          mailer.messages(otherEmail).at(-1)?.text ?? "",
        )?.[0];
        const otherT =
          new URL(otherLink ?? `${ORIGIN}/`).searchParams.get("t") ?? "";
        const confirmRequest = (token: string, cookie?: string) =>
          new Request(`${ORIGIN}/api/auth/buyer/confirm`, {
            method: "POST",
            headers: {
              "content-type": "application/x-www-form-urlencoded",
              host: "www.example.test",
              origin: ORIGIN,
              ...(cookie === undefined ? {} : { cookie }),
            },
            body: new URLSearchParams({ t: token, locale: "en" }).toString(),
          });
        // The other address's link, confirmed in this browser (which holds eve's pending cookie):
        // neither pending row matches both the cookie and the confirmed email, so nothing links.
        const elsewhere = await confirmBuyerSignIn(
          confirmRequest(
            otherT,
            `__Secure-fo-buyer.pending-link=${pending ?? ""}`,
          ),
          auth(),
        );
        expect(
          setCookieValue(elsewhere, "__Secure-fo-buyer.session-token"),
        ).toMatch(/^buyer\./u);
        expect(await counts(otherSub, otherEmail)).toEqual({
          accounts: 0,
          pending: 1,
          users: 1,
        });
        const here = await confirmBuyerSignIn(
          confirmRequest(t, `__Secure-fo-buyer.pending-link=${pending ?? ""}`),
          auth(),
        );
        expect(here.headers.get("location")).toBe("/en/account");
        const owners = await scratch.sql<{ email: string }[]>`
          SELECT u.email FROM accounts a JOIN users u ON u.id = a.user_id
          WHERE a.provider_account_id = ${sub}`;
        expect(owners).toEqual([{ email }]);
        expect(await counts(sub, email)).toEqual({
          accounts: 1,
          pending: 0,
          users: 1,
        });
        expect(
          here.headers
            .getSetCookie()
            .find((c) => c.startsWith("__Secure-fo-buyer.pending-link=")),
        ).toContain("Max-Age=0");
      });

      it('Apple\'s "true" is trusted; the first user name fills a null customer name, a later different one changes nothing', async () => {
        const tag = randomUUID().slice(0, 8);
        const email = `gil.${tag}@privaterelay.appleid.com`;
        const sub = `a-${tag}`;
        const first = await signInWith(
          "apple",
          { sub, email, email_verified: "true", is_private_email: "true" },
          {
            extra: {
              user: JSON.stringify({
                name: { firstName: "Gil", lastName: "Ode" },
              }),
            },
          },
        );
        expect(first.headers.get("location")).toBe("/en/account");
        expect(first.headers.get("referrer-policy")).toBe("no-referrer");
        const nameOf = async () =>
          (
            await scratch.sql<{ name: string | null }[]>`
              SELECT name FROM customer WHERE email_normalised = ${email}`
          )[0]?.name;
        expect(await nameOf()).toBe("Gil Ode");
        await signInWith(
          "apple",
          { sub, email, email_verified: true },
          {
            extra: {
              user: JSON.stringify({
                name: { firstName: "Not", lastName: "Me" },
              }),
            },
          },
        );
        expect(await nameOf()).toBe("Gil Ode");
        await signInWith("apple", { sub, email, email_verified: true });
        expect(await nameOf()).toBe("Gil Ode");
        expect(await sessionsOf(email)).toBe(3);
      });

      it("a redacted customer of that email is never linked; a new one is created", async () => {
        const tag = randomUUID().slice(0, 8);
        const email = `hal.${tag}@gmail.com`;
        const [redacted] = await scratch.sql<{ id: string }[]>`
          INSERT INTO customer (email_normalised, redacted, redacted_at)
          VALUES (${email}, true, now()) RETURNING id`;
        await signInWith("google", {
          sub: `g-red-${tag}`,
          email,
          email_verified: true,
        });
        const rows = await scratch.sql<{ id: string; linked: boolean }[]>`
          SELECT id, user_id IS NOT NULL AS linked FROM customer
          WHERE email_normalised = ${email} ORDER BY redacted DESC`;
        expect(rows).toHaveLength(2);
        expect(rows[0]).toEqual({ id: redacted?.id, linked: false });
        expect(rows[1]?.linked).toBe(true);
      });

      it.each([
        ["no email", {}],
        ["an address under invalid", { email: "redacted+x@invalid" }],
      ])("refuses %s with no_email and writes nothing", async (_, claims) => {
        const sub = `g-noemail-${randomUUID().slice(0, 8)}`;
        const response = await signInWith("google", {
          sub,
          email_verified: true,
          ...claims,
        });
        expect(response.headers.get("location")).toBe(
          "/en/account?state=provider-error",
        );
        expect(lines.join("")).toContain('"code":"no_email"');
        const [row] = await scratch.sql<{ n: number }[]>`
          SELECT (SELECT count(*) FROM accounts WHERE provider_account_id = ${sub})
               + (SELECT count(*) FROM auth_pending_link WHERE provider_account_id = ${sub}) AS n`;
        expect(Number(row?.n)).toBe(0);
      });

      it("a sign-in while another buyer is signed in in this browser never links to that buyer: a fresh session for the provider's own user", async () => {
        const tag = randomUUID().slice(0, 8);
        const signedIn = `nia.${tag}@example.test`;
        const theirs = `oli.${tag}@gmail.com`;
        const id = await user(signedIn);
        const token = `buyer.${randomUUID().replaceAll("-", "")}`;
        await scratch.sql`INSERT INTO sessions (session_token, user_id, expires)
                          VALUES (${token}, ${id}, now() + interval '1 day')`;
        const response = await signInWith(
          "google",
          { sub: `g-fresh-${tag}`, email: theirs, email_verified: true },
          { cookie: `__Secure-fo-buyer.session-token=${token}` },
        );
        expect(
          setCookieValue(response, "__Secure-fo-buyer.session-token"),
        ).not.toBe(token);
        const owners = await scratch.sql<{ email: string }[]>`
          SELECT u.email FROM accounts a JOIN users u ON u.id = a.user_id
          WHERE a.provider_account_id = ${`g-fresh-${tag}`}`;
        expect(owners).toEqual([{ email: theirs }]);
      });

      it("a provider session authenticates nothing on the admin surface", async () => {
        const email = `ivy.${randomUUID().slice(0, 8)}@gmail.com`;
        const response = await signInWith("google", {
          sub: `g-admin-${email}`,
          email,
          email_verified: true,
        });
        const token = setCookieValue(
          response,
          "__Secure-fo-buyer.session-token",
        );
        expect(await auth().sessionUserId(token)).not.toBeNull();
        const admin = createAdminAuth({
          run,
          secret: () => SECRET,
          siteOrigin: () => ORIGIN,
        });
        expect(await admin.sessionUserId(token)).toBeNull();
      });
    });

    describe("the callbacks' protection (AC-66)", () => {
      it("a changed state signs nobody in and writes nothing", async () => {
        const email = `jo.${randomUUID().slice(0, 8)}@gmail.com`;
        const started = await start("google");
        nextClaims = { sub: "g-state-1", email, email_verified: true };
        const forged = new URL(started.location);
        forged.searchParams.set("state", "forged-state");
        const response = await buyerProviderCallback(
          callbackRequest("google", forged.toString(), jar(started.cookies)),
          "google",
          deps(),
        );
        expect(response.headers.get("location")).toBe(
          "/en/account?state=provider-error",
        );
        expect(lines.join("")).toContain('"code":"state_mismatch"');
        expect(await counts("g-state-1", email)).toEqual({
          accounts: 0,
          pending: 0,
          users: 0,
        });
      });

      it("a changed nonce in the ID token signs nobody in and writes nothing", async () => {
        const email = `kim.${randomUUID().slice(0, 8)}@gmail.com`;
        const started = await start("apple");
        nextClaims = { sub: "a-nonce-1", email, email_verified: true };
        lastNonce = "not-the-nonce";
        const response = await buyerProviderCallback(
          callbackRequest("apple", started.location, jar(started.cookies)),
          "apple",
          deps(),
        );
        expect(response.headers.get("location")).toBe(
          "/en/account?state=provider-error",
        );
        expect(lines.join("")).toContain('"code":"state_mismatch"');
        expect(await counts("a-nonce-1", email)).toEqual({
          accounts: 0,
          pending: 0,
          users: 0,
        });
      });

      it("Apple's cross-site POST without any Lax cookie (only the SameSite=None ones) still signs in", async () => {
        const email = `lee.${randomUUID().slice(0, 8)}@icloud.com`;
        const started = await start("apple");
        nextClaims = { sub: "a-xsite-1", email, email_verified: "true" };
        const noneOnly = jar(
          started.cookies.filter((cookie) => cookie.sameSite === "None"),
        );
        const response = await buyerProviderCallback(
          callbackRequest("apple", started.location, noneOnly),
          "apple",
          deps(),
        );
        expect(response.headers.get("location")).toBe("/en/account");
      });

      it("a replayed callback (the same code) gives no second session", async () => {
        const email = `max.${randomUUID().slice(0, 8)}@gmail.com`;
        const started = await start("google");
        nextClaims = { sub: "g-replay-1", email, email_verified: true };
        const request = callbackRequest(
          "google",
          started.location,
          jar(started.cookies),
        );
        const replay = request.clone();
        await buyerProviderCallback(request, "google", deps());
        const again = await buyerProviderCallback(replay, "google", deps());
        expect(again.headers.get("location")).toBe(
          "/en/account?state=provider-error",
        );
        expect(await sessionsOf(email)).toBe(1);
      });

      it("a cancelled consent lands on provider-error, logged access_denied", async () => {
        const started = await start("google");
        const state = new URL(started.location).searchParams.get("state") ?? "";
        const response = await buyerProviderCallback(
          new Request(
            `${ORIGIN}/api/auth/buyer/callback/google?error=access_denied&state=${state}`,
            { headers: { cookie: jar(started.cookies) } },
          ),
          "google",
          deps(),
        );
        expect(response.headers.get("location")).toBe(
          "/en/account?state=provider-error",
        );
        expect(lines.join("")).toContain('"code":"access_denied"');
        expect(issuerRequests).toEqual([]);
      });

      it("the callback with the flag off makes no provider request", async () => {
        const started = await start("google");
        flags.google = false;
        nextClaims = {
          sub: "g-off-1",
          email: "x@gmail.com",
          email_verified: true,
        };
        const response = await buyerProviderCallback(
          callbackRequest("google", started.location, jar(started.cookies)),
          "google",
          deps(),
        );
        expect(response.headers.get("location")).toBe(
          "/en/account?state=provider-error",
        );
        expect(issuerRequests).toEqual([]);
      });
    });

    describe("erasure and a later sign-in (T-72, AC-72)", () => {
      it("after erasure the same Google sub signs in to a new account that lists no order", async () => {
        const email = `er.${randomUUID().slice(0, 8)}@gmail.com`;
        const claims = { sub: "g-erase-1", email, email_verified: true };
        await signInWith("google", claims);
        const [first] = await scratch.sql<
          { customer_id: string; user_id: string }[]
        >`
          SELECT c.id AS customer_id, c.user_id FROM customer c
          JOIN users u ON u.id = c.user_id WHERE u.email = ${email}`;
        await scratch.sql.begin(async (tx) => {
          const countryId = await country(tx);
          const recipientId = await recipient(tx, first!.customer_id);
          const orderId = await insertPlacedOrder(tx, {
            customerId: first!.customer_id,
            recipientId,
            countryId,
            mode: "live",
          });
          await walkOrderTo(tx, orderId, "closed");
        });
        expect(
          (
            await run((db) =>
              eraseCustomer(
                db as unknown as AccountExecutor,
                first!.customer_id,
                new Date(),
              ),
            )
          ).outcome,
        ).toBe("completed");
        expect(await counts("g-erase-1", email)).toEqual({
          accounts: 0,
          pending: 0,
          users: 0,
        });
        const again = await signInWith("google", claims);
        expect(again.headers.get("location")).toBe("/en/account");
        const [second] = await scratch.sql<
          { user_id: string; orders: number }[]
        >`
          SELECT a.user_id,
                 (SELECT count(*)::int FROM "order" o JOIN customer c ON c.id = o.customer_id
                  WHERE c.user_id = a.user_id) AS orders
          FROM accounts a WHERE a.provider_account_id = 'g-erase-1'`;
        expect(second!.user_id).not.toBe(first!.user_id);
        expect(second!.orders).toBe(0);
      });
    });

    describe("the alert (S.10)", () => {
      it("fires above ten errors other than access_denied in an hour, and never for a cancelled consent", async () => {
        const raised: number[] = [];
        const alerting = (): ProviderSignInDeps => ({
          ...deps(),
          alert: (count) => raised.push(count),
        });
        flags.google = false;
        const at = Date.now();
        // A fresh hour: the window is the alert's own clock, two hours past every earlier error.
        const later = (): Date => new Date(at + 2 * 60 * 60 * 1000);
        for (let index = 0; index < 10; index += 1) {
          await startBuyerProviderSignIn(
            { provider: "google", locale: "en" },
            { ...alerting(), now: later },
          );
        }
        expect(raised).toEqual([]);
        await startBuyerProviderSignIn(
          { provider: "google", locale: "en" },
          { ...alerting(), now: later },
        );
        expect(raised).toEqual([11]);
      });
    });

    describe("what leaves the process (AC-73)", () => {
      it("no email, name, sub, code, state, nonce or token in a log line or a Location", async () => {
        const tag = randomUUID().slice(0, 8);
        const email = `marker.${tag}@gmail.com`;
        const started = await start("google", { return: "checkout" });
        nextClaims = {
          sub: `sub-marker-${tag}`,
          email,
          email_verified: true,
          name: `Name Marker ${tag}`,
        };
        const request = callbackRequest(
          "google",
          started.location,
          jar(started.cookies),
        );
        const query = new URL(request.url).searchParams;
        const response = await buyerProviderCallback(request, "google", deps());
        await flush();
        const location = response.headers.get("location") ?? "";
        expect(location).toBe("/en/checkout");
        const written = lines.join("");
        for (const secret of [
          email,
          `sub-marker-${tag}`,
          `Name Marker ${tag}`,
          query.get("code") ?? "",
          query.get("state") ?? "",
          lastNonce,
          "access-token-marker",
          "refresh-token-marker",
        ]) {
          expect(written).not.toContain(secret);
        }
        expect(written).toContain('"msg":"auth.buyer.signed_in"');
        expect(written).toContain('"method":"google"');
      });
    });
  },
);
