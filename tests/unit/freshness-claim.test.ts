/**
 * The fresh-flower promise, never a number of days (spec 009 §14 A11; spec 041 AC-16's three-key
 * half; TASK-172).
 *
 * Two halves:
 *
 *  1. **The scan's own fixture case.** A11's pass and fail sentences, every spelled-out number
 *     `one`…`thirty`, `ein`…`dreißig`, `jeden`…`trzydzieści`, every day, week and freshness word,
 *     and the three-word window on both sides. Then every single-branch deletion of the scan's two
 *     patterns (`branchDeletions`) must let at least one must-fail sentence through: a term
 *     deleted from the scan turns this case red.
 *  2. **The message and content scan, four locales.** Every guarantee-related value (the three
 *     keys A11 names, the PDP guarantee key, any key whose path names a guarantee, a freshness
 *     claim or a promise, every `infoPages.*` value), every FAQ value (`faq.*`, spec 009
 *     A-orchestrator-2026-12-09d), and every `content/pages/<locale>/guarantee.md` and `help.md`
 *     contains no "7-day", no freshness claim and no ICU argument naming days. The same scan run
 *     over the catalogue with "7-day", `{days}` or `{freshnessDays}` restored in any of the named
 *     keys, in any locale, reports it.
 *  3. **The catalogue copy and message scan (TASK-374).** No seed copy row (every locale, every
 *     entity, every text field), no seed snapshot value and no message value in any catalogue
 *     under `messages/` states a number of days or weeks of freshness ("carnations often last two
 *     weeks in water"). Product copy renders on indexable product pages, so spec 009 §14 A11's
 *     "never a number of days" reaches it too. Putting the withdrawn sentence back into a copy of
 *     the real dataset turns the reader red.
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  DAY_ARGUMENT,
  CATALOGUE_FRESHNESS_TERMS,
  FRESHNESS_TERMS,
  FRESHNESS_WINDOW,
  type FreshnessTerms,
  GUARANTEE_TERMS,
  SEVEN_DAY,
  freshnessClaims,
  guaranteeDayClaims,
  guaranteeTextViolations,
} from "../../src/config/freshness-claim.ts";
import { resolveCatalogue } from "../../src/modules/i18n/messages.ts";
import { branchDeletions } from "./support/regex-branches.ts";

const repoRoot = resolve(import.meta.dirname, "../..");
const LOCALES = ["en", "en-gb", "de", "pl"] as const;

/* -------------------------------------------------------------------------- */
/* 1. The scan's own fixture case                                              */
/* -------------------------------------------------------------------------- */

/** A11 and T-16, word for word: these pass. */
const MUST_PASS = [
  "14-day right to cancel",
  "14 days to change your mind",
  "14 Tage",
  "14 dni",
  "fresh flowers are one of them",
  "we do not promise a number of days",
  "Fresh flowers are an exception to the usual 14-day right to cancel",
  // The shipped promise and its 72-hour window.
  "Fresh-flower promise",
  "If your flowers don't arrive fresh and in good condition, send us a photo within 72 hours of delivery and we'll replace them or refund you in full.",
  "Frische-Versprechen",
  "Obietnica świeżych kwiatów",
  // A day claim and a freshness word in different sentences.
  "Fresh flowers, hand-made. Delivered in 2 days.",
] as const;

/** A11 and T-16, word for word: these fail. */
const SPEC_MUST_FAIL = [
  "fresh for 7 days",
  "7-day freshness",
  "7 Tage frisch",
  "świeże przez 7 dni",
  "lasts a week",
  "fresh for {days} days",
] as const;

/** `one`…`thirty`, written out here, not read from the module. */
const EN_SPELLED = [
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
  "twenty",
  "twenty-one",
  "twenty-two",
  "twenty-three",
  "twenty-four",
  "twenty-five",
  "twenty-six",
  "twenty-seven",
  "twenty-eight",
  "twenty-nine",
  "thirty",
];
const DE_UNITS = [
  "ein",
  "zwei",
  "drei",
  "vier",
  "fünf",
  "sechs",
  "sieben",
  "acht",
  "neun",
];
const DE_SPELLED = [
  ...DE_UNITS,
  "zehn",
  "elf",
  "zwölf",
  "dreizehn",
  "vierzehn",
  "fünfzehn",
  "sechzehn",
  "siebzehn",
  "achtzehn",
  "neunzehn",
  "zwanzig",
  ...DE_UNITS.map((unit) => `${unit}undzwanzig`),
  "dreißig",
];
const PL_SPELLED = [
  "jeden",
  "dwa",
  "trzy",
  "cztery",
  "pięć",
  "sześć",
  "siedem",
  "osiem",
  "dziewięć",
  "dziesięć",
  "jedenaście",
  "dwanaście",
  "trzynaście",
  "czternaście",
  "piętnaście",
  "szesnaście",
  "siedemnaście",
  "osiemnaście",
  "dziewiętnaście",
  "dwadzieścia",
  "dwadzieścia siedem",
  "trzydzieści",
];
/** Polish combining forms, as in "siedmiodniowa" (a seven-day …). */
const PL_COMBINING = [
  "jedno",
  "dwu",
  "trzy",
  "cztero",
  "pięcio",
  "sześcio",
  "siedmio",
  "ośmio",
  "dziewięcio",
  "dziesięcio",
  "czternasto",
  "trzydziesto",
];

