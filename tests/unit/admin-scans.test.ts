/**
 * Spec 012's source scans and static checks for the admin shell (TASK-217):
 *
 *  - T-02 (AC-1, AC-4): every exported server action under `src/app/admin` and every
 *    `/admin/api/**` handler outside the auth endpoints calls `requirePermission` as its first
 *    statement; a fixture action without it fails the scan.
 *  - T-10, source half (AC-8): Auth.js is configured only under `src/lib/auth/`, the one `Mailer`
 *    set lives in `src/modules/notifications/mailer.ts`, and no `AUTH_RESEND_KEY` or
 *    `ADMIN_MAIL_FROM` exists in code, config or env files.
 *  - AC-5, configuration half: the admin header rules, `authInterrupts`, the admin document's
 *    robots meta and the core's own response headers.
 *  - AC-6, source half: `robots.txt` disallows `/admin/`; no public source links to `/admin`.
 *  - AC-7: the admin catalogue is read only by `src/modules/admin/messages.ts`, `src/modules/admin`
 *    only by admin code; public catalogues hold no `admin` namespace; every admin key formats and
 *    ships `reviewed: false`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import { adminHeaderRules } from "../../src/lib/admin-headers.ts";
import { AUTH_RESPONSE_HEADERS } from "../../src/lib/auth/surface.ts";
import { adminMessages, adminT } from "../../src/modules/admin/messages.ts";
import { DISALLOWED_PATHS } from "../../src/modules/seo/robots.ts";
import { ledgerMeta, unreviewedOrDelegated } from "./support/approval.ts";

const repoRoot = resolve(import.meta.dirname, "../..");

function walk(dir: string): string[] {
  const absolute = join(repoRoot, dir);
  if (!existsSync(absolute)) return [];
  return readdirSync(absolute).flatMap((entry) => {
    const path = join(absolute, entry);
    if (entry === "node_modules" || entry.startsWith(".")) return [];
    return statSync(path).isDirectory()
      ? walk(relative(repoRoot, path))
      : [relative(repoRoot, path)];
  });
}

const read = (file: string): string =>
  readFileSync(join(repoRoot, file), "utf8");

/* -------------------------------------------------------------------------- */
/* T-02                                                                        */
/* -------------------------------------------------------------------------- */

/** Exported functions of `source` whose first statement is not an awaited `requirePermission(…)`. */
export function unguardedExports(
  fileName: string,
  source: string,
  only?: ReadonlySet<string>,
): string[] {
  const file = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
  );
  const isGuard = (statement: ts.Statement | undefined): boolean => {
    if (statement === undefined) return false;
    let expression: ts.Expression | undefined;
    if (ts.isExpressionStatement(statement)) expression = statement.expression;
    else if (ts.isVariableStatement(statement)) {
      expression = statement.declarationList.declarations[0]?.initializer;
    }
    if (expression === undefined || !ts.isAwaitExpression(expression))
      return false;
    const call = expression.expression;
    return (
      ts.isCallExpression(call) &&
      ts.isIdentifier(call.expression) &&
      call.expression.text === "requirePermission"
    );
  };
  const found: string[] = [];
  for (const statement of file.statements) {
    if (!ts.isFunctionDeclaration(statement) || statement.name === undefined)
      continue;
    const exported = statement.modifiers?.some(
      (m) => m.kind === ts.SyntaxKind.ExportKeyword,
    );
    if (exported !== true) continue;
    if (only !== undefined && !only.has(statement.name.text)) continue;
    if (!isGuard(statement.body?.statements[0]))
      found.push(statement.name.text);
  }
  // An exported arrow or const function cannot be scanned the same way: refuse it outright.
  for (const statement of file.statements) {
    if (
      ts.isVariableStatement(statement) &&
      statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
    ) {
      for (const declaration of statement.declarationList.declarations) {
        const init = declaration.initializer;
        if (
          init !== undefined &&
          (ts.isArrowFunction(init) || ts.isFunctionExpression(init))
        ) {
          found.push(declaration.name.getText(file));
        }
      }
    }
  }
  return found;
}

