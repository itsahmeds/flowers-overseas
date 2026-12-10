/**
 * Company identity (spec 004 §2 "Everything data-gated is config", §5.1, §5.3 "Footer"; spec 041
 * §14 A-founder-2026-10-23; ADR-0021; `plan/07` §6; TASK-047, TASK-559).
 *
 * The operating company is **Flowers Overseas LLC**, registered with the Wyoming Secretary of
 * State (ADR-0021). Every public surface (the footer colophon, the about page's company block,
 * the `Organization` JSON-LD, the controller sentence and, once they exist, the imprint and the
 * privacy notice) reads this one object and repeats none of its facts as a literal.
 *
 * What the schema holds the founder to:
 *
 *  - `registered: true` requires `legalName`, `registryName`, `registrationNumber` and `address`,
 *    and `registered: false` allows none of them (nor a `vatId`), so the flag cannot lag the data
 *    in either direction (spec 004 AC-9).
 *  - `vatId` exists only where a number is issued: a VAT identification number as issued, never
 *    `""`, `"N/A"`, an EIN or a placeholder. A US LLC has none today, so the field is absent.
 *  - The address carries `region` wherever the country's row in `address-formats.ts` requires one
 *    (the `US` row does: `WY`).
 *  - No person's name is public (the founder, 2026-10-23: "dont add the name on our site bro"):
 *    `representative` is optional, absent from this committed file because the repository is
 *    public, and read by no public module. The EIN has no field here at all; it is the optional
 *    server env `COMPANY_US_EIN` (`src/lib/env.schema.ts`), which no view can reach.
 *  - `gdprRepresentatives` are the GDPR Art. 27 slots, absent until one is appointed.
 *  - `supportEmail` is the one support mailbox every surface prints (the imprint, the terms, the
 *    privacy notice, the help page, the florist portal): no second copy exists under `src/`, so a
 *    change of mailbox is a one-line edit here. The imprint, the terms and the privacy notice exist
 *    only while it is set (`isTraderIdentityComplete()`).
 *
 * The contact numbers are data, not copy: one WhatsApp-capable number, stored once (E.164 for
 * `tel:`/`wa.me` and the printed form), with the surrounding words as message keys (`company.*`).
 *
 * No database is read here and none may be (`pnpm check:no-db`, spec 004 AC-2).
 */
import { z } from "zod";

import { addressFormat } from "./address-formats.ts";
import { TRADING_NAME } from "./company.data.ts";
import { EEA_COUNTRIES } from "./risk.ts";

/** A dotted `company.*` message key. */
const MessageKeySchema = z
  .string()
  .regex(
    /^company\.[a-zA-Z0-9]+(?:\.[a-zA-Z0-9]+)*$/,
    "must be a dotted `company.*` message key",
  );

/** E.164: `+` and 8–15 digits (`plan/03` §8; the same shape spec 002 stores as `phone_e164`). */
const PhoneE164Schema = z
  .string()
  .regex(
    /^\+[1-9]\d{7,14}$/,
    "must be an E.164 phone number such as `+12135925150`",
  );

export const RegisteredAddressSchema = z
  .object({
    /** Street lines, as spec 002 §5.1 stores them (`lines text[]`). */
    lines: z.array(z.string().min(1)).min(1),
    postalCode: z.string().min(1),
    city: z.string().min(1),
    /** State, province or county, where the country's address format lists `region` (US `WY`). */
    region: z.string().min(1).optional(),
    countryIso2: z
      .string()
      .regex(
        /^[A-Z]{2}$/,
        "must be a two-letter uppercase ISO-3166-1 alpha-2 code",
      ),
  })
  .strict()
  .superRefine((address, ctx) => {
    // Data, not a country switch: the country's own row says whether a region is required.
    if (
      address.region === undefined &&
      addressFormat(address.countryIso2).required.includes("region")
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["region"],
        message: `a \`${address.countryIso2}\` address requires \`region\` (src/config/address-formats.ts)`,
      });
    }
  });

export type RegisteredAddress = z.infer<typeof RegisteredAddressSchema>;

/** The EEA states outside the EU: Iceland, Liechtenstein, Norway. */
const EEA_ONLY: readonly string[] = ["IS", "LI", "NO"];

/**
 * EU member states, ISO 3166-1 alpha-2: where an Art. 27 EU representative may be established
 * (GDPR Art. 27(3)). Read from the one legal list of EEA states (`risk.ts`), so no state code is
 * written twice under `src/` (spec 004 AC-73).
 */
export const EU_MEMBER_STATES = EEA_COUNTRIES.filter(
  (code) => !EEA_ONLY.includes(code),
);