/** Every day, week and freshness word, and the joins, each in a sentence that must fail. */
const TERM_MUST_FAIL = [
  // Day words.
  "fresh for 1 day",
  "fresh for 7 days",
  "1 Tag frisch",
  "einen Tag frisch",
  "7 Tage frisch",
  "nach 7 Tagen noch frisch",
  "7-tägige Frische-Garantie",
  "siebentägige Frische",
  "świeże przez 1 dzień",
  "świeże przez 7 dni",
  "7-dniowa gwarancja świeżości",
  // Week words, on their own and in compounds.
  "lasts a week",
  "fresh for two weeks",
  "eine Woche frisch",
  "zwei Wochen frisch",
  "zweiwöchige Frische",
  "tydzień świeżości",
  "świeże przez dwa tygodnie",
  "świeże przez pięć tygodni",
  "dwutygodniowa świeżość",
  // Freshness words, each beside a day claim.
  "freshness for 7 days",
  "last 7 days",
  "lasts 7 days",
  "long-lasting for 7 days",
  "7 Tage Frische",
  "hält 7 Tage",
  "halten 7 Tage",
  "haltbar 7 Tage",
  "Haltbarkeit 7 Tage",
  "świeżość przez 7 dni",
  "trwałość 7 dni",
  "wytrzymają 7 dni",
  // Joins: a hyphen, a space, a no-break space, nothing.
  "7 Tage frisch",
  "7days fresh",
  "fresh for seven-day",
  // ICU arguments naming days.
  "fresh for {freshnessDays}",
  "{days, plural, one {# day} other {# days}} of freshness",
  // The window on both sides: three words between them still fail.
  "fresh for at least 7 days",
  "7 days and still fresh",
] as const;

/**
 * The breaker's and reviewer's round-1 sentences (PR 265): ICU arguments of any name, digits in
 * any script, format characters, every dash, decomposed and case-folded letters, and a word or a
 * `+` between the number and the day word. Each passed the scan on `e6a4fa76`.
 */
const ROUND_1_MUST_FAIL = [
  // An ICU argument of any name, and a plural's `#`.
  "Fresh for {count} days.",
  "Stays fresh for {n, number} days after delivery.",
  "Fresh for {n, plural, one {# day} other {# days}}.",
  "{n, plural, other {fresh for # days}}",
  "fresh for {tage}",
  "świeże przez {dni}",
  // Digits in any script.
  "fresh for \u0667 days",
  "fresh for \u096d days",
  "fresh for \uff17 days",
  "Frisch für \u0667 Tage.",
  // Format characters and entities between the number and the day word.
  "Fresh for 7\u200bdays.",
  "Fresh for 7\u2060days.",
  "fresh for 7\u00addays",
  "fresh for 7&nbsp;days",
  "fresh for 7&#160;days",
  // Every dash, spaced or not.
  "fresh for 7\u2011days",
  "7\u2012days fresh",
  "7\u2014day freshness",
  "7 \u2013 day freshness",
  "7\u2015day freshness",
  "7\u2212days fresh",
  // Decomposed and case-folded letters.
  "świeże przez 7 dni".normalize("NFD"),
  "Siebentägige Frische".normalize("NFD"),
  "DREISSIG TAGE FRISCH",
  "dreissig Tage frisch",
  "DREI\u1e9eIG TAGE FRISCH",
  "FRESH FOR SEVEN DAYS",
  // A word or a `+` between the number and the day word.
  "Fresh for 7 full days.",
  "7 volle Tage frisch",
  "fresh for 7+ days",
  "fresh for seven long days",
  "fresh for 7 business days",
  "7\u00bd days fresh",
] as const;

/**
 * The breaker's round-2 sentences (PR 265, `08c39016`): a day word before its number, HTML
 * entities, markdown underscores, two words between number and day word, a keycap digit and
 * Cyrillic look-alikes.
 */
