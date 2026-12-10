/**
 * `src/config/company.ts` (spec 004 §2, §5.1, §5.3 "Footer", AC-9; spec 041 §14
 * A-founder-2026-10-23, AC-35, AC-2, AC-11, AC-40; ADR-0021; `plan/07` §6; TASK-047, TASK-559).
 *
 * T-37: the committed identity is Flowers Overseas LLC (Wyoming) and parses with no `vatId`, no
 * `supportEmail` and no `representative`. Every AC-35 rejection fixture fails **naming its
 * field**, so the flag and the facts cannot drift apart in either direction, no placeholder can
 * stand in for a VAT id, and a US address cannot lose its state.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  COMPANY,
  CompanySchema,
  isCompanyRegistered,
  isTraderIdentityComplete,
} from "../../src/config/company.ts";

const messages = JSON.parse(
  readFileSync(resolve(__dirname, "../../messages/en.json"), "utf8"),
) as {
  company: {
    description: string;
    operatedBy: string;
    support: Record<string, string>;
  };
};

const canvas = readFileSync(
  resolve(__dirname, "../../docs/design/homepage-v1/homepage-desktop.dc.html"),
  "utf8",
);

/** The pre-registration state, a fixture only since spec 041 A-founder-2026-10-23. */
const unregistered = {
  tradingName: COMPANY.tradingName,
  registered: false,
  contact: COMPANY.contact,
  descriptionKey: COMPANY.descriptionKey,
  operatedByKey: COMPANY.operatedByKey,
};

/** A GDPR Art. 27 representative fixture (clause 5). */
const representative = (countryIso2: string) => ({
  name: "Example Representative Ltd",
  address: {
    lines: ["1 Example Street"],
    postalCode: countryIso2 === "GB" ? "SW1A 1AA" : "00-001",
    city: countryIso2 === "GB" ? "London" : "Warszawa",
    countryIso2,
  },
  email: "rep@example.com",
  appointedOn: "2026-12-01",
});

/** The path of every issue a fixture raises, so a case asserts the field it names. */
function issuePaths(input: unknown): string[] {
  const result = CompanySchema.safeParse(input);
  return result.success
    ? []
    : result.error.issues.map((issue) => issue.path.join("."));
}

