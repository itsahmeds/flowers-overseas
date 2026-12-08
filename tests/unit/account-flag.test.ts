/**
 * Whether the site chrome links to the account (spec 018 AC-34, AC-51; TASK-555): `accountOpen`
 * reads `account.open` globally, then for the locale, and fails closed; `accountLinkShown` (the
 * layout's and the route header's question) is that answer where the deployment reads the
 * database, and `false` wherever it does not (a laptop, CI's preview, the clean build).
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const flags = vi.hoisted(() => ({
  global: false,
  locales: new Set<string>(),
  broken: false,
}));

vi.mock("@/lib/flags", () => ({
  isEnabled: (key: string, scope?: { kind: string; ref: string }) => {
    if (flags.broken) return Promise.reject(new Error("no database"));
    if (key !== "account.open") return Promise.resolve(false);
    if (scope === undefined) return Promise.resolve(flags.global);
    return Promise.resolve(
      scope.kind === "locale" && flags.locales.has(scope.ref),
    );
  },
}));

const { accountFlagReadable, accountLinkShown, accountOpen } =
  await import("../../src/app/[locale]/account-flag.ts");

const READABLE = {
  APP_ENV: "staging",
  DATABASE_BUILD_URL: "postgres://build@localhost:5432/fo",
};

afterEach(() => {
  flags.global = false;
  flags.locales = new Set();
  flags.broken = false;
  vi.unstubAllEnvs();
});

describe("accountOpen (AC-34)", () => {
  it("is on everywhere with the global row on", async () => {
    flags.global = true;
    expect(await accountOpen("de")).toBe(true);
  });

  it("is on only for a locale whose own row is on", async () => {
    flags.locales = new Set(["pl"]);
    expect(await accountOpen("pl")).toBe(true);
    expect(await accountOpen("de")).toBe(false);
  });

  it("is off when the flag cannot be read", async () => {
    flags.broken = true;
    expect(await accountOpen("pl")).toBe(false);
  });
});

describe("accountLinkShown (AC-34, AC-51)", () => {
  it("reads the database only in a deployment that has one", () => {
    expect(accountFlagReadable(READABLE)).toBe(true);
    expect(accountFlagReadable({ APP_ENV: "staging" })).toBe(false);
    expect(accountFlagReadable({ ...READABLE, APP_ENV: "development" })).toBe(
      false,
    );
  });

  it("follows the flag where the database is read, per locale", async () => {
    for (const [key, value] of Object.entries(READABLE)) vi.stubEnv(key, value);
    flags.locales = new Set(["en-gb"]);
    expect(await accountLinkShown("en-gb")).toBe(true);
    expect(await accountLinkShown("de")).toBe(false);
  });

  it("is off with no database even when the flag says on", async () => {
    vi.stubEnv("DATABASE_BUILD_URL", "");
    flags.global = true;
    expect(await accountLinkShown("en")).toBe(false);
  });
});