const ROUND_2_MUST_FAIL = [
  // A label's day word before its number (the reverse day count).
  "Fresh days: 5",
  "fresh day: 1",
  "Fresh days: about 5",
  "Frisch, Tag: 1",
  "Frische (Tage): 5",
  "Frische in Tagen: 5",
  "Świeżość, dzień: 1",
  "Świeżość (dni): 5",
  "Fresh days: {count}",
  "{n, plural, other {fresh days: #}}",
  // HTML entities, named and numeric.
  "fresh for 7&ndash;days",
  "fresh for 7&#8209;days",
  "fresh for 7&shy;days",
  "fresh for &#53; days",
  "h&auml;lt 7 Tage",
  "&#347;wie&#380;e przez 7 dni",
  // Markdown emphasis.
  "_Fresh_ for 7 days",
  "__Fresh__ for 7 days",
  "fresh for _7_ days",
  "fresh for __7__ days",
  "*Fresh* for 7 days",
  "**Fresh** for **7** days",
  // Two words between the number and the day word.
  "Fresh for 5 or more days",
  "fresh for seven or more days",
  "5 oder mehr Tage frisch",
  // A keycap digit and Cyrillic look-alikes.
  "fresh for 5\ufe0f\u20e3 days",
  "fresh for 7 d\u0430ys",
  "fr\u0435sh for 7 days",
] as const;

/**
 * T-42 (spec 009 A-orchestrator-2026-12-09d): PR 265's four phrasings outside A11's lists, the
 * amendment's `de` and `pl` cases, and one sentence per further new term, so deleting any one of
 * them from the lists lets a sentence through.
 */
const AMENDMENT_MUST_FAIL = [
  "stays fresh for a fortnight",
  "keeps for 7 days",
  "7 days of vase life",
  "blooms for 7 days",
  "7 Tage Vasenleben",
  "kwitnie 7 dni",
  "bl\u00fchen 7 Tage",
  "bl\u00fcht zwei Wochen",
  "kwitn\u0105 dwa tygodnie",
] as const;

/** T-42: a new word alone is never a claim (A-orchestrator-2026-12-09d, ruling 2). */
const AMENDMENT_MUST_PASS = [
  "closed for a fortnight",
  "the date {country} keeps for it",
  "We answer 7 days a week",
  "we keep them for 12 months",
] as const;

const MUST_FAIL: readonly string[] = [
  ...SPEC_MUST_FAIL,
  ...TERM_MUST_FAIL,
  ...ROUND_1_MUST_FAIL,
  ...ROUND_2_MUST_FAIL,
  ...AMENDMENT_MUST_FAIL,
  ...EN_SPELLED.map((n) => `fresh for ${n} days`),
  ...DE_SPELLED.map((n) => `${n} Tage frisch`),
  ...PL_SPELLED.map((n) => `świeże przez ${n} dni`),
  ...PL_COMBINING.map((n) => `${n}dniowa świeżość`),
];