describe("src/config/company.ts", () => {
  it("is the Wyoming LLC of ADR-0021, with its support mailbox and no VAT id or person (T-37)", () => {
    expect(CompanySchema.safeParse(COMPANY).success).toBe(true);
    expect(isCompanyRegistered()).toBe(true);
    expect(COMPANY.legalName).toBe("Flowers Overseas LLC");
    expect(COMPANY.registryName).toBe("Wyoming Secretary of State");
    expect(COMPANY.registrationNumber).toBe("2026-002113883");
    expect(COMPANY.address).toEqual({
      lines: ["30 N Gould St Ste R"],
      city: "Sheridan",
      region: "WY",
      postalCode: "82801",
      countryIso2: "US",
    });
    // The founder, 2026-12-10 (TASK-624, DEC-2): "adam@flowersoverseas.com - is current... but in
    // future we will change to support@flowersoverseas.com". The one place the address is written.
    expect(COMPANY.supportEmail).toBe("adam@flowersoverseas.com");
    for (const absent of [
      "vatId",
      "representative",
      "gdprRepresentatives",
    ] as const) {
      expect(COMPANY[absent], absent).toBeUndefined();
    }
  });

  it("gates the imprint, terms and privacy on the mailbox, not on the flag alone (AC-2, AC-35)", () => {
    // True on the committed identity since TASK-624 (DEC-2) set the mailbox.
    expect(isTraderIdentityComplete()).toBe(true);
    expect(
      isTraderIdentityComplete(
        CompanySchema.parse({ ...COMPANY, supportEmail: undefined }),
      ),
    ).toBe(false);
    expect(isTraderIdentityComplete(CompanySchema.parse(unregistered))).toBe(
      false,
    );
  });

  it("carries the trading name and the one contact channel the design shows", () => {
    expect(COMPANY.tradingName).toBe("Flowers Overseas");
    expect(canvas).toContain(">Flowers Overseas<");
    expect(COMPANY.contact.phoneE164).toBe("+12135925150");
    expect(COMPANY.contact.phoneDisplay).toBe("+1 (213) 592-5150");
    expect(COMPANY.contact.whatsapp).toBe(true);
    expect(canvas).toContain(COMPANY.contact.phoneDisplay);
  });

  it("keeps every word a message key, resolving to the canvas's copy", () => {
    expect(COMPANY.descriptionKey).toBe("company.description");
    expect(COMPANY.operatedByKey).toBe("company.operatedBy");
    expect(COMPANY.contact.labelKey).toBe("company.support.label");
    expect(COMPANY.contact.hoursKey).toBe("company.support.hours");
    // Present tense, the reviewed sentence byte for byte (spec 004 §14 A22 clause 1; founder,
    // 2026-10-04: "put the old wording that doesnt use future tenses"). The `chrome-*` artboards
    // still draw a future-tense line; `docs/design/README.md` records the difference.
    expect(messages.company.description).toBe(
      "We send flowers across Europe. You order from us; our florist in the recipient's town makes the bouquet and hands it over in person.",
    );
    expect(canvas).toContain(messages.company.description);
    // The support line is the founder's 2026-10-04 copy batch, which postdates the artboard, with
    // spec 004 §14 round 2 P6's full stop in place of its em dash (TASK-428).
    expect(messages.company.support.hours).toBe(
      "Message us any time, 24/7. We reply within a few hours.",
    );
    // The identity sentence is the registered-state clause and takes all three facts.
    expect(messages.company.operatedBy).toContain("{legalName}");
    expect(messages.company.operatedBy).toContain("{address}");
    expect(messages.company.operatedBy).toContain("{registrationNumber}");
  });

  it("never ships the canvas's bracket placeholders as copy", () => {
    expect(canvas).toContain("[COMPANY LEGAL NAME]");
    const catalogue = readFileSync(
      resolve(__dirname, "../../messages/en.json"),
      "utf8",
    );
    for (const placeholder of [
      "[COMPANY LEGAL NAME]",
      "[REGISTERED ADDRESS]",
      "[REGISTRATION NO]",
    ]) {
      expect(catalogue, placeholder).not.toContain(placeholder);
    }
  });

  it("accepts a VAT id as issued, and still parses with no representative or mailbox (AC-35, AC-11)", () => {
    expect(issuePaths({ ...COMPANY, vatId: "PL1234567890" })).toEqual([]);
    expect(issuePaths({ ...COMPANY, vatId: "ELX12345678" })).toEqual([]);
    expect(issuePaths(unregistered)).toEqual([]);
    expect(
      issuePaths({
        ...COMPANY,
        gdprRepresentatives: {
          eu: representative("PL"),
          uk: representative("GB"),
        },
      }),
    ).toEqual([]);
  });

  it.each([
    [
      "registered without registryName",
      { registryName: undefined },
      "registryName",
    ],
    ["registered without address", { address: undefined }, "address"],
    ["vatId empty", { vatId: "" }, "vatId"],
    ["vatId N/A", { vatId: "N/A" }, "vatId"],
    ["vatId an EIN", { vatId: "12-3456789" }, "vatId"],
    [
      "a US address without region",
      { address: { ...COMPANY.address, region: undefined } },
      "address.region",
    ],
    [
      "an EU representative outside the EU",
      { gdprRepresentatives: { eu: representative("US") } },
      "gdprRepresentatives.eu.address.countryIso2",
    ],
    [
      "a UK representative outside GB",
      { gdprRepresentatives: { uk: representative("IE") } },
      "gdprRepresentatives.uk.address.countryIso2",
    ],
    ["an address-like key outside `address`", { operatorAddress: "x" }, ""],
  ])("refuses %s, naming the field (AC-35, AC-11)", (_name, patch, path) => {
    const fixture = Object.fromEntries(
      Object.entries({ ...COMPANY, ...patch }).filter(
        ([, value]) => value !== undefined,
      ),
    );
    const paths = issuePaths(fixture);
    expect(paths.length).toBeGreaterThan(0);
    expect(paths).toContain(path);
  });

  it.each([
    ["vatId", { vatId: "PL1234567890" }],
    ["registrationNumber", { registrationNumber: "2026-002113883" }],
  ])("refuses `%s` while `registered` is false (AC-35)", (field, patch) => {
    const result = CompanySchema.safeParse({ ...unregistered, ...patch });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual([
      field,
    ]);
    expect(result.error?.issues[0]?.message).toMatch(
      /while `registered` is false/u,
    );
  });

  it("names ADR-0021 in its header and no OÜ, Estonia or 1 November (AC-40)", () => {
    const source = readFileSync(
      resolve(__dirname, "../../src/config/company.ts"),
      "utf8",
    );
    const header = source.slice(0, source.indexOf("import "));
    expect(header).toContain("ADR-0021");
    expect(source).not.toMatch(/OÜ|Estonia|1 Nov/u);
  });

  it("refuses a malformed phone, a stray field and an empty address line", () => {
    expect(
      CompanySchema.safeParse({
        ...COMPANY,
        contact: { ...COMPANY.contact, phoneE164: "0048 22 000 00 00" },
      }).success,
    ).toBe(false);
    expect(
      CompanySchema.safeParse({ ...COMPANY, contactEmail: "hello@example.com" })
        .success,
    ).toBe(false);
    expect(
      CompanySchema.safeParse({
        ...COMPANY,
        address: { ...COMPANY.address, lines: [] },
      }).success,
    ).toBe(false);
  });
});
