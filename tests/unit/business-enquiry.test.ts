/**
 * The business enquiry's post, from `FormData` to the outcome (spec 048 §2, §5.2, §8; TASK-479):
 * T-10 (honeypot, limiter, oversized body, unknown field, closed flag; no request header read),
 * T-11 (the link rule), T-12 (one alert per stored `new` enquiry; a throwing mailer keeps the row;
 * the env key), T-20 (no submitted value in a log line or a Sentry event), and the schema's own
 * rules (NFC, lower-cased email, first-date floor, the status moves).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import en from "../../messages/en.json";
import { relayMatches } from "../../src/config/honesty.ts";
import { createRateLimiter } from "../../src/lib/csp-report.ts";
import { businessEnquiriesNotifyEmail } from "../../src/lib/env.florists.ts";
import { validateEnv } from "../../src/lib/env.schema.ts";
import { isLegalMove, needsReason } from "../../src/modules/business/admin.ts";
import {
  businessEnquiryAlertFor,
  renderBusinessEnquiryAlert,
} from "../../src/modules/business/alert.ts";
import { businessFormOpen } from "../../src/modules/business/flag.ts";
import {
  INITIAL_BUSINESS_STATE,
  refusedState,
} from "../../src/modules/business/state.ts";
import { liveDestinationLinks } from "../../src/modules/business/view.ts";
import { dirtiedTags } from "../../src/lib/flags.ts";
import {
  businessEntries,
  earliestFirstDate,
  urlCount,
} from "../../src/modules/business/schemas.ts";
import { enquiryRow } from "../../src/modules/business/sink.ts";
import {
  BUSINESS_SIGNALS,
  type BusinessEnquiry,
  type SubmitBusinessDeps,
  submitBusinessEnquiry,
} from "../../src/modules/business/submit.ts";
import {
  capturingMailer,
  mailTags,
} from "../../src/modules/notifications/mailer.ts";

const NOW = new Date("2026-12-01T10:00:00Z");

/** A valid post, as the form sends it. Synthetic: no real company or person. */
function validForm(
  overrides: Record<string, string | string[]> = {},
): FormData {
  const fields: Record<string, string | string[]> = {
    companyName: "Zieleń Przykładowa Sp. z o.o.",
    contactName: "Ola Testowa",
    email: "  Ola.Testowa@Example.TEST ",
    phone: "+44 20 7946 0000",
    companyCountry: "GB",
    destinations: ["PL", "other"],
    volumeBand: "11-50",
    needs: ["employees", "team_occasions"],
    firstDate: "2027-03-08",
    message: "Women's Day for our team.",
    hp: "",
    ...overrides,
  };
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    for (const one of Array.isArray(value) ? value : [value]) {
      form.append(key, one);
    }
  }
  return form;
}

interface Harness {
  readonly deps: SubmitBusinessDeps;
  readonly stored: BusinessEnquiry[];
  readonly alerted: string[];
  readonly reported: string[];
  readonly logged: unknown[];
}

function harness(
  options: {
    readonly open?: boolean;
    readonly limit?: number;
    readonly alertFails?: boolean;
    readonly sinkFails?: boolean;
  } = {},
): Harness {
  const stored: BusinessEnquiry[] = [];
  const alerted: string[] = [];
  const reported: string[] = [];
  const logged: unknown[] = [];
  const log = (fields: unknown, message: string) => {
    logged.push(fields, message);
  };
  return {
    stored,
    alerted,
    reported,
    logged,
    deps: {
      formOpen: () => Promise.resolve(options.open ?? true),
      limiter: createRateLimiter(options.limit ?? 20, 600_000, () => 0),
      sink: {
        accept(enquiry) {
          if (options.sinkFails === true) {
            return Promise.reject(new Error("db down"));
          }
          stored.push(enquiry);
          return Promise.resolve("6f1c2b0e-0000-4000-8000-000000000001");
        },
      },
      alert: {
        notify(_enquiry, id) {
          if (options.alertFails === true) {
            return Promise.reject(new Error("mailer down"));
          }
          alerted.push(id);
          return Promise.resolve();
        },
      },
      logger: { info: log, warn: log, error: log },
      report: (signal) => {
        reported.push(signal);
      },
      locale: "en-gb",
      privacyNoticeVersion: "business-notice-0123456789abcdef",
      destinations: ["DE", "PL"],
      companyCountries: ["DE", "GB", "PL"],
      now: NOW,
    },
  };
}