describe("A11: the freshness-claim scan's own fixture case", () => {
  it("passes A11's statutory and promise sentences", () => {
    for (const sentence of MUST_PASS) {
      expect(freshnessClaims(sentence), sentence).toEqual([]);
    }
  });

  it("T-42: passes a fortnight, keep or bloom that no day count and freshness word meet beside", () => {
    for (const sentence of AMENDMENT_MUST_PASS) {
      expect(freshnessClaims(sentence), sentence).toEqual([]);
    }
  });

  it("T-42: fails the reviewer's four phrasings and the new de and pl terms", () => {
    for (const sentence of AMENDMENT_MUST_FAIL) {
      expect(freshnessClaims(sentence).length, sentence).toBeGreaterThan(0);
    }
  });

  it("fails A11's six sentences, every spelled-out number to thirty and every term", () => {
    for (const sentence of MUST_FAIL) {
      expect(freshnessClaims(sentence).length, sentence).toBeGreaterThan(0);
    }
  });

  it(`allows at most ${String(FRESHNESS_WINDOW)} words between the claim and the freshness word, in either order`, () => {
    expect(FRESHNESS_WINDOW).toBe(3);
    expect(freshnessClaims("fresh one two three 7 days")).toHaveLength(1);
    expect(freshnessClaims("7 days one two three fresh")).toHaveLength(1);
    expect(freshnessClaims("fresh one two three four 7 days")).toEqual([]);
    expect(freshnessClaims("7 days one two three four fresh")).toEqual([]);
  });

  it("reads one sentence at a time, with markup stripped", () => {
    expect(freshnessClaims("Always fresh. 7 days a week we answer.")).toEqual(
      [],
    );
    expect(freshnessClaims("<b>7-day</b> freshness")).toHaveLength(1);
    expect(freshnessClaims("**Fresh** for 7 days.")).toHaveLength(1);
  });

  it("reports the claim, the freshness word and the sentence", () => {
    expect(freshnessClaims("Our bouquets stay fresh for 7 days.")).toEqual([
      {
        claim: "7 days",
        freshness: "fresh",
        // The sentence as the scan read it: normalised and lower-cased.
        sentence: "our bouquets stay fresh for 7 days.",
      },
    ]);
  });

  it("fails every round-1 dodge: any ICU argument, any digit, format characters, any dash, NFD, \u00df, a word between", () => {
    for (const sentence of ROUND_1_MUST_FAIL) {
      expect(freshnessClaims(sentence).length, sentence).toBeGreaterThan(0);
    }
  });

  it("fails every round-2 dodge: a day word before its number, entities, markdown, two words, keycaps, look-alikes", () => {
    for (const sentence of ROUND_2_MUST_FAIL) {
      expect(freshnessClaims(sentence).length, sentence).toBeGreaterThan(0);
    }
  });

  it("reads the statutory 14-day cancellation right as a right, not a freshness claim (TASK-333)", () => {
    // Spec 010's lawyer-gated sentence, printed in B1's "Your order terms" (spec 016 §5.2).
    for (const text of [
      "You can cancel for free until we start preparing your order. Flowers are fresh, so the 14-day cancellation right does not apply after that.",
      "Flowers are fresh, so the 14-day right to cancel does not apply.",
      "Fresh flowers fall outside the 14 day right of withdrawal.",
    ]) {
      expect(freshnessClaims(text), text).toEqual([]);
    }
    // Only the right, named as such: a number of days beside "fresh" is still a claim.
    for (const text of [
      "Flowers stay fresh for 14 days.",
      "Fresh for 14 days, cancellation right included.",
      "14-day freshness, or your money back.",
      "Fresh, so the 15-day cancellation right does not apply.",
    ]) {
      expect(freshnessClaims(text).length, text).toBeGreaterThan(0);
    }
  });

  it('exempts a look-back window, "the last N days/weeks", only with no freshness word near it (TASK-522)', () => {
    for (const text of [
      "Lowest price in the last 30 days",
      "Nothing paid in the last 8 weeks.",
      "Decided in the last 7 days (3)",
    ]) {
      expect(freshnessClaims(text), text).toEqual([]);
    }
    for (const text of [
      "Flowers that last 7 days.",
      "Fresh in the last 7 days.",
      "They last 7 days.",
    ]) {
      expect(freshnessClaims(text).length, text).toBeGreaterThan(0);
    }
  });

  it('exempts "N days a week" in all four locales, only with no freshness or guarantee word near it', () => {
    for (const text of [
      "We answer 7 days a week.",
      "We answer seven days a week.",
      "We answer 7 days per week.",
      "Always fresh. We answer 7 days a week.",
      "We answer 7 days a week. Fresh flowers, always.",
      "Wir antworten 7 Tage die Woche.",
      "Wir sind 7 Tage pro Woche erreichbar.",
      "Odpowiadamy 7 dni w tygodniu.",
      "Odpowiadamy siedem dni w tygodniu.",
    ]) {
      expect(guaranteeTextViolations(text), text).toEqual([]);
    }
    for (const text of [
      "Fresh for 7 days.",
      "We answer within 7 days.",
      "Fresh for 7 days, a week of joy.",
      "7 Tage frisch, die Woche lang.",
      "Świeże przez 7 dni.",
      // The exemption is not a way round the scan (scoped review, PR 265 head `0b15b9a3`): a
      // freshness or guarantee word within three words keeps the phrase in.
      "Fresh for 7 days a week",
      "Stays fresh 7 days a week",
      "Lasts 7 days a week",
      "7 days a week fresh",
      "Fresh flowers, 7 days a week.",
      "Guaranteed 7 days a week",
      "Frisch 7 Tage die Woche",
      "Hält 7 Tage pro Woche",
      "7 Tage die Woche frisch",
      "Frische Blumen, 7 Tage pro Woche.",
      "Garantie: 7 Tage in der Woche",
      "Świeże 7 dni w tygodniu",
      "Świeże kwiaty, siedem dni w tygodniu.",
      "7 dni w tygodniu świeże",
      "Gwarancja 7 dni w tygodniu",
    ]) {
      expect(guaranteeTextViolations(text).length, text).toBeGreaterThan(0);
    }
  });

  it("goes red when any single term is deleted from either pattern", () => {
    const survivors: string[] = [];
    for (const key of ["dayClaim", "freshness"] as const) {
      const deletions = branchDeletions(FRESHNESS_TERMS[key]);
      expect(deletions.length, key).toBeGreaterThan(5);
      for (const { branch, mutant } of deletions) {
        const terms: FreshnessTerms = { ...FRESHNESS_TERMS, [key]: mutant };
        const caught = MUST_FAIL.some(
          (sentence) => freshnessClaims(sentence, terms).length === 0,
        );
        if (!caught) survivors.push(`${key}: ${branch}`);
      }
    }
    expect(survivors).toStrictEqual([]);
  });

  it("finds an ICU argument naming days, alone", () => {
    for (const value of [
      "{days}",
      "{freshnessDays}",
      "{ days, plural, other {#} }",
    ]) {
      expect(DAY_ARGUMENT.test(value), value).toBe(true);
    }
    for (const value of ["{country}", "{hours}", "72 hours"]) {
      expect(DAY_ARGUMENT.test(value), value).toBe(false);
    }
  });
});