/**
 * The prefixes a VAT identification number is issued under: each member state's ISO code except
 * Greece, which uses `EL`, plus `XI` (Northern Ireland) and `GB`.
 */
const VAT_PREFIXES = [
  ...EU_MEMBER_STATES.filter((code) => code !== "GR"),
  "EL",
  "XI",
  "GB",
];

/** A VAT identification number as issued: a prefix, then 2 to 13 letters or digits. */
const VatIdSchema = z
  .string()
  .regex(
    new RegExp(`^(?:${VAT_PREFIXES.join("|")})[A-Z0-9]{2,13}$`, "u"),
    "must be a VAT identification number as issued (country prefix, then 2 to 13 letters or digits); leave the field out when none is issued",
  );

/** One GDPR Art. 27 representative (spec 041 §14 A-founder-2026-10-23 clause 5). */
const GdprRepresentativeSchema = z
  .object({
    /** The appointed representative, usually a service company. Published because Art. 13(1)(a) asks. */
    name: z.string().min(1),
    address: RegisteredAddressSchema,
    email: z.email(),
    /** ISO date of the written designation. */
    appointedOn: z.iso.date(),
  })
  .strict();

export type GdprRepresentative = z.infer<typeof GdprRepresentativeSchema>;

const GdprRepresentativesSchema = z
  .object({
    eu: GdprRepresentativeSchema.refine(
      (entry) =>
        (EU_MEMBER_STATES as readonly string[]).includes(
          entry.address.countryIso2,
        ),
      {
        path: ["address", "countryIso2"],
        message:
          "the EU representative must be established in an EU member state",
      },
    ).optional(),
    uk: GdprRepresentativeSchema.refine(
      (entry) => entry.address.countryIso2 === "GB",
      {
        path: ["address", "countryIso2"],
        message:
          "the UK representative must be established in the United Kingdom (`GB`)",
      },
    ).optional(),
  })
  .strict();

export const CompanyContactSchema = z
  .object({
    /** For `tel:` and `wa.me` targets. */
    phoneE164: PhoneE164Schema,
    /** The founder's printed form of the same number, exactly as the canvas prints it. */
    phoneDisplay: z.string().min(1),
    /** Both channels reach the same number (`plan/13`, design round 6). */
    whatsapp: z.boolean(),
    /** "Help & WhatsApp" — the channel label. */
    labelKey: MessageKeySchema,
    /** "Message us on WhatsApp. We reply the same day." — localised prose, so a message key. */
    hoursKey: MessageKeySchema,
  })
  .strict();

export type CompanyContact = z.infer<typeof CompanyContactSchema>;

/**
 * The help channel's one link target (spec 041 §14 A-founder-2026-10-14d clause 3, AC-34): every
 * control labelled "Help & WhatsApp" opens `https://wa.me/` plus the E.164 number without its
 * `+`. No `text` parameter and no other query (a prefilled message would put words in the buyer's
 * mouth and could carry PII into a URL), and never `tel:`: WhatsApp is the founder's only support
 * line.
 */
export function whatsappHref(
  contact: Pick<CompanyContact, "phoneE164">,
): string {
  return `https://wa.me/${contact.phoneE164.slice(1)}`;
}

export const CompanySchema = z
  .object({
    /** The brand the buyer transacts with. A proper noun: never translated, never a message. */
    tradingName: z.string().min(1),
    /** Is there a registered legal entity? It gates every registry field below. */
    registered: z.boolean(),
    /** Registered legal name, carrying its legal form (`Flowers Overseas LLC`). */
    legalName: z.string().min(1).optional(),
    /** The register the number is held in (`Wyoming Secretary of State`). */
    registryName: z.string().min(1).optional(),
    /** Company registration number, as issued. */
    registrationNumber: z.string().min(1).optional(),
    /** VAT identification number, only where one is issued (never a placeholder). */
    vatId: VatIdSchema.optional(),
    address: RegisteredAddressSchema.optional(),
    contact: CompanyContactSchema,
    /**
     * The person who runs the company, kept for internal records only (spec 041 §14
     * A-founder-2026-10-23 clause 4; the founder, 2026-10-23: "dont add the name on our site
     * bro"). Optional, absent from the committed file because the repository is public, and read
     * by no public module: no page, banner, notice, schema node or imprint prints a person's name.
     */
    representative: z
      .object({ name: z.string().min(1) })
      .strict()
      .optional(),
    /**
     * The support mailbox (spec 041 §13 Q2, Q-23a): optional in every state. Until it exists, the
     * imprint, the terms and the privacy notice do not (`isTraderIdentityComplete()`).
     */
    supportEmail: z.email().optional(),
    /** GDPR Art. 27 representatives, each present only once appointed (clause 5). */
    gdprRepresentatives: GdprRepresentativesSchema.optional(),
    /** The relay sentence the colophon opens with. */
    descriptionKey: MessageKeySchema,
    /** `Operated by {legalName}, {address}, {registrationNumber}.`: rendered only when registered. */
    operatedByKey: MessageKeySchema,
  })
  .strict()
  .superRefine((company, ctx) => {
    const required = [
      "legalName",
      "registryName",
      "registrationNumber",
      "address",
    ] as const;
    if (company.registered) {
      for (const field of required) {
        if (company[field] === undefined) {
          ctx.addIssue({
            code: "custom",
            path: [field],
            message: `\`registered: true\` requires \`${field}\`: a company identity line missing its registry or address is either incomplete disclosure or an invented fact (spec 004 AC-9, plan/07 §6)`,
          });
        }
      }
      return;
    }
    // The other direction, so the flag cannot lag the data either: a registry number present
    // while `registered` is false would be rendered by nothing and audited by nobody.
    for (const field of [...required, "vatId"] as const) {
      if (company[field] !== undefined) {
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: `\`${field}\` is set while \`registered\` is false: flip \`registered\` in the same edit, or the footer withholds a fact it has`,
        });
      }
    }
  });