describe("a valid post (AC-8)", () => {
  it("stores one enquiry with every field as submitted, NFC and the email lower-cased, then answers sent", async () => {
    const h = harness();
    const outcome = await submitBusinessEnquiry(
      businessEntries(validForm({ contactName: "Zoé" })),
      h.deps,
    );
    expect(outcome).toEqual({ kind: "sent" });
    expect(h.stored).toEqual([
      {
        companyName: "Zieleń Przykładowa Sp. z o.o.",
        contactName: "Zoé",
        email: "ola.testowa@example.test",
        phone: "+44 20 7946 0000",
        companyCountry: "GB",
        destinations: ["PL", "other"],
        volumeBand: "11-50",
        needs: ["employees", "team_occasions"],
        firstDate: "2027-03-08",
        message: "Women's Day for our team.",
        locale: "en-gb",
        privacyNoticeVersion: "business-notice-0123456789abcdef",
        status: "new",
        statusReason: null,
      },
    ]);
  });

  it("the row carries the enquiry's columns, the optional ones null when blank", () => {
    const row = enquiryRow("6f1c2b0e-0000-4000-8000-000000000001", {
      companyName: "Acme",
      contactName: "Ola",
      email: "ola@example.test",
      phone: undefined,
      companyCountry: "GB",
      destinations: ["PL"],
      volumeBand: "1-10",
      needs: [],
      firstDate: undefined,
      message: undefined,
      locale: "en",
      privacyNoticeVersion: "v",
      status: "new",
      statusReason: null,
    });
    expect(row.phone).toBeNull();
    expect(row.firstDate).toBeNull();
    expect(row.message).toBeNull();
    expect(row.destinationCountries).toEqual(["PL"]);
  });
});

describe("T-10: refused posts write nothing (AC-9, AC-10, AC-14)", () => {
  it("the honeypot answers sent and writes and sends nothing", async () => {
    const h = harness();
    const outcome = await submitBusinessEnquiry(
      businessEntries(validForm({ hp: "http://spam.example" })),
      h.deps,
    );
    expect(outcome).toEqual({ kind: "sent" });
    expect(h.stored).toHaveLength(0);
    expect(h.alerted).toHaveLength(0);
  });

  it("after the limiter's allowance the next post is limited and writes nothing", async () => {
    const h = harness({ limit: 1 });
    await submitBusinessEnquiry(businessEntries(validForm()), h.deps);
    const outcome = await submitBusinessEnquiry(
      businessEntries(validForm()),
      h.deps,
    );
    expect(outcome).toEqual({ kind: "limited" });
    expect(h.stored).toHaveLength(1);
  });

  it("a body over 64 KB is too large and writes nothing", async () => {
    const h = harness();
    const outcome = await submitBusinessEnquiry(
      businessEntries(validForm({ message: "x".repeat(65 * 1024) })),
      h.deps,
    );
    expect(outcome).toEqual({ kind: "too_large" });
    expect(h.stored).toHaveLength(0);
  });

  it("a field the schema does not know refuses the post", async () => {
    const h = harness();
    const outcome = await submitBusinessEnquiry(
      businessEntries(validForm({ marketing: "yes" })),
      h.deps,
    );
    expect(outcome.kind).toBe("invalid");
    expect(h.stored).toHaveLength(0);
  });

  it("an invalid post names each field's error and keeps every answer", async () => {
    const h = harness();
    const outcome = await submitBusinessEnquiry(
      businessEntries(
        validForm({ companyName: " ", email: "ola@", destinations: [] }),
      ),
      h.deps,
    );
    expect(outcome).toEqual({
      kind: "invalid",
      errors: {
        companyName: "required",
        email: "email",
        destinations: "required",
      },
      values: expect.objectContaining({
        companyName: " ",
        email: "ola@",
        contactName: "Ola Testowa",
        needs: ["employees", "team_occasions"],
      }),
    });
    expect(h.stored).toHaveLength(0);
  });

  it("with the form flag off the post is closed and writes nothing", async () => {
    const h = harness({ open: false });
    const outcome = await submitBusinessEnquiry(
      businessEntries(validForm()),
      h.deps,
    );
    expect(outcome).toEqual({ kind: "closed" });
    expect(h.stored).toHaveLength(0);
  });

  it("an unreadable flag reads as off", async () => {
    await expect(
      businessFormOpen(() => Promise.reject(new Error("no database"))),
    ).resolves.toBe(false);
  });

  it("no path reads an IP address or a user agent", () => {
    for (const file of [
      "src/modules/business/submit.ts",
      "src/modules/business/schemas.ts",
      "src/app/[locale]/business-actions.ts",
    ]) {
      const source = readFileSync(join(process.cwd(), file), "utf8");
      expect(source, file).not.toMatch(
        /x-forwarded-for|cf-connecting-ip|user-agent|headers\(\)/iu,
      );
    }
  });
});