/** Each guarantee word beside a day count, and the retired string in every hyphen and locale. */
const GUARANTEE_MUST_FAIL = [
  "7 day guarantee",
  "7\u2011day guarantee",
  "Seven-day guarantee",
  "a guaranteed 7 days",
  "7-Tage-Garantie",
  "Garantie für 7 Tage",
  "7-dniowa gwarancja",
  "Gwarancja 7 dni",
  "our 7-day promise",
  "Unser 7-Tage-Versprechen",
  "obietnica 7 dni",
] as const;

describe("A11: one guarantee value, all four checks (guaranteeTextViolations)", () => {
  it("passes the shipped promise in every language", () => {
    for (const text of [
      ...MUST_PASS,
      "If your flowers don't arrive fresh and in good condition, send us a photo within 72 hours of delivery and we'll replace them or refund you in full.",
      "We redeliver or refund, your choice.",
      "The guarantee",
    ]) {
      expect(guaranteeTextViolations(text), text).toEqual([]);
    }
  });

  it("each check fires on the value only it reads, so deleting any one turns this red", () => {
    const checks = (text: string): readonly string[] =>
      [...new Set(guaranteeTextViolations(text).map((v) => v.check))].sort();
    // The retired "7-day" with no freshness or guarantee word beside it.
    expect(checks("Your 7-day plan.")).toEqual(["sevenDay"]);
    expect(checks("Your 7\u2011day plan.")).toEqual(["sevenDay"]);
    // `{days}` in a value with no freshness word, no guarantee word and no day word after it.
    expect(checks("Delivered within {days}.")).toEqual(["dayArgument"]);
    // A freshness claim with no 7 and no guarantee word.
    expect(checks("Fresh for 5 days.")).toEqual(["freshnessClaim"]);
    // A day count beside a guarantee word, with no 7 and no freshness word.
    expect(checks("5-Tage-Garantie")).toEqual(["guaranteeDays"]);
  });

  it("catches a day count beside every guarantee word, in every locale", () => {
    for (const text of GUARANTEE_MUST_FAIL) {
      expect(guaranteeTextViolations(text).length, text).toBeGreaterThan(0);
      expect(
        guaranteeDayClaims(text).length + (SEVEN_DAY.test(text) ? 1 : 0),
        text,
      ).toBeGreaterThan(0);
    }
  });

  it("goes red when any single guarantee word is deleted", () => {
    const survivors = branchDeletions(GUARANTEE_TERMS)
      .filter(({ mutant }) =>
        GUARANTEE_MUST_FAIL.every(
          (text) => guaranteeDayClaims(text, mutant).length > 0,
        ),
      )
      .map(({ branch }) => branch);
    expect(survivors).toStrictEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. The message and content scan, four locales                               */
/* -------------------------------------------------------------------------- */

/** The keys A11 names, and the PDP's guarantee key (TASK-179). */
const NAMED_KEYS = [
  "nav.utility.guarantee",
  "trust.guarantee.name",
  "product.trust.freshness.title",
  "product.trust.freshness.body",
] as const;

/** A key is guarantee-related when a path segment names a guarantee, freshness or a promise. */
const GUARANTEE_SEGMENT = /guarantee|fresh|promise/iu;

function leaves(
  value: unknown,
  path: readonly string[] = [],
): readonly (readonly [string, string])[] {
  if (typeof value === "string") return [[path.join("."), value]];
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, child]) =>
    leaves(child, [...path, key]),
  );
}

/** The guarantee scope: every `infoPages.*` value and every guarantee-related key. */
const inGuaranteeScope = (key: string): boolean =>
  key.startsWith("infoPages.") ||
  key.split(".").some((segment) => GUARANTEE_SEGMENT.test(segment));

/** The FAQ scope (A-orchestrator-2026-12-09d, ruling 3): every `faq.*` value. */
const inFaqScope = (key: string): boolean => key.startsWith("faq.");

/** Every value the scan reads: the guarantee scope and the FAQ scope. */
function scopeValues(
  catalogue: Record<string, unknown>,
): readonly (readonly [string, string])[] {
  return leaves(catalogue).filter(
    ([key]) => inGuaranteeScope(key) || inFaqScope(key),
  );
}

/** What A11 forbids in one guarantee value, as readable reasons (`guaranteeTextViolations`). */
function violations(text: string): readonly string[] {
  return guaranteeTextViolations(text).map((v) => `${v.check}: ${v.detail}`);
}

function catalogueViolations(
  catalogue: Record<string, unknown>,
): readonly string[] {
  return scopeValues(catalogue).flatMap(([key, text]) =>
    violations(text).map((reason) => `${key}: ${reason}`),
  );
}

function withValue(
  catalogue: Record<string, unknown>,
  key: string,
  value: string,
): Record<string, unknown> {
  const copy = structuredClone(catalogue);
  const path = key.split(".");
  let node = copy;
  for (const segment of path.slice(0, -1)) {
    node = node[segment] as Record<string, unknown>;
  }
  node[path.at(-1) ?? ""] = value;
  return copy;
}

/** The content pages the scan reads: the guarantee page and the help page's questions (spec 041). */
const SCOPE_PAGES = ["guarantee.md", "help.md"] as const;

/** `content/pages/<locale>/{guarantee,help}.md` under `root`, for every locale that has one. */
function scopeContent(
  root: string = repoRoot,
): readonly (readonly [string, string])[] {
  const pages = join(root, "content/pages");
  if (!existsSync(pages)) return [];
  return readdirSync(pages, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) =>
      SCOPE_PAGES.map((page) => join(pages, entry.name, page)),
    )
    .filter((file) => existsSync(file))
    .map((file) => [file, readFileSync(file, "utf8")] as const);
}