export type Company = z.infer<typeof CompanySchema>;

/**
 * The committed identity (spec 041 §14 A-founder-2026-10-23 "Facts entered"; ADR-0021): the
 * Wyoming Secretary of State's Certificate of Organization. `supportEmail` is the founder's
 * 2026-12-10 answer (TASK-624, finding DEC-2): the current mailbox, to be replaced by the
 * `support@` one later, on this one line. No `vatId` (none is issued), no `representative` and no
 * `gdprRepresentatives` (none appointed).
 */
const company = {
  // From the import-free data module, because the two 500 boundaries print the wordmark and may
  // not reach zod to get it (`./company.data.ts`; spec 004 §14 A1, TASK-055).
  tradingName: TRADING_NAME,
  registered: true,
  legalName: "Flowers Overseas LLC",
  registryName: "Wyoming Secretary of State",
  registrationNumber: "2026-002113883",
  address: {
    lines: ["30 N Gould St Ste R"],
    city: "Sheridan",
    region: "WY",
    postalCode: "82801",
    countryIso2: "US",
  },
  contact: {
    phoneE164: "+12135925150",
    phoneDisplay: "+1 (213) 592-5150",
    whatsapp: true,
    labelKey: "company.support.label",
    hoursKey: "company.support.hours",
  },
  supportEmail: "adam@flowersoverseas.com",
  descriptionKey: "company.description",
  operatedByKey: "company.operatedBy",
} as const;

/** Parsed at module load: an inconsistent identity throws on first import, not at request time. */
export const COMPANY: Company = CompanySchema.parse(company);

/**
 * **The** predicate over `registered` (spec 004 §5.1: one predicate per flag). `SiteFooter` asks
 * this before it renders a single registry clause.
 */
export function isCompanyRegistered(): boolean {
  return COMPANY.registered;
}

/**
 * May the imprint, the terms and the privacy notice exist (spec 041 §2 "Three pages wait for the
 * company", AC-2; §14 A-founder-2026-10-23 clause 1)? Only once the company is registered **and**
 * has a support mailbox: an imprint or a trader identity without an email address is incomplete
 * (DDG §5(1) no. 2; CRD Art. 6(1)(c)). Derived from `registered`, never a second flag. True on
 * the committed identity since TASK-624 set `supportEmail`.
 */
export function isTraderIdentityComplete(company: Company = COMPANY): boolean {
  return company.registered && company.supportEmail !== undefined;
}

/**
 * The name the controller sentence prints (`company.controller`, spec 041 AC-29): the company's
 * legal name once it is registered, its trading name before. Never a person: the site names no
 * one (spec 041 §14 A-founder-2026-10-23 clause 4). One rule for the cookie notice and the
 * consent settings panel, so the two cannot name two different controllers.
 */
export function controllerName(company: Company = COMPANY): string {
  return company.registered && company.legalName !== undefined
    ? company.legalName
    : company.tradingName;
}

/**
 * `complaintWindowHours` (spec 018 §13 Q1, spec 022a §2 "The close"): how long after the
 * delivery photo a buyer may still say "not what I ordered", and so how long an order waits in
 * `photo_uploaded` before the close sweep closes it. **Absolute hours**, never calendar days: 72
 * hours after a photo taken the day before a clock change is still 72 × 3600 seconds later. One
 * number, so the tracking page, the guarantee page and the closing job cannot disagree.
 */
export const COMPLAINT_WINDOW_HOURS = 72;
