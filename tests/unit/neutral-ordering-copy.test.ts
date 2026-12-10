/**
 * **T-40 for N1–N7 and the unit half of T-47** (spec 004 §14 A23 clause 12, open item (vii),
 * AC-37's phrase bullet, AC-38; TASK-193).
 *
 * Founder, 2026-10-05: "approve the wording just no em dash". Nothing on the site may imply we
 * have no florists yet, so the seven strings below replace the "still choosing florists" wording,
 * and the "first florist" line in the notice bar is gone with its keys.
 *
 *  - **T-40.** Each N id's `en` value equals its approved text byte for byte. The implementer's
 *    commit shipped each `reviewed: false`, unattributed; the founder's own `record-approval-193.py`
 *    run (its own commit, never an agent's) attests exactly these values, so each now carries his
 *    record and the hash of the approved text. No N value in `en`, `en-gb`, `de` or `pl` carries an em dash (U+2014); the
 *    `de`/`pl` values are the drafts of the new English; `nav.utility.datesPending*` is in no
 *    catalogue and no meta sidecar.
 *  - **T-47 (unit).** Every `en`/`en-gb` catalogue value, seed copy record and corridor file is
 *    scanned for AC-37's four phrases, and the records that match equal the named exception list
 *    exactly: a match outside it is red, and so is an entry that no longer matches.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  PHRASE_EXCEPTIONS,
  catalogueCopy,
  corridorCopy,
  englishCopy,
  forbiddenPhrasesIn,
  phraseMatches,
  seedCopy,
} from "../support/forbidden-phrases.ts";
import { messageApproval, ledgerMeta } from "./support/approval.ts";

/** Spec 004 §14 A23 clause 12's table, verbatim. */
const APPROVED = {
  // N1 (`shop.root.demoNotice`) is deleted and exists in no catalogue (AC-38 as amended, spec 004
  // §14 A-orchestrator-2026-12-08b; TASK-536): it is in `REMOVED` below.
  N2: [
    "product.demo.body",
    "When ordering opens, this is the price you will pay. Nothing is added at a later step.",
  ],
  // N3 (`delivery.picker.unavailable`) names the country through its case key since spec 003
  // §14 A-orchestrator-2026-12-10c clause 3 (AC-56; TASK-632): its new English waits for the
  // founder in `REWORDED` below.
  N4: [
    "corridor.facts.delivering.none",
    "Not yet. This page will say so the day we start delivering in {country}.",
  ],
  N5: [
    "corridor.coverage.bodyNone",
    "We are not delivering in {country} yet, so this page lists no towns.",
  ],
  // N6 (`categoryHub.destinationPending`) left with its renderer: the products-first category hub
  // lists only the countries whose page exists, each a direct link (spec 008 §14
  // A-founder-2026-10-24a "Hubs"; TASK-388).
  N7: [
    "catalog.availability.noPartner",
    "We do not deliver to this destination yet.",
  ],
} as const;

/** An N id reworded after the founder's run: unreviewed and unattributed until he approves it. */
const REWORDED = {
  N3: [
    "delivery.picker.unavailable",
    "Delivery dates {inCountry} open when ordering does.",
  ],
} as const;

const REMOVED = [
  "nav.utility.datesPending",
  "nav.utility.datesPendingShort",
  "shop.root.demoNotice",
];
const EM_DASH = "—";

function readMessages(file: string): unknown {
  return JSON.parse(
    readFileSync(resolve(process.cwd(), "messages", file), "utf8"),
  ) as unknown;
}

/** The value at a dotted key, or `undefined`. */
function at(catalogue: unknown, key: string): unknown {
  let value: unknown = catalogue;
  for (const segment of key.split(".")) {
    if (typeof value !== "object" || value === null) return undefined;
    value = (value as Record<string, unknown>)[segment];
  }
  return value;
}