describe("A11: the readers read what they claim to (positive controls)", () => {
  it("selects every infoPages.* value, every key with a guarantee, fresh or promise segment and every faq.* value, and nothing else", () => {
    // The shipped catalogues have no `infoPages` key and no `promise` segment yet (TASK-182 adds
    // them), so the selector is proven on a catalogue built for it.
    const catalogue = {
      infoPages: { howItWorks: { body: "Fresh for 7 days." } },
      help: { promise: "Guaranteed for 7 days." },
      trust: { guarantee: { name: "7-day guarantee" } },
      product: { trust: { freshness: { title: "Fresh for {days} days" } } },
      faq: { photo: { answer: "They stay fresh for 7 days." } },
      checkout: { action: { pay: "Pay" } },
    };
    const read = [
      "infoPages.howItWorks.body",
      "help.promise",
      "trust.guarantee.name",
      "product.trust.freshness.title",
      "faq.photo.answer",
    ];
    expect(scopeValues(catalogue).map(([key]) => key)).toStrictEqual(read);
    expect(
      catalogueViolations(catalogue).map((line) => line.split(":")[0]),
    ).toEqual(expect.arrayContaining(read));
  });

  it("reads content/pages/<locale>/guarantee.md and help.md and nothing else under content/pages", () => {
    const root = mkdtempSync(join(tmpdir(), "fo-freshness-"));
    try {
      mkdirSync(join(root, "content/pages/de"), { recursive: true });
      mkdirSync(join(root, "content/pages/en"), { recursive: true });
      writeFileSync(
        join(root, "content/pages/de/guarantee.md"),
        "# Garantie\n\nIhre Blumen bleiben __7__ Tage _frisch_.\n",
      );
      // T-43: a help page that promises a number of days is read and reported.
      writeFileSync(
        join(root, "content/pages/en/help.md"),
        'faq:\n  - q: "How long do they last?"\n    a: "They stay fresh for 7 days."\n',
      );
      writeFileSync(join(root, "content/pages/en/about.md"), "# About\n");
      const found = scopeContent(root);
      expect(found.map(([file]) => file)).toStrictEqual([
        join(root, "content/pages/de/guarantee.md"),
        join(root, "content/pages/en/help.md"),
      ]);
      for (const [file, text] of found) {
        expect(violations(text), file).not.toEqual([]);
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("A11: no guarantee value promises a number of days, in any locale", () => {
  for (const locale of LOCALES) {
    it(`${locale}: the named keys exist, and no guarantee or FAQ value says "7-day", a day argument or a freshness claim`, () => {
      const catalogue = resolveCatalogue(locale);
      const keys = scopeValues(catalogue).map(([key]) => key);
      for (const named of NAMED_KEYS) expect(keys, named).toContain(named);
      expect(keys.some((key) => key.startsWith("faq."))).toBe(true);
      expect(catalogueViolations(catalogue)).toStrictEqual([]);
    });

    it(`${locale}: T-43, a freshness number appended to faq.photo.answer turns the scan red`, () => {
      const catalogue = resolveCatalogue(locale);
      const answer = scopeValues(catalogue).find(
        ([key]) => key === "faq.photo.answer",
      )?.[1];
      expect(answer).toBeTypeOf("string");
      const restored = withValue(
        catalogue,
        "faq.photo.answer",
        `${answer ?? ""} They stay fresh for 7 days.`,
      );
      expect(catalogueViolations(restored)).toEqual([
        expect.stringMatching(/^faq\.photo\.answer: /u),
        expect.stringMatching(/^faq\.photo\.answer: /u),
      ]);
    });

    it(`${locale}: restoring "7-day", {days} or {freshnessDays} in any named key turns the scan red`, () => {
      const catalogue = resolveCatalogue(locale);
      for (const key of NAMED_KEYS) {
        for (const restored of [
          "7-day freshness guarantee",
          "Fresh for {days} days",
          "Guaranteed for {freshnessDays, number} days",
          // Round 1 (PR 265): each passed the scan on `e6a4fa76`.
          "7 day guarantee",
          "7\u2011day guarantee",
          "7-Tage-Garantie",
          "7-dniowa gwarancja",
          "Delivered within {days}",
          "Fresh for {count} days.",
          "Fresh for {n, plural, one {# day} other {# days}}.",
          "Fresh for 7\u200bdays.",
          "Fresh for 7 full days.",
          "Frisch für \u0667 Tage.",
          // Round 2 (PR 265, `08c39016`).
          "Fresh days: 5",
          "Frische (Tage): 5",
          "Garantie in Tagen: 5",
          "Fresh for 5 or more days",
          "fresh for 7&ndash;days",
          "fresh for 5\ufe0f\u20e3 days",
          "fresh for 7 d\u0430ys",
          "_Fresh_ for __7__ days",
        ]) {
          expect(
            catalogueViolations(withValue(catalogue, key, restored)).length,
            `${key} = ${restored}`,
          ).toBeGreaterThan(0);
        }
      }
    });
  }

  it("the trust strip's guarantee name is the fresh-flower promise in every locale", () => {
    for (const locale of LOCALES) {
      const catalogue = resolveCatalogue(locale);
      const name = leaves(catalogue).find(
        ([key]) => key === "trust.guarantee.name",
      )?.[1];
      const nav = leaves(catalogue).find(
        ([key]) => key === "nav.utility.guarantee",
      )?.[1];
      // A11: "Fresh-flower promise" in every locale; `de` and `pl` reuse their own drafted
      // translation of it from the header (TASK-176), reviewed: false.
      expect(name, locale).toBe(nav);
      // AC-38 (a) names `home.proof.guarantee.title`, which no catalogue has today (the home's
      // proof strip names the promise with `nav.utility.guarantee`): asserted where it exists.
      const homeTitle = leaves(catalogue).find(
        ([key]) => key === "home.proof.guarantee.title",
      )?.[1];
      if (homeTitle !== undefined) expect(homeTitle, locale).toBe(nav);
      expect(name, locale).toBe(
        {
          en: "Fresh-flower promise",
          "en-gb": "Fresh-flower promise",
          de: "Frische-Versprechen",
          pl: "Obietnica świeżych kwiatów",
        }[locale],
      );
    }
    expect(
      leaves(resolveCatalogue("en")).find(
        ([key]) => key === "trust.guarantee.name",
      )?.[1],
    ).toBe("Fresh-flower promise");
  });

  it('every content/pages/<locale>/guarantee.md and help.md says no "7-day" and makes no freshness claim', () => {
    const found = scopeContent();
    for (const locale of LOCALES) {
      for (const page of SCOPE_PAGES) {
        expect(found.map(([file]) => file)).toContain(
          join(repoRoot, "content/pages", locale, page),
        );
      }
    }
    for (const [file, text] of found) {
      expect(violations(text), file).toStrictEqual([]);
    }
    // The reader itself: a guarantee page that restores the claim is reported.
    expect(
      violations("# Guarantee\n\nYour flowers stay fresh for 7 days."),
    ).not.toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
/* 3. The catalogue copy and message scan (TASK-374)                           */
/* -------------------------------------------------------------------------- */

/** Every string leaf of a JSON file under `dir` (recursively), as `[file#path, value]`. */
function jsonStrings(
  dir: string,
  keep: (file: string) => boolean = () => true,
): readonly (readonly [string, string])[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => join(entry.parentPath, entry.name))
    .filter(keep)
    .sort()
    .flatMap((file) =>
      leaves(JSON.parse(readFileSync(file, "utf8"))).map(
        ([path, value]) =>
          [`${file.slice(repoRoot.length + 1)}#${path}`, value] as const,
      ),
    );
}

/** Every freshness claim among `[where, text]` pairs, as `where: claim beside word`. */
function copyClaims(
  values: readonly (readonly [string, string])[],
  terms: FreshnessTerms = FRESHNESS_TERMS,
): readonly string[] {
  return values.flatMap(([where, text]) =>
    freshnessClaims(text, terms).map(
      (claim) => `${where}: "${claim.claim}" beside "${claim.freshness}"`,
    ),
  );
}

const SEED_COPY_DIR = join(repoRoot, "seed/data/copy");
const SEED_SNAPSHOT_DIR = join(repoRoot, "seed/snapshot");
const MESSAGES_DIR = join(repoRoot, "messages");

/** The message catalogues, not their `.meta.json` review records. */
const isCatalogue = (file: string): boolean => !file.endsWith(".meta.json");

describe("A11 (TASK-374): no catalogue copy or message states a number of days of freshness", () => {
  it("reads every copy locale, the snapshot and every message catalogue (positive control)", () => {
    const copy = jsonStrings(SEED_COPY_DIR);
    for (const locale of LOCALES) {
      expect(
        copy.some(([where]) =>
          where.startsWith(`seed/data/copy/${locale}/products.json#`),
        ),
        locale,
      ).toBe(true);
    }
    expect(
      jsonStrings(SEED_SNAPSHOT_DIR).some(([where]) =>
        where.startsWith("seed/snapshot/product_translation.json#"),
      ),
    ).toBe(true);
    const messages = jsonStrings(MESSAGES_DIR, isCatalogue).map(
      ([where]) => where.split("#")[0],
    );
    expect([...new Set(messages)]).toEqual(
      expect.arrayContaining([
        "messages/admin/en.json",
        "messages/de.json",
        "messages/en-gb.json",
        "messages/en.json",
        "messages/pl.json",
      ]),
    );
    expect(messages.some((file) => file?.endsWith(".meta.json"))).toBe(false);
  });

  it("no seed copy row, in any locale or entity, makes a freshness claim (A11's lists)", () => {
    expect(
      copyClaims(jsonStrings(SEED_COPY_DIR), CATALOGUE_FRESHNESS_TERMS),
    ).toStrictEqual([]);
  });

  it("no seed snapshot value makes a freshness claim (A11's lists)", () => {
    expect(
      copyClaims(jsonStrings(SEED_SNAPSHOT_DIR), CATALOGUE_FRESHNESS_TERMS),
    ).toStrictEqual([]);
  });

  it("reads catalogue copy with A11's lists only: the amendment's words stay out (ruling of 2026-12-09)", () => {
    // Each amendment phrasing passes A11's lists and fails the guarantee and FAQ scopes' lists.
    for (const sentence of AMENDMENT_MUST_FAIL) {
      expect(
        freshnessClaims(sentence, CATALOGUE_FRESHNESS_TERMS),
        sentence,
      ).toEqual([]);
      expect(freshnessClaims(sentence).length, sentence).toBeGreaterThan(0);
    }
    // Every A11 sentence still fails A11's lists.
    for (const sentence of MUST_FAIL) {
      if ((AMENDMENT_MUST_FAIL as readonly string[]).includes(sentence)) {
        continue;
      }
      expect(
        freshnessClaims(sentence, CATALOGUE_FRESHNESS_TERMS).length,
        sentence,
      ).toBeGreaterThan(0);
    }
    // The live care sentences ("pro Woche blüht sie lange") are what the split keeps out.
    expect(copyClaims(jsonStrings(SEED_COPY_DIR))).not.toEqual([]);
  });

  it("no message value, in any catalogue, makes a freshness claim", () => {
    expect(copyClaims(jsonStrings(MESSAGES_DIR, isCatalogue))).toStrictEqual(
      [],
    );
  });

  it("putting a withdrawn sentence back into the real copy turns the reader red", () => {
    const copy = jsonStrings(SEED_COPY_DIR);
    const target = "seed/data/copy/en/products.json#rows.";
    const index = copy.findIndex(
      ([where]) => where.startsWith(target) && where.endsWith(".descriptionMd"),
    );
    expect(index).toBeGreaterThanOrEqual(0);
    for (const withdrawn of [
      "Carnations often last two weeks in water.",
      "Alstroemeria often lasts two weeks.",
      "Sie halten oft zwei Wochen.",
      "Goździki często wytrzymują dwa tygodnie.",
    ]) {
      const restored = copy.map(([where, text], at) =>
        at === index
          ? ([where, `${text} ${withdrawn}`] as const)
          : ([where, text] as const),
      );
      const claims = copyClaims(restored, CATALOGUE_FRESHNESS_TERMS);
      expect(claims, withdrawn).toHaveLength(1);
      expect(claims[0], withdrawn).toContain(copy[index]?.[0] ?? "-");
    }
  });
});