const adminFiles = walk("src/app/admin").filter((f) => /\.tsx?$/u.test(f));
const actionFiles = adminFiles.filter((f) =>
  /^\s*(?:\/\*[\s\S]*?\*\/\s*)?["']use server["']/u.test(read(f)),
);
const AUTH_ENDPOINTS = /^src\/app\/admin\/api\/auth\//u;
const handlerFiles = adminFiles.filter(
  (f) => /\/route\.ts$/u.test(f) && !AUTH_ENDPOINTS.test(f),
);

describe("T-02 — requirePermission is the first statement of every admin action and handler", () => {
  it("finds the server actions in the tree", () => {
    expect(actionFiles).toContain("src/app/admin/(signed-in)/users/actions.ts");
  });

  it.each(actionFiles)("%s", (file) => {
    expect(unguardedExports(file, read(file))).toEqual([]);
  });

  it.each(handlerFiles.length === 0 ? ["(none yet)"] : handlerFiles)(
    "handler %s",
    (file) => {
      if (file === "(none yet)") return;
      expect(
        unguardedExports(
          file,
          read(file),
          new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]),
        ),
      ).toEqual([]);
    },
  );

  it("fails a fixture action without the guard, or with the guard second", () => {
    const fixture = [
      '"use server";',
      'export async function a(form: FormData) { await requirePermission("users.manage"); }',
      'export async function b(form: FormData) { const x = 1; await requirePermission("users.manage"); }',
      "export async function c(form: FormData) { await grantRole(form); }",
      'export const d = async () => { await requirePermission("users.manage"); };',
    ].join("\n");
    expect(unguardedExports("fixture.ts", fixture)).toEqual(["b", "c", "d"]);
  });
});

/* -------------------------------------------------------------------------- */
/* T-10 (source half)                                                          */
/* -------------------------------------------------------------------------- */

const codeRoots = ["src", "scripts", "emails", "db", "config", "seed"];
const codeFiles = codeRoots.flatMap(walk);