describe("the schema's rules", () => {
  it("refuses a phone with letters, a destination we do not seed, a band we do not know", async () => {
    const h = harness();
    const outcome = await submitBusinessEnquiry(
      businessEntries(
        validForm({ phone: "call me", destinations: ["FR"], volumeBand: "5" }),
      ),
      h.deps,
    );
    expect(outcome.kind === "invalid" ? outcome.errors : {}).toEqual({
      phone: "phone",
      destinations: "choose",
      volumeBand: "choose",
    });
  });

  it("takes a first date from yesterday in UTC and refuses the day before", async () => {
    expect(earliestFirstDate(NOW)).toBe("2026-11-30");
    const h = harness();
    expect(
      await submitBusinessEnquiry(
        businessEntries(validForm({ firstDate: "2026-11-30" })),
        h.deps,
      ),
    ).toEqual({ kind: "sent" });
    const refused = await submitBusinessEnquiry(
      businessEntries(validForm({ firstDate: "2026-11-29" })),
      h.deps,
    );
    expect(refused.kind === "invalid" ? refused.errors : {}).toEqual({
      firstDate: "date",
    });
  });

  it("counts a message's limit in graphemes, not code units", async () => {
    const h = harness();
    const family = "\u{1F468}‍\u{1F469}‍\u{1F467}";
    expect(
      await submitBusinessEnquiry(
        businessEntries(validForm({ message: family.repeat(1000) })),
        h.deps,
      ),
    ).toEqual({ kind: "sent" });
    const refused = await submitBusinessEnquiry(
      businessEntries(validForm({ message: "a".repeat(1001) })),
      h.deps,
    );
    expect(refused.kind === "invalid" ? refused.errors : {}).toEqual({
      message: "tooLong",
    });
  });
});

describe("T-11: the link rule (AC-11)", () => {
  it("counts http, https and www links", () => {
    expect(
      urlCount("see https://a.example and www.b.example or http://c.example"),
    ).toBe(3);
    expect(urlCount(undefined)).toBe(0);
  });

  it("two URLs: stored new, one alert", async () => {
    const h = harness();
    await submitBusinessEnquiry(
      businessEntries(
        validForm({ message: "https://a.example https://b.example" }),
      ),
      h.deps,
    );
    expect(h.stored.map((row) => [row.status, row.statusReason])).toEqual([
      ["new", null],
    ]);
    expect(h.alerted).toHaveLength(1);
  });

  it("three URLs: stored as spam with reason links, no alert, the visitor sees sent", async () => {
    const h = harness();
    const outcome = await submitBusinessEnquiry(
      businessEntries(
        validForm({
          message: "https://a.example https://b.example www.c.example",
        }),
      ),
      h.deps,
    );
    expect(outcome).toEqual({ kind: "sent" });
    expect(h.stored.map((row) => [row.status, row.statusReason])).toEqual([
      ["spam", "links"],
    ]);
    expect(h.alerted).toHaveLength(0);
  });
});