describe("T-40: the neutral copy batch N1–N7 (AC-38)", () => {
  const en = readMessages("en.json");
  const enMeta = ledgerMeta("en");

  for (const [id, [key, text]] of Object.entries(APPROVED)) {
    it(`${id} \`${key}\` is the approved English, byte for byte, attested by the founder's run`, () => {
      expect(at(en, key)).toBe(text);
      // The founder's record-approval run is the only attestation, and it is of this value.
      const approval = messageApproval("en", key);
      expect(approval.reviewed).toBe(true);
      expect(approval.reviewedBy).toMatch(
        /^founder, 2026-10-05: ran record-approval-193\.py /u,
      );
      expect(approval.reviewedAt).toBe("2026-10-05T06:22:50Z");
      expect(enMeta[key]?.sourceHash).toBe(
        createHash("sha256").update(text).digest("hex"),
      );
    });
  }

  it("N3 `delivery.picker.unavailable` reads its case key and waits for the founder (AC-56)", () => {
    const [key, text] = REWORDED.N3;
    expect(at(en, key)).toBe(text);
    const approval = messageApproval("en", key);
    expect(approval.reviewed).toBe(false);
    expect(approval.reviewedBy).toBeUndefined();
    expect(enMeta[key]?.sourceHash).toBe(
      createHash("sha256").update(text).digest("hex"),
    );
  });

  for (const locale of ["en", "en-gb", "de", "pl"] as const) {
    it(`no N value in \`${locale}\` carries an em dash`, () => {
      const catalogue = readMessages(`${locale}.json`);
      for (const [id, [key]] of Object.entries({ ...APPROVED, ...REWORDED })) {
        const value = at(catalogue, key);
        // `en-gb` inherits every N key; an override would have to obey the same rule.
        if (locale === "en-gb" && value === undefined) continue;
        expect(typeof value, `${locale} ${id}`).toBe("string");
        expect(String(value), `${locale} ${id}`).not.toContain(EM_DASH);
      }
    });
  }

  for (const locale of ["de", "pl"] as const) {
    it(`\`${locale}\` drafts N1–N7 from the new English, unreviewed`, () => {
      const catalogue = readMessages(`${locale}.json`);
      const meta = ledgerMeta(locale);
      for (const [id, [key, text]] of Object.entries({
        ...APPROVED,
        ...REWORDED,
      })) {
        // An agent-written draft of the new English (spec 003 §14 A15; TASK-185), not an echo;
        // its hash records the English it translates, and nobody has reviewed it.
        const value = at(catalogue, key);
        expect(typeof value, `${locale} ${id}`).toBe("string");
        expect(value, `${locale} ${id}`).not.toBe(text);
        expect(meta[key]?.source, `${locale} ${id}`).toBe("machine");
        expect(messageApproval(locale, key).reviewed, `${locale} ${id}`).toBe(
          false,
        );
        expect(meta[key]?.sourceHash, `${locale} ${id}`).toBe(
          createHash("sha256").update(text).digest("hex"),
        );
      }
    });
  }

  it("`nav.utility.datesPending`, `datesPendingShort` and N1 `shop.root.demoNotice` are in no catalogue and no sidecar", () => {
    for (const locale of ["en", "en-gb", "de", "pl"]) {
      const catalogue = readMessages(`${locale}.json`);
      const meta = ledgerMeta(locale) as Record<string, unknown>;
      for (const key of REMOVED) {
        expect(at(catalogue, key), `${locale} ${key}`).toBeUndefined();
        expect(Object.keys(meta), `${locale}.meta ${key}`).not.toContain(key);
      }
    }
  });
});

describe("T-47: AC-37's phrases in the English copy (unit)", () => {
  it("reads every source AC-37 names", () => {
    // A scan of nothing passes; these floors make an empty read red.
    expect(catalogueCopy().length).toBeGreaterThan(500);
    expect(seedCopy().length).toBeGreaterThan(100);
    expect(
      new Set(corridorCopy().map(({ id }) => id.split(" › ")[0])).size,
    ).toBe(14);
  });

  it("matches the phrases case-insensitively, across a line fold", () => {
    expect(forbiddenPhrasesIn("We are Still\n  Choosing florists")).toEqual([
      "still choosing",
      "choosing florists",
    ]);
    expect(forbiddenPhrasesIn("our FIRST FLORIST")).toEqual(["first florist"]);
    expect(forbiddenPhrasesIn("no florist has agreed")).toEqual(["no florist"]);
    expect(forbiddenPhrasesIn("Ordering opens soon.")).toEqual([]);
  });

  it("finds the four phrases only in the named exception list, and every entry still matches", () => {
    expect(phraseMatches(englishCopy())).toStrictEqual(
      [...PHRASE_EXCEPTIONS].sort(),
    );
  });

  it("`en/pl-guide.md`'s intro carries the founder's replacement sentence (2026-10-05, \"2–6 yes\")", () => {
    const intro = corridorCopy().filter(
      ({ id }) => id === "content/corridors/en/pl-guide.md › intro",
    );
    expect(intro).toHaveLength(1);
    expect(
      intro[0]?.text.split(
        "Ordering for Poland is not open yet, so this page makes no promise about when a bouquet would arrive.",
      ),
    ).toHaveLength(2);
  });

  it("open item (vii)'s list is empty: every entry left with its approved replacement (TASK-226)", () => {
    expect(PHRASE_EXCEPTIONS).toStrictEqual([]);
  });
});