describe("T-10 — one sign-in core, one Mailer, no stray env names (AC-8)", () => {
  it("configures Auth.js only under src/lib/auth/", () => {
    const importers = codeFiles.filter(
      (f) =>
        /\.(?:[cm]?[jt]sx?)$/u.test(f) &&
        /(?:from|import|require\()\s*["'](?:next-auth|@auth\/)[^"']*["']/u.test(
          read(f),
        ),
    );
    expect(importers.length).toBeGreaterThan(0);
    expect(importers.filter((f) => !f.startsWith("src/lib/auth/"))).toEqual([]);
  });

  it("has one Mailer implementation set, and nothing else names Resend's API or a mail SDK", () => {
    const resendApi = codeFiles.filter((f) =>
      read(f).includes("api.resend.com"),
    );
    expect(resendApi).toEqual(["src/modules/notifications/mailer.ts"]);
    const mailerFactories = codeFiles.filter(
      (f) =>
        /\.tsx?$/u.test(f) && /\):\s*(?:Capturing)?Mailer\s*\{/u.test(read(f)),
    );
    expect(mailerFactories).toEqual(["src/modules/notifications/mailer.ts"]);
    const sdks = codeFiles.filter((f) =>
      /(?:from|import|require\()\s*["'](?:resend|nodemailer|@sendgrid\/[^"']+|postmark)["']/u.test(
        read(f),
      ),
    );
    expect(sdks).toEqual([]);
  });

  it("names no AUTH_RESEND_KEY or ADMIN_MAIL_FROM in code, config or env files", () => {
    const files = [
      ...codeFiles,
      ".env.example",
      "package.json",
      "next.config.ts",
      ...walk(".github"),
    ];
    const stray = files.filter((f) =>
      /AUTH_RESEND_KEY|ADMIN_MAIL_FROM/u.test(read(f)),
    );
    expect(stray).toEqual([]);
  });

  it("declares the four keys in .env.example", () => {
    const example = read(".env.example");
    for (const key of [
      "AUTH_SECRET",
      "RESEND_API_KEY",
      "EMAIL_FROM",
      "MAILER",
    ]) {
      expect(example, key).toMatch(new RegExp(`^${key}=`, "mu"));
    }
  });
});

/* -------------------------------------------------------------------------- */
/* AC-5, AC-6                                                                  */
/* -------------------------------------------------------------------------- */

describe("AC-5 — every /admin response is noindex, nofollow and no-store, private", () => {
  it("sets both headers on /admin and every path under it", () => {
    const rules = adminHeaderRules();
    expect(rules.map((rule) => rule.source)).toEqual([
      "/admin",
      "/admin/:path*",
    ]);
    for (const rule of rules) {
      expect(rule.headers).toEqual([
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
        { key: "Cache-Control", value: "no-store, private" },
      ]);
    }
  });

  it("applies them after the environment-wide noindex rule, and turns on authInterrupts", () => {
    const config = read("next.config.ts");
    const noindex = config.indexOf("...noindexHeaderRules(environment)");
    const admin = config.indexOf("...adminHeaderRules()");
    expect(noindex).toBeGreaterThan(-1);
    expect(admin).toBeGreaterThan(noindex);
    expect(config).toMatch(/experimental:\s*\{\s*authInterrupts:\s*true\s*\}/u);
  });

  it("puts the robots meta on the admin document", () => {
    expect(read("src/app/admin/layout.tsx")).toMatch(
      /robots:\s*"noindex,nofollow"/u,
    );
  });

  it("stamps the core's own responses", () => {
    expect(AUTH_RESPONSE_HEADERS).toEqual({
      "cache-control": "no-store, private",
      "x-robots-tag": "noindex, nofollow",
    });
  });
});

describe("AC-6 — admin is never discoverable (source half; the built-HTML half is e2e)", () => {
  it("disallows /admin/ in robots.txt", () => {
    expect(DISALLOWED_PATHS).toContain("/admin/");
  });

  /** Admin's own files: the only ones that may name an admin path or the admin cookie. */
  const adminOwned = [
    "src/app/admin/",
    "src/lib/auth/",
    "src/modules/admin/",
    "src/modules/ui/admin/",
    "src/lib/admin-headers.ts",
    // `robots.txt`'s `Disallow: /admin/` is the one public mention, and it is the point.
    "src/modules/seo/robots.ts",
    // Spec 048 §2 "The founder alert" (TASK-479): the founder's email links the enquiry's admin
    // page. Server-only: the submit action sends it, no page renders it.
    "src/modules/business/alert.ts",
    // TASK-644 (decision 2026-12-11 "admin-scans cookie register"): the cookie register feeds the
    // public cookie notice, which must list every cookie the site sets, the staff cookie
    // `__Secure-fo-admin` and its `Path=/admin` included. A cookie Path is not an href (spec 012
    // AC-6 is about hrefs) and `robots.txt` already names `/admin/`. This one file only, by its
    // exact path: the rest of `src/config/` is still scanned.
    "src/config/cookies.ts",
  ];
  const isAdminOwned = (file: string): boolean =>
    adminOwned.some((owned) =>
      owned.endsWith("/") ? file.startsWith(owned) : file === owned,
    );
  const publicSources = walk("src").filter(
    (f) => /\.tsx?$/u.test(f) && !isAdminOwned(f),
  );

  /** Every string and template literal of a source file, by the TypeScript parser. */
  function literals(file: string, text: string = read(file)): string[] {
    const source = ts.createSourceFile(
      file,
      text,
      ts.ScriptTarget.Latest,
      true,
    );
    const found: string[] = [];
    const visit = (node: ts.Node): void => {
      if (ts.isStringLiteralLike(node)) found.push(node.text);
      else if (ts.isTemplateExpression(node)) {
        found.push(
          node.head.text,
          ...node.templateSpans.map((span) => span.literal.text),
        );
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    return found;
  }

  /** `file: literal` for every literal of a public source that names an /admin path. */
  const namingAdminPath = (files: string[], text?: (f: string) => string) =>
    files.flatMap((file) =>
      literals(file, text?.(file))
        .filter((t) => /(?:^|[\s"'(=])\/admin(?:[/?#"'\s]|$)/u.test(t))
        .map((t) => `${file}: ${t}`),
    );
  /** The public sources among `files` with a literal naming the admin cookie. */
  const namingAdminCookie = (files: string[], text?: (f: string) => string) =>
    files.filter((file) =>
      literals(file, text?.(file)).some((t) => t.includes("fo-admin")),
    );

  it("names no /admin path in any literal of a public source (JSX href, object href, URL, redirect)", () => {
    expect(namingAdminPath(publicSources)).toEqual([]);
  });

  it("names the admin cookie in no public source", () => {
    expect(namingAdminCookie(publicSources)).toEqual([]);
  });

  it("exempts the cookie register by its exact path and still scans the rest of src/config/ (TASK-644)", () => {
    expect(publicSources).not.toContain("src/config/cookies.ts");
    expect(publicSources).toContain("src/config/countries.ts");
    expect(isAdminOwned("src/config/cookies.tsx")).toBe(false);
    expect(isAdminOwned("src/config/cookies.ts.bak")).toBe(false);
    expect(isAdminOwned("src/config/cookie-fixture.ts")).toBe(false);
    // A fixture public file beside the register that names the path or the cookie still goes red.
    const fixture = "src/config/cookie-fixture.ts";
    const files = [...publicSources, fixture].filter((f) => !isAdminOwned(f));
    const source = (f: string): string =>
      f === fixture
        ? 'export const c = [["__Secure-fo-admin", "/admin", 60]] as const;'
        : read(f);
    expect(namingAdminPath(files, source)).toEqual([`${fixture}: /admin`]);
    expect(namingAdminCookie(files, source)).toEqual([fixture]);
  });

  it("puts no /admin link in a public message catalogue", () => {
    const catalogues = readdirSync(join(repoRoot, "messages")).filter((f) =>
      f.endsWith(".json"),
    );
    expect(
      catalogues.filter((f) => read(`messages/${f}`).includes("/admin")),
    ).toEqual([]);
  });

  it("goes red on each shape a link can take (the scan bites)", () => {
    for (const text of [
      "/admin",
      "/admin/users",
      "/admin?x=1",
      "go to /admin/",
    ]) {
      expect(/(?:^|[\s"'(=])\/admin(?:[/?#"'\s]|$)/u.test(text), text).toBe(
        true,
      );
    }
    expect(
      /(?:^|[\s"'(=])\/admin(?:[/?#"'\s]|$)/u.test("/administration"),
    ).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* AC-7                                                                        */
/* -------------------------------------------------------------------------- */

function keysOf(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    keysOf(child, prefix === "" ? key : `${prefix}.${key}`),
  );
}

describe("AC-7 — admin copy lives only in messages/admin/en.json", () => {
  const sources = walk("src").concat(walk("emails"), walk("scripts"));

  it("is imported by src/modules/admin/messages.ts and nothing else", () => {
    // An import (static or dynamic), not a comment naming the file (`occasion-name.ts` explains why it
    // reads the public catalogue instead).
    const importers = sources.filter((f) =>
      /(?:from\s+|import\(\s*)["'][^"']*messages\/admin\/en(?:\.meta)?\.json["']/u.test(
        read(f),
      ),
    );
    // Spec 048 §2 "The founder alert" (TASK-479): the enquiry alert reads the catalogue itself, so
    // the public submit action that sends it does not load the admin barrel.
    expect(importers).toEqual([
      "src/modules/admin/messages.ts",
      "src/modules/business/alert.ts",
    ]);
  });

  it("is reached only from admin code", () => {
    const allowed = [
      "src/app/admin/",
      "src/lib/auth/",
      "src/modules/admin/",
      "emails/admin-",
      // Spec 016 (TASK-332): the job worker hands the founder's emails (A1, W) their English copy
      // and the admin order path. It renders no page; the tick route that loads it is internal.
      "src/jobs/handlers.ts",
      // Spec 034 (TASK-449): the basket-reminder job turns its own flag off on an anomaly through
      // `systemTurnFlagOff`; it renders nothing and runs only in the worker.
      "src/jobs/basket-reminders.ts",
      // TASK-405: the rank-signals job reads the supply margins `computeRankSignals` derives.
      "src/jobs/rank-signals.ts",
      // TASK-498: the capacity commands check the caller's permission with `can`.
      "src/modules/geo/db/calendar-commands.ts",
      "src/modules/partners/capacity/commands.ts",
    ];
    const importers = sources.filter(
      (f) =>
        /\.tsx?$/u.test(f) &&
        /from\s+["'](?:@\/modules\/admin|[./]+\/modules\/admin)[^"']*["']/u.test(
          read(f),
        ),
    );
    expect(importers.length).toBeGreaterThan(0);
    expect(
      importers.filter((f) => !allowed.some((a) => f.startsWith(a))),
    ).toEqual([]);
  });

  it("keeps the admin chrome out of the ui barrel and out of every public import", () => {
    const barrel = read("src/modules/ui/index.ts");
    expect(barrel).not.toMatch(/from\s+["']\.\/admin/u);
    expect(barrel).not.toMatch(/\bAdmin[A-Z]\w*/u);
    const importers = walk("src").filter(
      (f) =>
        /\.tsx?$/u.test(f) &&
        !f.startsWith("src/app/admin/") &&
        !f.startsWith("src/modules/ui/admin/") &&
        /["'](?:@\/modules\/ui\/admin|[./]+\/admin\/AdminChrome)[^"']*["']/u.test(
          read(f),
        ),
    );
    expect(importers).toEqual([]);
  });

  it("adds no admin namespace to a public catalogue", () => {
    for (const file of readdirSync(join(repoRoot, "messages"))) {
      if (!file.endsWith(".json")) continue;
      const catalogue = JSON.parse(read(`messages/${file}`)) as Record<
        string,
        unknown
      >;
      expect(Object.keys(catalogue), file).not.toContain("admin");
    }
  });

  it("formats every key and ships every key unreviewed or with the delegated record", () => {
    const keys = keysOf(adminMessages);
    const meta = ledgerMeta("en", { admin: true });
    expect(Object.keys(meta).sort()).toEqual([...keys].sort());
    const params = {
      roles: "admin",
      timeZone: "Europe/Tallinn",
      date: "Sunday 18 October 2026",
      role: "ops",
      name: "Test",
      // TASK-218's `admin.audit.*`.
      count: 3,
      zone: "Tallinn",
      time: "5 Oct, 12:02",
      reason: "Demo call",
      // TASK-220's `admin.flags.*`.
      flag: "checkout.open",
      country: "Poland",
      // TASK-222's `admin.orders.*`.
      projection: "confirmed",
      from: "1",
      to: "3",
      total: "3",
      size: 50,
      city: "Warszawa",
      florist: "pl-waw-demo-1",
      tier: "stems_18",
      qty: 2,
      rate: "8%",
      status: "routed",
      window: "09:00–12:00",
      code: "SPRING10",
      // TASK-321's `admin.blog.rule.*`.
      slug: "feed",
      length: 12,
      min: 120,
      max: 300,
      anchor: "here",
      words: 420,
      against: "post:1",
      score: 0.5,
      match: "on hold",
      pattern: "hold",
      sentence: "Your order is on hold.",
      word: "network",
      detail: "a number of days",
      mark: "interflora",
      label: "review",
      line: 3,
      construct: "quote",
      // TASK-332's `emails.ops.*`.
      variable: "OPS_ALERT_EMAIL",
      reference: "FO-7K2M-9QXA",
      shop: "Kwiaciarnia Przykładowa",
      // TASK-221's `admin.partners.*` and `admin.applications.*`.
      version: "v1",
      zones: 2,
      products: 4,
      prefix: "30-",
      when: "5 Oct, 12:02",
      example: "1.00 zł",
      minor: "100",
      currency: "PLN",
      channel: "email",
      product: "Amber Hour",
      callingCode: "48",
      // TASK-355's `admin.partners.signIn.*`.
      email: "florist@example.test",
      // TASK-363's `emails.ops.payouts.prepaidReady.*` (F1).
      partnerCode: "PL-WAW-01",
      amount: "397.00 PLN",
      number: "1",
      limit: "5",
      // TASK-358's `admin.orderActions.*` (`amount` above serves it too).
      link: (chunks: string) => chunks,
      // TASK-364's `emails.ops.payouts.weeklyReady.*` (F2) and `lineMissing.*` (F3).
      minutes: "60",
      // TASK-367's `admin.payouts.*` and `admin.partners.payoutTerms.*`.
      used: "2",
      // TASK-297's and TASK-298's `admin.catalogue.*`.
      seed: "84",
      share: "66.00%",
      payout: "212.04 PLN",
      florists: "pl-krk-pod-lipa",
      // TASK-295's `admin.publish.list*`.
      language: "English",
      // TASK-370's `admin.reviews.detail.*`.
      at: "5 Oct, 12:02",
      note: "Checked with the florist",
      formatted: "45.00 zł",
      hours: 19,
      kind: "weekly",
      period: "19–25 Oct 2026",
      rank: "3",
      item: "Amber Hour · 18 stems",
      quantity: 2,
      stems: 18,
      codes: "pl-waw-02",
      // TASK-494's `admin.risk.*`.
      left: "8 h 25 min left",
      local: "8 Oct, 07:13",
      destZone: "Europe/Warsaw",
      outcome: "Approved",
      // The keys of TASK-442 (contracts), the CRM, discounts, alerts, payouts and finance pages
      // that shipped without a value here (TASK-495 restores the scan).
      template: "v1",
      topic: "Pricing",
      due: "5 Oct",
      rating: "4.5",
      days: 30,
      by: "admin",
      pages: 3,
      mb: "1.2",
      start: "19 Oct",
      end: "25 Oct",
      active: "2",
      uses: "3",
      cap: "10",
      margin: "12%",
      lowest: "40.00 zł",
      today: "5 Oct",
      title: "Queue stalled",
      url: "https://example.test/runbook",
      severity: "P1",
      subject: "Queue stalled",
      age: "5 min",
      p1: "1",
      p2: "2",
      p3: "3",
      todayAtRisk: "1",
      tomorrow: "4",
      tomorrowAtRisk: "0",
      keys: "VAPID_PUBLIC_KEY",
      percent: "80%",
      basis: "paid",
      mode: "live",
      paid: "100.00 zł",
      // TASK-495's `admin.risk.evidence.*` (`label`, `local`, `pages`, `version`, `when` serve it too).
      value: "FO-7K2M-9QXA",
      page: "1",
      utc: "24 Dec 2027, 09:02",
      brand: "visa",
      last4: "4242",
      // TASK-299's `admin.media.*` and `admin.catalogue.photos.*`.
      order: "2",
      id: "3c1e",
      state: "Approved",
      waiting: "2",
      width: "3,024",
      height: "4,032",
      mime: "image/jpeg",
      // TASK-300's `admin.countries.*`.
      first: "Monday",
      last: "Saturday",
      floor: "6",
      iso2: "PL",
      // TASK-443's `admin.supply.*`, `admin.partners.prices.*` and `admin.catalogue.madeBy.*`.
      names: "Warszawa, Piaseczno",
      price: "229.00 PLN",
      prices: "199.00 PLN, 229.00 PLN",
      // TASK-396's `admin.countries.order.*`.
      weight: 0,
      // TASK-323's `admin.blog.*` pages.
      ref: "fo:corridor/PL",
      refusal: "conflict",
      approved: "yes",
      // TASK-304's `admin.flags.description.localeSwitch`.
      locale: "de",
      // Keys merged after TASK-495 that shipped without a value here (TASK-522): capacity and the
      // calendar (TASK-496, TASK-498), alerts (TASK-490), the bulk upload (TASK-319, TASK-320),
      // business enquiries (TASK-479), referrals (TASK-487), plans (TASK-483), translations
      // (TASK-303), feeds (TASK-455).
      booked: 3,
      capacity: 10,
      committed: 8,
      usual: 6,
      held: 4,
      remaining: 6,
      effective: 10,
      year: 2027,
      month: "October 2027",
      key: "OPS_HEARTBEAT_URL",
      resolution: "fixed",
      locales: "English, Polish",
      create: 1,
      update: 2,
      skip: 0,
      error: 0,
      column: "price",
      format: "CSV",
      uploaded: "5 Oct, 12:02",
      until: "12 Oct",
      old: "1.00",
      new: "2.00",
      rows: "3, 4",
      sku: "FO-BQ-001",
      why: "price below the floor",
      done: 2,
      actor: "admin",
      result: "moved",
      company: "Acme",
      rewarded: 1,
      pending: 2,
      void: 0,
      revoked: 0,
      field: "amount",
      missing: "the terms page",
      n: 3,
      seq: 1,
      k: 2,
      after: "5 Oct",
      before: "9 Oct",
      list: "2, 3",
      path: "messages/en.json",
      text: "Hello",
      inFeed: 12,
      checked: 12,
      mismatches: 0,
    };
    // `code` is a discount code's plain value everywhere but this one key, where it is a tag.
    const plain: Record<string, Record<string, unknown>> = {
      "admin.orders.detail.timelineNote": { code: (chunks: string) => chunks },
      // TASK-304: `{link}` is the linked page's name here, not a tag.
      "admin.flags.description.linkSwitch": { link: "the reviews page" },
    };
    for (const key of keys) {
      // A builder ships admin copy unreviewed; only the orchestrator's delegated record (spec 003
      // A-founder-2026-10-31a) may mark it reviewed.
      expect(unreviewedOrDelegated(meta[key]), key).toBe(true);
      const values = { ...params, ...plain[key] };
      expect(adminT(key as never, values as never), key).not.toBe(key);
    }
  });
});