describe("T-12: the founder alert (AC-12)", () => {
  const enquiry: BusinessEnquiry = {
    companyName: "Acme <Flowers>",
    contactName: "Ola Testowa",
    email: "ola@example.test",
    phone: "+44 20 7946 0000",
    companyCountry: "GB",
    destinations: ["PL", "other"],
    volumeBand: "51-200",
    needs: ["clients"],
    firstDate: "2027-03-08",
    message: "Hello",
    locale: "en-gb",
    privacyNoticeVersion: "business-notice-0123456789abcdef",
    status: "new",
    statusReason: null,
  };
  const id = "6f1c2b0e-0000-4000-8000-000000000001";

  it("one email, tag business_enquiry_alert, to the configured address, with every field and the admin link", async () => {
    const mail = capturingMailer("alerts@example.test");
    mail.clear();
    await businessEnquiryAlertFor(
      {
        APP_ENV: "production",
        BUSINESS_ENQUIRIES_NOTIFY_EMAIL: "founder@example.test",
        NEXT_PUBLIC_SITE_URL: "https://flowersoverseas.com/",
      },
      () => mail,
    ).notify(enquiry, id);
    const [message, ...rest] = mail.messages();
    expect(rest).toHaveLength(0);
    expect(message?.tag).toBe("business_enquiry_alert");
    expect(message?.to).toBe("founder@example.test");
    expect(message?.subject).toBe("New business enquiry: Acme <Flowers>");
    for (const value of [
      "Acme <Flowers>",
      "Ola Testowa",
      "ola@example.test",
      "+44 20 7946 0000",
      "United Kingdom",
      "Poland, other",
      "51-200",
      "clients",
      "2027-03-08",
      "Hello",
      "en-gb",
      "business-notice-0123456789abcdef",
      `https://flowersoverseas.com/admin/business-enquiries/${id}`,
    ]) {
      expect(message?.text, value).toContain(value);
    }
    expect(message?.html).toContain("Acme &lt;Flowers&gt;");
    expect(message?.html).not.toContain("<Flowers>");
  });

  it("with no address: fails in production (so it is reported), sends nothing elsewhere", async () => {
    const mail = capturingMailer("alerts@example.test");
    mail.clear();
    await expect(
      businessEnquiryAlertFor({ APP_ENV: "production" }, () => mail).notify(
        enquiry,
        id,
      ),
    ).rejects.toThrow(/BUSINESS_ENQUIRIES_NOTIFY_EMAIL/u);
    await expect(
      businessEnquiryAlertFor({ APP_ENV: "staging" }, () => mail).notify(
        enquiry,
        id,
      ),
    ).resolves.toBeUndefined();
    expect(mail.messages()).toHaveLength(0);
  });

  it("a malformed address is refused by the resolver and by validateEnv, naming the key and no value", () => {
    expect(() =>
      businessEnquiriesNotifyEmail({
        BUSINESS_ENQUIRIES_NOTIFY_EMAIL: "not an address",
      }),
    ).toThrow(/BUSINESS_ENQUIRIES_NOTIFY_EMAIL/u);
    const result = validateEnv({
      APP_ENV: "production",
      BUSINESS_ENQUIRIES_NOTIFY_EMAIL: "not an address",
    });
    const issue = result.issues.find(
      (entry) => entry.key === "BUSINESS_ENQUIRIES_NOTIFY_EMAIL",
    );
    expect(issue?.key).toBe("BUSINESS_ENQUIRIES_NOTIFY_EMAIL");
    expect(JSON.stringify(issue)).not.toContain("not an address");
  });

  it(".env.example lists the key", () => {
    expect(readFileSync(join(process.cwd(), ".env.example"), "utf8")).toMatch(
      /^BUSINESS_ENQUIRIES_NOTIFY_EMAIL=$/mu,
    );
  });

  it("a throwing mailer keeps the row, still answers sent and reports a constant signal", async () => {
    const h = harness({ alertFails: true });
    const outcome = await submitBusinessEnquiry(
      businessEntries(validForm()),
      h.deps,
    );
    expect(outcome).toEqual({ kind: "sent" });
    expect(h.stored).toHaveLength(1);
    expect(h.reported).toEqual([BUSINESS_SIGNALS.alertFailed]);
  });

  it("the subject names the company; the body carries the rest", () => {
    const rendered = renderBusinessEnquiryAlert(enquiry, "https://x.example/a");
    expect(rendered.subject).not.toContain("ola@example.test");
    expect(rendered.subject).not.toContain("Ola Testowa");
  });
});

describe("T-20: no submitted value in a log line or a Sentry signal (AC-20)", () => {
  const SECRETS = [
    "Secretcorp Ltd",
    "Ola Secretname",
    "secret@example.test",
    "+44 20 7946 0999",
    "a secret message",
  ];
  const form = (extra: Record<string, string> = {}) =>
    validForm({
      companyName: SECRETS[0] ?? "",
      contactName: SECRETS[1] ?? "",
      email: SECRETS[2] ?? "",
      phone: SECRETS[3] ?? "",
      message: SECRETS[4] ?? "",
      ...extra,
    });

  it.each([
    ["valid", {}, {}],
    ["invalid", { email: "nope" }, {}],
    ["honeypot", { hp: "x" }, {}],
    [
      "spam",
      {
        message: `${SECRETS[4] ?? ""} https://a.example https://b.example https://c.example`,
      },
      {},
    ],
    ["limited", {}, { limit: 0 }],
    ["mailer failure", {}, { alertFails: true }],
    ["sink failure", {}, { sinkFails: true }],
  ] as const)("%s", async (_name, extra, options) => {
    const h = harness(options);
    await submitBusinessEnquiry(businessEntries(form(extra)), h.deps);
    const out = JSON.stringify([h.logged, h.reported]);
    for (const secret of SECRETS) {
      expect(out).not.toContain(secret);
    }
  });
});

describe("the status moves (AC-16)", () => {
  it("allows exactly the spec's moves", () => {
    const statuses = ["new", "contacted", "won", "lost", "spam"] as const;
    const legal = statuses.flatMap((from) =>
      statuses.flatMap((to) =>
        isLegalMove(from, to) ? [`${from}>${to}`] : [],
      ),
    );
    expect(legal).toEqual([
      "new>contacted",
      "new>spam",
      "contacted>won",
      "contacted>lost",
      "contacted>spam",
      "won>spam",
      "lost>contacted",
      "lost>spam",
      "spam>new",
    ]);
  });

  it("asks a reason for lost and spam only", () => {
    expect(
      (["new", "contacted", "won", "lost", "spam"] as const).filter(
        needsReason,
      ),
    ).toEqual(["lost", "spam"]);
  });
});

describe("the page's parts", () => {
  it("lists only the destinations whose corridor is live (AC-5)", () => {
    const links = liveDestinationLinks(
      "en",
      (key) => key,
      (iso2) => (iso2 === "PL" ? "live" : "soon"),
    );
    expect(links.map((link) => link.iso2)).toEqual(["PL"]);
  });

  it("a refused post re-renders with its answers; an oversized one reads as limited", () => {
    const kept = { companyName: "Acme" };
    expect(
      refusedState(INITIAL_BUSINESS_STATE, { kind: "too_large" }, kept),
    ).toEqual({
      status: "limited",
      attempt: 1,
      values: kept,
      errors: {},
    });
  });

  it("no business string uses relay or partner language (AC-22)", () => {
    const business = JSON.stringify(
      (en as Record<string, unknown>)["business"],
    );
    expect(relayMatches(business, "en")).toEqual([]);
  });

  it("the alert has its own mail tag; the flag dirties the business page's tag", () => {
    expect(mailTags).toContain("business_enquiry_alert");
    expect(dirtiedTags("business.enquiry_form")).toEqual(["business"]);
  });
});
