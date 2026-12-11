/**
 * `pnpm corridor:check` — the corridor content gate (spec 007 §2, §11, AC-2 / T-03; TASK-087).
 *
 * The eighteen rules that make `plan/02` §5.2's minimum-unique-data rule a fact.
 *
 * ```
 * pnpm corridor:check            # exit 0 on a clean corpus, one line per problem otherwise
 * pnpm corridor:check --summary  # also write the published-set summary to the step summary
 * ```
 *
 * ## Why it exists
 *
 * Every failure mode `plan/02` §1 catalogues — FloraQueen's 12,610 programmatic collections,
 * floristsonline.net's 4,542 duplicate city entries, "Empfänger in Frankreich" on fleurop.de's
 * Poland page — is a template that was allowed to render for a place the publisher had nothing to
 * say about. Good intentions do not survive a country launch at 23:00, so the eighteen rules below
 * are the intentions, executable. A corridor page exists because a human wrote something true
 * about that country, and this is the assertion behind that claim.
 *
 * ## The rules (AC-2, and rule 19 from spec 007 §14 A-founder-2026-10-15a)
 *
 * | # | rule | fails when |
 * |---|---|---|
 * | 1 | `parses` | the file name, its frontmatter or its shape does not parse |
 * | 2 | `source-human` | the file says `source: machine` (`plan/02` §12) |
 * | 3 | `body-word-floor` | the guide body is under 600 words |
 * | 4 | `intro-word-range` | the intro is outside 120–200 words |
 * | 5 | `token-distinctness` | under 0.80 5-gram shingle-distinct from another corridor file in the locale |
 * | 6 | `faq-count` | fewer than 8 or more than 12 FAQ items |
 * | 7 | `faq-country-specific` | under half the FAQ questions name the country or something in it |
 * | 8 | `seo-title` | `seoTitle` is absent or over 60 characters |
 * | 9 | `seo-description` | `seoDescription` is absent or over 155 characters |
 * | 10 | `own-slug-in-body` | the country's own URL slug appears in body prose |
 * | 11 | `other-country-in-body` | another country's name, adjective or slug appears in the body |
 * | 12 | `banned-words` | any of the nine words of `docs/design/README.md` §Voice appears |
 * | 13 | `guide-claims` | a guide file claims a delivery time, a cutoff, a florist count, a rating, a review or a delivery photo |
 * | 14 | `scale-claim` | a digit-bearing claim of scale ("200+ florists") |
 * | 15 | `price-literal` | a price literal in copy (prices are data, `formatMoney` only) |
 * | 16 | `live-operations` | a `live` file for a country with no complete `operations` block |
 * | 17 | `en-gb-overrides` | an `en-gb` file that `extends: en` without overriding title, description and ≥2 FAQ answers |
 * | 18 | `related-targets` | `relatedIso2` names an unknown country, or a related file with a free slot that does not name it back |
 * | 19 | `dash-in-head` | `seoTitle`, `seoDescription` or a FAQ question (`faq[].q`, the `FAQPage` `Question.name`) carries an em dash, a spaced hyphen or a spaced en dash (spec 007 §14 A-founder-2026-10-15a, AC-36; TASK-242) |
 * | 20 | `guide-sections` | the guide body has fewer than four `##` sections (spec 051 §2.2, AC-9; TASK-659) |
 * | 21 | `check-record` | a guide approved in the ledger while its country's check record has an `open` item; a record item `confirmed`, `corrected` or `removed` without `source`, `checker` and `date`; a record that does not parse; a guide of a guide-only destination with no record (spec 051 §2.2, §5.1, AC-9; TASK-659) |
 *
 * ## Rule 11 at 28 destinations (spec 051 §2.2, AC-10; TASK-659)
 *
 * Two vocabulary fields are read as data before the scan. A guide's **own** vocabulary phrases are
 * masked first, so the Austria guide may say "German-speaking" and the United Kingdom guide
 * "Northern Ireland"; a phrase that equals another destination's catalogue name is never masked.
 * A destination's `readerTerms` (GB: Britain, British, UK, England, English) are not scanned for in
 * other guides, because the `en-gb` guides address a reader in the UK on purpose. Every
 * destination's catalogue names and URL slugs are still refused in another guide's body.
 *
 * ## The check record (spec 051 §5.1; TASK-659)
 *
 * `content/corridors/checks/{iso2}.md` holds one markdown table with the columns `id`, `claim`,
 * `where`, `status`, `source`, `checker`, `date` (an empty cell or `-` is "not given"). A
 * **guide-only destination** is a `demo` destination with no pricing record, read from
 * `DESTINATION_PRICING` as data, never from a list of codes; its guide files need a record. Approval
 * follows the check: a guide file approved in the ledger fails while its record has an `open` item.
 * The seven priced guides have no record and pass unchanged.
 *
 * ## Three properties that are design, not accident
 *
 * **It composes; it does not restate.** The shape is `CountryLocaleContentBaseSchema`, the nine
 * banned words are `src/config/voice.ts`, the delivery-timing phrases are `seed/copy.ts`'s
 * `DELIVERY_TIMING_PATTERN` (extended by this task with the clock-bearing forms the reviewer of
 * PR 59 found missing), the word count is `wordCount()`, the slugs are `countries.ts` and the
 * country names are `messages/{locale}.json`. A gate that carried its own copy of any of them
 * would agree with itself and drift from the thing it is gating.
 *
 * **It is a pure function of a corpus value.** `readCorridorCorpus()` does all the I/O and returns
 * a list of `{ path, source }`; `checkCorridorCorpus()` is pure. That is what lets the eighteen
 * fixtures of T-03 be small declarative *overlays* on the committed corpus
 * (`scripts/corridor-check-cases.ts`) rather than eighteen rotting 600-word copies of it.
 *
 * **No clock, no network, no database, no environment** — `pnpm check:no-db` covers this file, and
 * the only `process.env` read is `GITHUB_STEP_SUMMARY` inside `main()` (the precedent of
 * `scripts/catalogue-check.ts`). A gate whose verdict changes at midnight is not a gate.
 *
 * ## The one thing the summary is for (spec 007 §11)
 *
 * `--summary` prints the published-set summary: per locale, the guide files, the approved files,
 * the check records with open items, the pages that exist and the pages that are indexable, and
 * which countries they cover (spec 051 §11). That is the number the `seo-auditor` compares
 * against "countries with `guide_published = true OR status = live`" and the number the founder
 * watches as native reviews land.
 *
 * ## One interpretation, stated rather than hidden (rule 10)
 *
 * `plan/02` §5.3's "the country's own slug must not appear in body prose" cannot be read as a
 * case-insensitive word grep: the English slug for Poland *is* `poland`, so the rule read that way
 * would forbid the word "Poland" from Poland's guide and no guide could be written. It is
 * therefore implemented as a **URL-shaped** grep — the slug adjacent to a `/` or a `-`
 * (`send-flowers-to/poland`, `poland-guide`) — which is the leak the rule exists to catch, while
 * prose may of course name the country. Recorded in `docs/tasks/TASK-087.md` and in the PR.
 *
 * ## Two rules the corpus proved unsatisfiable as written (spec 007 §14 A3, A4; TASK-088)
 *
 * **Rule 18 is slot-aware.** AC-18 wants every `relatedIso2` edge reciprocated, which makes the
 * graph undirected; seven destinations each naming exactly three others is 21 edge-ends, and an
 * undirected graph's edge-ends are even. A3 widened `relatedIso2` to a 2–3 band and made
 * reciprocity owed only where the target has a free slot, so a one-way edge onto a target already
 * full at `RELATED_MAX` passes and one onto a target with room does not.
 *
 * **Rule 5 measures 5-gram shingles, not a token multiset.** A4: distinctness is
 * `1 − |S_a ∩ S_b| / |S_a ∪ S_b|` over the sets of contiguous five-token shingles, floored at 0.80.
 * The old multiset metric measured shared English vocabulary — two unrelated documents scored 82%
 * while seven genuinely different guides scored 36–51% — so it ranked padding above prose. The
 * rule id and AC-2's "70%" intent are unchanged; only the measurement is.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { z } from "zod";

import { wordCount } from "../seed/copy.ts";
import {
  SHINGLE_SIZE,
  shingleDistinctness,
  shinglesOf,
  tokensOf,
} from "../src/lib/distinctness.ts";
import {
  COUNTRIES,
  hasCompleteOperations,
  isCountryIso2,
} from "../src/config/countries.ts";
import { launchLocales } from "../src/config/locales.ts";
import {
  CLAIM_PATTERNS,
  PRICE_LITERAL_PATTERN,
  SCALE_CLAIM_PATTERN,
} from "../src/config/honesty.ts";
import { bannedVoiceWordsIn } from "../src/config/voice.ts";
import {
  describeHeadDashes,
  headDashesIn,
} from "../src/modules/i18n/head-punctuation.ts";
import type { CorridorSourceFile } from "../src/modules/geo/content/corpus.ts";
import { getFileReviewIndex } from "../src/modules/i18n/file-review.ts";
import {
  readCorridorCorpus,
  repoRootFromModule,
} from "../src/modules/geo/content/corpus-files.ts";
import {
  CORRIDOR_CONTENT_DIR,
  type FileReviewed,
  corridorPathFacts,
  parseCorridorContentShape,
} from "../src/modules/geo/content/parse.ts";
import { DESTINATION_PRICING } from "../src/config/catalogue/prices.data.ts";
import { isLocaleIndexable } from "../src/modules/i18n/review.ts";
import {
  BODY_WORD_MIN,
  FAQ_MAX,
  FAQ_MIN,
  INTRO_WORD_MAX,
  INTRO_WORD_MIN,
  RELATED_MAX,
  SEO_DESCRIPTION_MAX,
  SEO_TITLE_MAX,
  type CountryLocaleContentBase,
} from "../src/modules/geo/content/schemas.ts";

const CLI_NAME = "corridor:check";

/** The rules, in the order AC-2 lists them, then `dash-in-head` (spec 007 AC-36). */
export const CORRIDOR_CHECK_RULES = [
  "parses",
  "source-human",
  "body-word-floor",
  "intro-word-range",
  "token-distinctness",
  "faq-count",
  "faq-country-specific",
  "seo-title",
  "seo-description",
  "own-slug-in-body",
  "other-country-in-body",
  "banned-words",
  "guide-claims",
  "scale-claim",
  "price-literal",
  "live-operations",
  "en-gb-overrides",
  "related-targets",
  "dash-in-head",
  "guide-sections",
  "check-record",
] as const;

export type CorridorCheckRule = (typeof CORRIDOR_CHECK_RULES)[number];

/** Spec 007 §14 A4: the shingle length the distinctness metric measures over. */
export { SHINGLE_SIZE };
/**
 * `plan/02` §5.2's uniqueness test, as re-cut by spec 007 §14 A4: a corridor body is at least
 * **0.80 5-gram shingle-distinct** from every other corridor file in its locale.
 *
 * AC-2 words the floor as "≥70% token-distinct" and that intent stands; the metric behind it is
 * the correction. A token multiset with stop-words retained floors two honest English texts of
 * this length at roughly 45–55% shared vocabulary — the seven `en` guides measured 36–51% distinct
 * while two *unrelated* documents measured 82% — so 70% was reachable only by padding, which AC-19
 * forbids. Shingle distinctness scores two genuine guides at ~0.95 and a templated page near 0,
 * which is the failure `plan/02` §1 and §5.2 actually name.
 */
export const SHINGLE_DISTINCTNESS_MIN = 0.8;
/** `plan/02` §5.2: at least half the FAQ questions are about *this* country. */
export const COUNTRY_SPECIFIC_FAQ_MIN_SHARE = 0.5;
/** Spec 007 §6 (b): an `en-gb` override changes at least two FAQ answers. */
export const EN_GB_FAQ_OVERRIDE_MIN = 2;

/** One fault: the file to open, the field to look at, the rule broken and why it matters. */
export interface CorridorProblem {
  /** Repo-relative path, so a CI log line can be pasted into an editor. */
  readonly file: string;
  /** The frontmatter field, `body`, or `-` for a whole-file fault. */
  readonly field: string;
  readonly rule: CorridorCheckRule;
  readonly message: string;
}

/** One line per problem, naming file, field and rule (AC-2). */
export function formatCorridorProblems(
  problems: readonly CorridorProblem[],
): string {
  return problems
    .map(
      (problem) =>
        `${problem.file}: [${problem.rule}] \`${problem.field}\` ${problem.message}`,
    )
    .join("\n");
}

/** The process exit code for a run: 0 on a clean corpus, 1 with any problem. */
export function corridorCheckExitCode(
  problems: readonly CorridorProblem[],
): number {
  return problems.length === 0 ? 0 : 1;
}

/* -------------------------------------------------------------------------- */
/* Country vocabulary — gate data, never rendered.                            */
/* -------------------------------------------------------------------------- */

/**
 * What "about this country" means, per destination (rules 7 and 11).
 *
 * Gate-only reference data: no page reads it, no message key comes from it, and it is not copy —
 * it is the vocabulary a question has to touch before it counts as a question about Poland rather
 * than a question about flowers. Every entry is a plain, checkable fact (the language, the
 * currency, the largest cities, the occasions the country actually keeps); the customs lists are
 * the ones the guides themselves are allowed to explain.
 *
 * It lives beside the gate rather than in `src/config/` on purpose: a registry under `src/` is
 * something a page may read, and nothing here should ever reach a page.
 */
export const CountryVocabularySchema = z.record(
  z.string(),
  z
    .object({
      adjectives: z.array(z.string().min(3)).min(1),
      language: z.array(z.string().min(3)).min(1),
      currency: z.array(z.string().min(2)).min(1),
      cities: z.array(z.string().min(3)).min(3),
      customs: z.array(z.string().min(3)).min(1),
      /**
       * The words a guide uses to address its **reader** rather than to talk about this country
       * (spec 051 §2.2, §5.1): the `en-gb` guides speak to a reader in the UK, so GB's reader
       * terms are not scanned for in other guides (rule 11). The destination's catalogue names
       * are still refused there.
       */
      readerTerms: z.array(z.string().min(2)).min(1).optional(),
    })
    .strict(),
);

export type CountryVocabulary = z.infer<typeof CountryVocabularySchema>;

export const COUNTRY_VOCABULARY: CountryVocabulary =
  CountryVocabularySchema.parse({
    PL: {
      adjectives: ["polish", "polska", "polskie"],
      language: ["polish"],
      currency: ["złoty", "zloty", "złotych", "pln"],
      cities: [
        "warsaw",
        "warszawa",
        "kraków",
        "krakow",
        "wrocław",
        "wroclaw",
        "gdańsk",
        "gdansk",
        "poznań",
        "poznan",
        "łódź",
        "lodz",
      ],
      customs: [
        "imieniny",
        "name day",
        "name-day",
        "wigilia",
        "all saints",
        "wszystkich świętych",
        "dzień matki",
        "dzień kobiet",
        "andrzejki",
        "boże ciało",
      ],
    },
    DE: {
      adjectives: ["german"],
      language: ["german"],
      currency: ["euro", "eur"],
      cities: [
        "berlin",
        "munich",
        "münchen",
        "hamburg",
        "cologne",
        "köln",
        "frankfurt",
      ],
      customs: ["muttertag", "advent", "namenstag"],
    },
    FR: {
      adjectives: ["french"],
      language: ["french"],
      currency: ["euro", "eur"],
      cities: ["paris", "lyon", "marseille", "toulouse", "bordeaux", "nice"],
      customs: ["fête des mères", "toussaint", "muguet"],
    },
    ES: {
      adjectives: ["spanish"],
      language: ["spanish", "castilian", "catalan"],
      currency: ["euro", "eur"],
      cities: [
        "madrid",
        "barcelona",
        "valencia",
        "seville",
        "sevilla",
        "bilbao",
      ],
      customs: ["día de la madre", "santo", "sant jordi"],
    },
    IT: {
      adjectives: ["italian"],
      language: ["italian"],
      currency: ["euro", "eur"],
      cities: [
        "rome",
        "roma",
        "milan",
        "milano",
        "naples",
        "napoli",
        "turin",
        "torino",
        "florence",
        "firenze",
      ],
      customs: ["festa della mamma", "onomastico", "ognissanti"],
    },
    RO: {
      adjectives: ["romanian"],
      language: ["romanian"],
      currency: ["leu", "lei", "ron"],
      cities: [
        "bucharest",
        "bucurești",
        "bucuresti",
        "cluj",
        "timișoara",
        "timisoara",
        "iași",
        "iasi",
      ],
      customs: ["mărțișor", "martisor", "ziua mamei", "ziua numelui"],
    },
    NL: {
      adjectives: ["dutch", "netherlandish"],
      language: ["dutch"],
      currency: ["euro", "eur"],
      cities: [
        "amsterdam",
        "rotterdam",
        "the hague",
        "den haag",
        "utrecht",
        "eindhoven",
      ],
      customs: ["moederdag", "sinterklaas", "koningsdag"],
    },
    /*
     * Spec 051 §2.2 and §12 item 3 (TASK-659): GB's entry ships with the gate rather than with the
     * Northern batch, because the committed `en-gb` guides address a UK reader and rule 11 would
     * fail them the moment GB joins the registry. Scotland, Wales and Northern Ireland are listed
     * with the cities: the schema has no field for a nation, and the guide names them as places,
     * so masking them is what lets the UK guide say "Northern Ireland" (AC-10).
     */
    GB: {
      adjectives: ["british", "english", "scottish", "welsh"],
      language: ["english", "welsh"],
      currency: ["pound", "pounds", "sterling", "gbp", "pence"],
      cities: [
        "london",
        "birmingham",
        "manchester",
        "glasgow",
        "edinburgh",
        "cardiff",
        "belfast",
        "scotland",
        "wales",
        "northern ireland",
      ],
      customs: [
        "mothering sunday",
        "bank holiday",
        "boxing day",
        "remembrance sunday",
        "family flowers only",
      ],
      readerTerms: ["britain", "british", "uk", "england", "english"],
    },
  });

/**
 * The names every launch catalogue gives each destination, merged. A country is named in whatever
 * language the page is written in, and "Polen" on an English page is the same leak as "Poland" —
 * so both the country-specificity rule and the other-country rule read the union rather than one
 * locale's column. It is also what keeps an `en-gb` file, whose catalogue is a partial override of
 * `en`, from looking as if it never names its own country.
 */
export function mergeNames(
  names: ReadonlyMap<string, ReadonlyMap<string, string>>,
): ReadonlyMap<string, readonly string[]> {
  const merged = new Map<string, string[]>();
  for (const localeNames of names.values()) {
    for (const [iso2, name] of localeNames) {
      const existing = merged.get(iso2) ?? [];
      if (!existing.includes(name)) existing.push(name);
      merged.set(iso2, existing);
    }
  }
  return merged;
}

/** A country's own vocabulary phrases, every field, reader terms included. */
function vocabularyPhrases(
  vocabulary: CountryVocabulary[string] | undefined,
): string[] {
  return vocabulary === undefined
    ? []
    : [
        ...vocabulary.adjectives,
        ...vocabulary.language,
        ...vocabulary.currency,
        ...vocabulary.cities,
        ...vocabulary.customs,
        ...(vocabulary.readerTerms ?? []),
      ];
}

/** Every term that makes a sentence be about this country: name, adjective, city, money, custom. */
function termsFor(
  iso2: string,
  names: ReadonlyMap<string, readonly string[]>,
  vocabulary: CountryVocabulary,
): string[] {
  return [
    ...(names.get(iso2) ?? []),
    ...vocabularyPhrases(vocabulary[iso2]),
  ].map((term) => term.toLowerCase());
}

/* -------------------------------------------------------------------------- */
/* The corpus as a value.                                                     */
/* -------------------------------------------------------------------------- */

/** The names a locale's catalogue gives the destinations, keyed by ISO code. */
export function destinationNames(
  locale: string,
  root: string,
): ReadonlyMap<string, string> {
  const catalogue = JSON.parse(
    readFileSync(resolve(root, "messages", `${locale}.json`), "utf8"),
  ) as { destinations?: Record<string, { name?: string }> };
  return new Map(
    Object.entries(catalogue.destinations ?? {}).flatMap(([key, value]) =>
      typeof value.name === "string"
        ? [[key.toUpperCase(), value.name] as [string, string]]
        : [],
    ),
  );
}

/**
 * The registry facts the gate reads per destination: a structural subset of `CountryConfig`, so the
 * committed `COUNTRIES` is one value and a test's fixture registry of 28 is another.
 */
export interface CorridorCheckDestination {
  readonly iso2: string;
  readonly status: string;
  readonly guidePublished: boolean;
  readonly slugs: Readonly<Record<string, string>>;
}

/**
 * The corpus a check run sees: the files, plus the catalogue names each locale uses. The optional
 * fields default to the committed data (`COUNTRIES`, `COUNTRY_VOCABULARY`, `DESTINATION_PRICING`,
 * the review ledger, `isLocaleIndexable`); a test replaces them with fixtures (spec 051 T-09 to
 * T-11).
 */
export interface CorridorCorpus {
  readonly files: readonly CorridorSourceFile[];
  /** locale -> (ISO code -> country name). */
  readonly names: ReadonlyMap<string, ReadonlyMap<string, string>>;
  /** The check records, `checks/{iso2}.md` relative to `content/corridors/` (spec 051 §5.1). */
  readonly checkRecords?: readonly CorridorSourceFile[];
  readonly registry?: readonly CorridorCheckDestination[];
  readonly vocabulary?: CountryVocabulary;
  /** The destinations that have a pricing record; a `demo` destination outside it is guide-only. */
  readonly pricedIso2?: readonly string[];
  /** Whether a guide file's exact text is approved in the review ledger. */
  readonly isApproved?: FileReviewed;
  /** Whether a locale is indexable (the summary's `indexable pages` column). */
  readonly isLocaleIndexable?: (locale: string) => boolean;
}

/** The directory, under `content/corridors/`, that holds the check records (spec 051 §5.1). */
export const CHECK_RECORD_DIR = "checks";

/** The ledger's answer for one corridor file's exact text (spec 012b §2.9). */
const ledgerApproved: FileReviewed = (file, locale, source) =>
  getFileReviewIndex().reviewed("corridor_file", file, locale, source);

/** Every check record under `root/content/corridors/checks/`, sorted by path. */
function readCheckRecords(root: string): readonly CorridorSourceFile[] {
  const base = join(root, CORRIDOR_CONTENT_DIR, CHECK_RECORD_DIR);
  if (statSync(base, { throwIfNoEntry: false })?.isDirectory() !== true) {
    return [];
  }
  return readdirSync(base, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
    .map((entry) => ({
      path: `${CHECK_RECORD_DIR}/${entry.name}`,
      source: readFileSync(join(base, entry.name), "utf8"),
    }))
    .sort((a, b) => (a.path < b.path ? -1 : 1));
}

/** Read the committed corpus and the catalogues it is checked against. All the I/O is here. */
export function readCorridorCheckCorpus(
  root: string = repoRootFromModule(),
): CorridorCorpus {
  return {
    // The check records live beside the locale directories; they are not guides.
    files: readCorridorCorpus(root).filter(
      (file) => !file.path.startsWith(`${CHECK_RECORD_DIR}/`),
    ),
    names: new Map(
      launchLocales.map((locale) => [locale, destinationNames(locale, root)]),
    ),
    checkRecords: readCheckRecords(root),
  };
}

/* -------------------------------------------------------------------------- */
/* Rule helpers.                                                              */
/* -------------------------------------------------------------------------- */

/** Words of a text: whitespace-separated tokens containing a letter or a digit (`seed/copy.ts`). */
export { wordCount };

/**
 * The distinctness measure lives in `src/lib/distinctness.ts`, shared with the blog's
 * `blog/distinct` rule (spec 044 §2.3 rule 3; TASK-321); re-exported here so this gate's callers
 * and tests read it where they always have.
 */
export { shingleDistinctness, shinglesOf, tokensOf };

/** A word-bounded, case-insensitive test for a phrase that may contain spaces. */
function containsTerm(haystack: string, term: string): boolean {
  const escaped = term.replaceAll(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  return new RegExp(
    `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
    "iu",
  ).test(haystack);
}

/** A slug in URL shape: adjacent to a `/` or a `-` (see the header's rule-10 note). */
function containsSlugAsUrl(haystack: string, slug: string): boolean {
  return new RegExp(
    `(?:[/-]${slug}(?![\\p{L}\\p{N}])|(?<![\\p{L}\\p{N}])${slug}[/-])`,
    "iu",
  ).test(haystack);
}

/**
 * Blank every word-bounded, case-insensitive occurrence of `terms` in `text`, longest first, so a
 * phrase ("northern ireland") is masked before a shorter one inside it could be. A blank is spaces
 * of the same length: no two words are joined and no new word is made.
 */
function maskTerms(text: string, terms: readonly string[]): string {
  let masked = text;
  for (const term of [...terms].sort((a, b) => b.length - a.length)) {
    const escaped = term.replaceAll(/[.*+?^${}()|[\]\\]/gu, "\\$&");
    masked = masked.replace(
      new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "giu"),
      (match) => " ".repeat(match.length),
    );
  }
  return masked;
}

/** What rule 11 reads besides the body: the registry, the merged names and the vocabulary. */
export interface OtherCountryContext {
  readonly registry: readonly CorridorCheckDestination[];
  /** ISO code -> every catalogue name, merged across locales (`mergeNames`). */
  readonly names: ReadonlyMap<string, readonly string[]>;
  readonly vocabulary: CountryVocabulary;
}

/**
 * Rule 11, `other-country-in-body`, for one guide body (spec 007 AC-2; spec 051 §2.2, AC-10).
 *
 * 1. The guide's own vocabulary phrases are masked, except a phrase that equals another
 *    destination's catalogue name: masking may let "German-speaking" through on the Austria page,
 *    never "Germany".
 * 2. Every other destination's catalogue names, and its adjectives minus its `readerTerms`, are
 *    then refused in the masked body.
 * 3. Every other destination's URL slugs are refused in the body as written.
 */
export function otherCountryProblems(
  file: string,
  iso2: string,
  body: string,
  context: OtherCountryContext,
): CorridorProblem[] {
  const problems: CorridorProblem[] = [];
  const others = context.registry.filter((country) => country.iso2 !== iso2);
  const otherNames = new Set(
    others.flatMap((country) =>
      (context.names.get(country.iso2) ?? []).map((name) => name.toLowerCase()),
    ),
  );
  const masked = maskTerms(
    body,
    vocabularyPhrases(context.vocabulary[iso2]).filter(
      (phrase) => !otherNames.has(phrase.toLowerCase()),
    ),
  );
  for (const country of others) {
    const vocabulary = context.vocabulary[country.iso2];
    const readerTerms = new Set(
      (vocabulary?.readerTerms ?? []).map((term) => term.toLowerCase()),
    );
    const otherTerms = new Set([
      ...(context.names.get(country.iso2) ?? []),
      ...(vocabulary?.adjectives ?? []).filter(
        (adjective) => !readerTerms.has(adjective.toLowerCase()),
      ),
    ]);
    for (const term of otherTerms) {
      if (containsTerm(masked, term)) {
        problems.push(
          problem(
            file,
            "body",
            "other-country-in-body",
            `body names another destination (\`${term}\`, ${country.iso2}); a corridor guide is about one country (plan/02 §1, the fleurop.de failure)`,
          ),
        );
      }
    }
    for (const slug of new Set(Object.values(country.slugs))) {
      if (containsSlugAsUrl(body, slug)) {
        problems.push(
          problem(
            file,
            "body",
            "other-country-in-body",
            `body contains another destination's URL slug \`${slug}\` (${country.iso2})`,
          ),
        );
      }
    }
  }
  return problems;
}

/* -------------------------------------------------------------------------- */
/* Guide sections and check records (spec 051 §2.2, §5.1; TASK-659).          */
/* -------------------------------------------------------------------------- */

/**
 * Spec 051 §2.2: a guide body has at least four `##` sections, covering the dates that matter,
 * flower customs and taboos, how delivery works there, and what we can honestly tell you today.
 * The count is the gate; the topic coverage is a line of the check record.
 */
export const GUIDE_SECTIONS_MIN = 4;

/** The level-two ATX headings of a markdown body (`## Heading`, never `###`). */
export function guideSectionCount(body: string): number {
  return [...body.matchAll(/^##[ \t]+\S/gmu)].length;
}

/** The record's statuses (spec 051 §5.1). Every one but `open` is a checked claim. */
export const checkRecordStatuses = [
  "open",
  "confirmed",
  "corrected",
  "removed",
] as const;

/** The record table's columns, in order (spec 051 §5.1). */
export const CHECK_RECORD_COLUMNS = [
  "id",
  "claim",
  "where",
  "status",
  "source",
  "checker",
  "date",
] as const;

/** What a checked item must carry to be a check rather than an assertion. */
const CHECKED_ITEM_FIELDS = ["source", "checker", "date"] as const;

const CheckRecordItemSchema = z
  .object({
    id: z.string().min(1),
    claim: z.string().min(1),
    where: z.string().min(1),
    status: z.enum(checkRecordStatuses),
    source: z.string().min(1).optional(),
    checker: z.string().min(1).optional(),
    date: z.iso.date().optional(),
  })
  .strict()
  .superRefine((item, ctx) => {
    if (item.status === "open") return;
    for (const field of CHECKED_ITEM_FIELDS) {
      if (item[field] === undefined) {
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: `item \`${item.id}\` is \`${item.status}\` without \`${field}\`: a checked claim names the publication consulted, the checker and the day (spec 051 §5.1)`,
        });
      }
    }
  });

/** One country's check record: the claims of its guide and calendar, each with a status. */
export const CheckRecordSchema = z
  .object({
    iso2: z.string().regex(/^[A-Z]{2}$/u),
    items: z.array(CheckRecordItemSchema).min(1),
  })
  .strict()
  .superRefine((record, ctx) => {
    const seen = new Set<string>();
    record.items.forEach((item, index) => {
      if (seen.has(item.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["items", index, "id"],
          message: `item id \`${item.id}\` repeats`,
        });
      }
      seen.add(item.id);
    });
  });

export type CheckRecord = z.infer<typeof CheckRecordSchema>;

/** Split one markdown table row into its cells; `\|` is a literal pipe inside a cell. */
function tableCells(line: string): string[] {
  const inner = line
    .trim()
    .replace(/^\|/u, "")
    .replace(/(?<!\\)\|$/u, "");
  return inner
    .split(/(?<!\\)\|/u)
    .map((cell) => cell.replaceAll("\\|", "|").trim());
}

/** An empty cell, or a lone `-`, is "not given". */
function cellValue(cell: string): string | undefined {
  return cell === "" || cell === "-" ? undefined : cell;
}

/** The problems of one record file, or the parsed record. `path` is relative to `content/corridors/`. */
export function parseCheckRecord(
  path: string,
  source: string,
):
  | { readonly ok: true; readonly record: CheckRecord }
  | { readonly ok: false; readonly issues: readonly CorridorProblem[] } {
  const file = `${CORRIDOR_CONTENT_DIR}/${path}`;
  const fail = (field: string, message: string) =>
    ({
      ok: false,
      issues: [problem(file, field, "check-record", message)],
    }) as const;

  const match = new RegExp(`^${CHECK_RECORD_DIR}/([a-z]{2})\\.md$`, "u").exec(
    path,
  );
  if (match?.[1] === undefined) {
    return fail(
      "-",
      `a check record is \`${CHECK_RECORD_DIR}/{iso2}.md\` with a lowercase ISO code (spec 051 §5.1)`,
    );
  }
  const lines = source.split(/\r?\n/u);
  const header = lines.findIndex(
    (line) =>
      line.trim().startsWith("|") &&
      tableCells(line)
        .map((cell) => cell.toLowerCase())
        .join("|") === CHECK_RECORD_COLUMNS.join("|"),
  );
  if (header === -1) {
    return fail(
      "-",
      `no table with the columns ${CHECK_RECORD_COLUMNS.map((column) => `\`${column}\``).join(", ")} (spec 051 §5.1)`,
    );
  }
  const items: Record<string, string>[] = [];
  for (const [offset, line] of lines.slice(header + 2).entries()) {
    if (!line.trim().startsWith("|")) break;
    const cells = tableCells(line);
    if (cells.length !== CHECK_RECORD_COLUMNS.length) {
      return fail(
        `items[${String(offset)}]`,
        `row has ${String(cells.length)} cells; the table has ${String(CHECK_RECORD_COLUMNS.length)} columns`,
      );
    }
    const item: Record<string, string> = {};
    CHECK_RECORD_COLUMNS.forEach((column, index) => {
      const value = cellValue(cells[index] ?? "");
      if (value !== undefined) item[column] = value;
    });
    items.push(item);
  }
  const result = CheckRecordSchema.safeParse({
    iso2: match[1].toUpperCase(),
    items,
  });
  if (!result.success) {
    return {
      ok: false,
      issues: result.error.issues.map((issue) =>
        problem(
          file,
          issue.path.length === 0
            ? "-"
            : issue.path
                .map((segment, index) =>
                  typeof segment === "number"
                    ? `[${String(segment)}]`
                    : index === 0
                      ? String(segment)
                      : `.${String(segment)}`,
                )
                .join(""),
          "check-record",
          issue.message,
        ),
      ),
    };
  }
  return { ok: true, record: result.data };
}

/**
 * The guide-only destinations: `demo` destinations with no pricing record (spec 051 §2.1). Not a
 * field and never a list of codes: the absence of a record in the pricing data.
 */
export function guideOnlyDestinations(
  registry: readonly CorridorCheckDestination[],
  pricedIso2: readonly string[],
): readonly string[] {
  const priced = new Set(pricedIso2);
  return registry
    .filter((country) => country.status === "demo" && !priced.has(country.iso2))
    .map((country) => country.iso2);
}

/** The committed pricing data's destinations, the default `pricedIso2`. */
const COMMITTED_PRICED_ISO2: readonly string[] = DESTINATION_PRICING.map(
  (destination) => destination.countryIso2,
);

/**
 * Rule 21, `check-record`, over a corpus: record defects, approved guides with open items, and
 * guide-only destinations' guide files with no record. Reads guide files by their path facts, so a
 * file that fails `parses` is still held to its record.
 */
function checkRecordProblems(corpus: CorridorCorpus): CorridorProblem[] {
  const problems: CorridorProblem[] = [];
  const registry = corpus.registry ?? COUNTRIES;
  const isApproved = corpus.isApproved ?? ledgerApproved;
  const known = new Set(registry.map((country) => country.iso2));
  const records = new Map<string, { file: string; record: CheckRecord }>();

  for (const recordFile of corpus.checkRecords ?? []) {
    const parsed = parseCheckRecord(recordFile.path, recordFile.source);
    if (!parsed.ok) {
      problems.push(...parsed.issues);
      continue;
    }
    const file = `${CORRIDOR_CONTENT_DIR}/${recordFile.path}`;
    if (!known.has(parsed.record.iso2)) {
      problems.push(
        problem(
          file,
          "-",
          "check-record",
          `\`${parsed.record.iso2}\` is not a destination of the registry`,
        ),
      );
      continue;
    }
    records.set(parsed.record.iso2, { file, record: parsed.record });
  }

  const guideOnly = new Set(
    guideOnlyDestinations(registry, corpus.pricedIso2 ?? COMMITTED_PRICED_ISO2),
  );
  for (const guide of corpus.files) {
    const facts = corridorPathFacts(guide.path);
    if (facts === undefined) continue;
    const file = `${CORRIDOR_CONTENT_DIR}/${guide.path}`;
    const entry = records.get(facts.iso2);
    if (entry === undefined) {
      if (guideOnly.has(facts.iso2)) {
        problems.push(
          problem(
            file,
            "-",
            "check-record",
            `\`${facts.iso2}\` is a guide-only destination (demo, no pricing record) and has no check record \`${CORRIDOR_CONTENT_DIR}/${CHECK_RECORD_DIR}/${facts.iso2.toLowerCase()}.md\`: every date, custom and delivery claim is listed there before the guide can be approved (spec 051 §2.2)`,
          ),
        );
      }
      continue;
    }
    const open = entry.record.items.filter((item) => item.status === "open");
    if (open.length > 0 && isApproved(file, facts.locale, guide.source)) {
      problems.push(
        problem(
          file,
          "-",
          "check-record",
          `is approved in the review ledger while ${entry.file} has ${String(open.length)} open item(s) (${open.map((item) => item.id).join(", ")}): approval follows the check (spec 051 §2.2)`,
        ),
      );
    }
  }
  return problems;
}

/**
 * The claim, scale and price-literal patterns live in `src/config/honesty.ts` since spec 041 §2
 * ("One list, two readers"; TASK-182): `pnpm pages:check` reads the same list, so they were moved
 * there, not copied. `PRICE_LITERAL_PATTERN` is re-exported for `seed/check.ts`, which imported it
 * from here first.
 */
export { PRICE_LITERAL_PATTERN };

/* -------------------------------------------------------------------------- */
/* The rules.                                                                 */
/* -------------------------------------------------------------------------- */

interface ParsedFile {
  /** Repo-relative path. */
  readonly file: string;
  /** Path relative to `content/corridors/`. */
  readonly path: string;
  readonly content: CountryLocaleContentBase;
}

/** Everything a file's copy is made of, as one string: the gate greps copy, not markup. */
function proseOf(content: CountryLocaleContentBase): string {
  return [
    content.seoTitle ?? "",
    content.seoDescription ?? "",
    content.h1,
    content.intro,
    content.localFlowers,
    content.taboos,
    ...content.faq.flatMap((item) => [item.q, item.a]),
    content.body,
  ].join("\n");
}

function problem(
  file: string,
  field: string,
  rule: CorridorCheckRule,
  message: string,
): CorridorProblem {
  return { file, field, rule, message };
}

/**
 * The twenty-one rules over a corpus value. Pure: same corpus in, same problems out, in file order
 * then rule order, with the corpus-wide `check-record` problems last. The optional corpus fields
 * default to committed data imported as modules; nothing here reads a file.
 */
export function checkCorridorCorpus(
  corpus: CorridorCorpus,
): readonly CorridorProblem[] {
  const problems: CorridorProblem[] = [];
  const parsed: ParsedFile[] = [];
  const names = mergeNames(corpus.names);
  const registry = corpus.registry ?? COUNTRIES;
  const vocabulary = corpus.vocabulary ?? COUNTRY_VOCABULARY;

  /* 1. parses ------------------------------------------------------------ */
  for (const file of corpus.files) {
    const repoPath = `${CORRIDOR_CONTENT_DIR}/${file.path}`;
    const result = parseCorridorContentShape(file.path, file.source);
    if (!result.ok) {
      for (const issue of result.issues) {
        problems.push(
          problem(issue.file, issue.field, "parses", issue.message),
        );
      }
      continue;
    }
    parsed.push({ file: repoPath, path: file.path, content: result.content });
  }

  for (const entry of parsed) {
    const { file, content } = entry;
    const prose = proseOf(content);

    /* 2. source-human --------------------------------------------------- */
    if (content.source !== "human") {
      problems.push(
        problem(
          file,
          "source",
          "source-human",
          "corridor copy is never machine-drafted, not even noindexed (plan/02 §12)",
        ),
      );
    }

    /* 3. body-word-floor ------------------------------------------------ */
    const bodyWords = wordCount(content.body);
    if (bodyWords < BODY_WORD_MIN) {
      problems.push(
        problem(
          file,
          "body",
          "body-word-floor",
          `body is ${String(bodyWords)} words; at least ${String(BODY_WORD_MIN)} country-specific words are required (plan/02 §5.1)`,
        ),
      );
    }

    /* 4. intro-word-range ----------------------------------------------- */
    const introWords = wordCount(content.intro);
    if (introWords < INTRO_WORD_MIN || introWords > INTRO_WORD_MAX) {
      problems.push(
        problem(
          file,
          "intro",
          "intro-word-range",
          `intro is ${String(introWords)} words; ${String(INTRO_WORD_MIN)}–${String(INTRO_WORD_MAX)} are required (plan/02 §5.2)`,
        ),
      );
    }

    /* 5. token-distinctness --------------------------------------------- */
    for (const other of parsed) {
      if (other === entry || other.content.locale !== content.locale) continue;
      const distinctness = shingleDistinctness(
        content.body,
        other.content.body,
      );
      if (distinctness < SHINGLE_DISTINCTNESS_MIN) {
        problems.push(
          problem(
            file,
            "body",
            "token-distinctness",
            `body scores ${distinctness.toFixed(3)} shingle distinctness against ${other.file}; ${SHINGLE_DISTINCTNESS_MIN.toFixed(2)} is the floor (1 − |S∩S'| / |S∪S'| over the sets of contiguous ${String(SHINGLE_SIZE)}-token shingles; plan/02 §5.2, spec 007 §14 A4)`,
          ),
        );
      }
    }

    /* 6. faq-count ------------------------------------------------------ */
    if (content.faq.length < FAQ_MIN || content.faq.length > FAQ_MAX) {
      problems.push(
        problem(
          file,
          "faq",
          "faq-count",
          `faq has ${String(content.faq.length)} item(s); ${String(FAQ_MIN)}–${String(FAQ_MAX)} are required (plan/02 §5.2)`,
        ),
      );
    }

    /* 7. faq-country-specific ------------------------------------------- */
    if (content.faq.length > 0) {
      const terms = termsFor(content.iso2, names, vocabulary);
      const specific = content.faq.filter((item) =>
        terms.some((term) => containsTerm(item.q, term)),
      ).length;
      const share = specific / content.faq.length;
      if (share < COUNTRY_SPECIFIC_FAQ_MIN_SHARE) {
        problems.push(
          problem(
            file,
            "faq",
            "faq-country-specific",
            `${String(specific)} of ${String(content.faq.length)} FAQ questions name the country, one of its cities, its language, its currency or one of its occasions; at least ${String(COUNTRY_SPECIFIC_FAQ_MIN_SHARE * 100)}% must (plan/02 §5.2)`,
          ),
        );
      }
    }

    /* 8. seo-title ------------------------------------------------------ */
    if (content.seoTitle === undefined) {
      problems.push(
        problem(
          file,
          "seoTitle",
          "seo-title",
          "seoTitle is absent (plan/02 §5.3)",
        ),
      );
    } else if (content.seoTitle.length > SEO_TITLE_MAX) {
      problems.push(
        problem(
          file,
          "seoTitle",
          "seo-title",
          `seoTitle is ${String(content.seoTitle.length)} characters; the limit is ${String(SEO_TITLE_MAX)} (plan/02 §5.3)`,
        ),
      );
    }

    /* 9. seo-description ------------------------------------------------ */
    if (content.seoDescription === undefined) {
      problems.push(
        problem(
          file,
          "seoDescription",
          "seo-description",
          "seoDescription is absent (plan/02 §5.3)",
        ),
      );
    } else if (content.seoDescription.length > SEO_DESCRIPTION_MAX) {
      problems.push(
        problem(
          file,
          "seoDescription",
          "seo-description",
          `seoDescription is ${String(content.seoDescription.length)} characters; the limit is ${String(SEO_DESCRIPTION_MAX)} (plan/02 §5.3)`,
        ),
      );
    }

    /* 19. dash-in-head (spec 007 §14 A-founder-2026-10-15a, AC-36) ------- */
    // Run here, beside the other head fields; reported under rule 19.
    for (const [field, value] of [
      ["seoTitle", content.seoTitle],
      ["seoDescription", content.seoDescription],
      ...content.faq.map(
        (item, index) => [`faq[${String(index)}].q`, item.q] as const,
      ),
    ] as const) {
      if (value === undefined) continue;
      const found = headDashesIn(value);
      if (found.length === 0) continue;
      problems.push(
        problem(
          file,
          field,
          "dash-in-head",
          `${JSON.stringify(value)} carries ${describeHeadDashes(found)}: it reaches the \`<title>\`, the meta description or the \`FAQPage\` \`Question.name\`, so it takes a colon or a full stop (spec 007 §14 A-founder-2026-10-15a)`,
        ),
      );
    }

    /* 10. own-slug-in-body ---------------------------------------------- */
    const own = registry.find((country) => country.iso2 === content.iso2);
    const ownSlugs: readonly string[] =
      own === undefined ? [] : Object.values(own.slugs);
    for (const slug of new Set(ownSlugs)) {
      if (containsSlugAsUrl(content.body, slug)) {
        problems.push(
          problem(
            file,
            "body",
            "own-slug-in-body",
            `body prose contains the country's own URL slug \`${slug}\`; a slug is a URL, not a word (plan/02 §5.3)`,
          ),
        );
      }
    }

    /* 11. other-country-in-body ----------------------------------------- */
    problems.push(
      ...otherCountryProblems(file, content.iso2, content.body, {
        registry,
        names,
        vocabulary,
      }),
    );

    /* 12. banned-words --------------------------------------------------- */
    for (const word of bannedVoiceWordsIn(prose)) {
      problems.push(
        problem(
          file,
          "-",
          "banned-words",
          `copy uses the banned word \`${word}\`: we speak in the first person (spec 004 §14 A5, docs/design/README.md §Voice)`,
        ),
      );
    }

    /* 13. guide-claims --------------------------------------------------- */
    if (content.state === "guide") {
      for (const claim of CLAIM_PATTERNS) {
        const match = claim.pattern.exec(prose);
        if (match !== null) {
          problems.push(
            problem(
              file,
              "-",
              "guide-claims",
              `guide copy makes a ${claim.label} claim (\`${match[0].trim()}\`); a guide-state page has no florist, no cutoff and no delivery yet (spec 007 §8, AC-19)`,
            ),
          );
        }
      }
    }

    /* 14. scale-claim ---------------------------------------------------- */
    const scale = SCALE_CLAIM_PATTERN.exec(prose);
    if (scale !== null) {
      problems.push(
        problem(
          file,
          "-",
          "scale-claim",
          `copy makes a digit-bearing claim of scale (\`${scale[0].trim()}\`); we count nothing we cannot show (plan/10 §3)`,
        ),
      );
    }

    /* 15. price-literal -------------------------------------------------- */
    const price = PRICE_LITERAL_PATTERN.exec(prose);
    if (price !== null) {
      problems.push(
        problem(
          file,
          "-",
          "price-literal",
          `copy contains a price literal (\`${price[0].trim()}\`); prices are data and are formatted by formatMoney (CLAUDE.md, plan/07 §4)`,
        ),
      );
    }

    /* 16. live-operations ------------------------------------------------ */
    if (
      content.state === "live" &&
      isCountryIso2(content.iso2) &&
      !hasCompleteOperations(content.iso2)
    ) {
      problems.push(
        problem(
          file,
          "state",
          "live-operations",
          `\`${content.iso2}\` has no complete \`operations\` block in src/config/countries.ts, so a live page would render a cutoff nobody agreed to (spec 007 §5.1)`,
        ),
      );
    }

    /* 17. en-gb-overrides ------------------------------------------------ */
    if (content.extends !== undefined) {
      const base = parsed.find(
        (candidate) =>
          candidate.content.locale === content.extends &&
          candidate.content.iso2 === content.iso2 &&
          candidate.content.state === content.state,
      );
      if (base === undefined) {
        problems.push(
          problem(
            file,
            "extends",
            "en-gb-overrides",
            `extends \`${content.extends}\`, which has no file for ${content.iso2}/${content.state}`,
          ),
        );
      } else {
        const baseAnswers = new Set(
          base.content.faq.map((item) => item.a.trim()),
        );
        const overridden = content.faq.filter(
          (item) => !baseAnswers.has(item.a.trim()),
        ).length;
        const missing: string[] = [];
        if (content.seoTitle === base.content.seoTitle)
          missing.push("seoTitle");
        if (content.seoDescription === base.content.seoDescription) {
          missing.push("seoDescription");
        }
        if (overridden < EN_GB_FAQ_OVERRIDE_MIN) {
          missing.push(
            `${String(EN_GB_FAQ_OVERRIDE_MIN)} FAQ answers (found ${String(overridden)})`,
          );
        }
        if (missing.length > 0) {
          problems.push(
            problem(
              file,
              "extends",
              "en-gb-overrides",
              `inherits \`${content.extends}\` without overriding ${missing.join(", ")}; the two English pages must genuinely differ (plan/02 §4.2, spec 007 §6 (b))`,
            ),
          );
        }
      }
    }

    /* 18. related-targets ------------------------------------------------ */
    for (const target of content.relatedIso2) {
      if (!isCountryIso2(target)) {
        problems.push(
          problem(
            file,
            "relatedIso2",
            "related-targets",
            `relatedIso2 names \`${target}\`, which is not a destination`,
          ),
        );
        continue;
      }
      const reciprocal = parsed.find(
        (candidate) =>
          candidate.content.iso2 === target &&
          candidate.content.locale === content.locale &&
          candidate.content.state === content.state,
      );
      if (reciprocal === undefined) continue;
      if (reciprocal.content.relatedIso2.includes(content.iso2)) continue;
      // Spec 007 §14 A3: reciprocity is owed only where the target can still pay it. A target
      // already naming `RELATED_MAX` others has nothing free to give back, and forcing the edge
      // would mean evicting one of its own authored neighbours — which is why a one-way edge onto
      // a full target is the corpus's shape, not its defect. A target with a free slot that does
      // not name the source back is an authoring omission, and that is what this reports.
      if (reciprocal.content.relatedIso2.length < RELATED_MAX) {
        problems.push(
          problem(
            file,
            "relatedIso2",
            "related-targets",
            `relatedIso2 names \`${target}\`, whose own file ${reciprocal.file} does not name \`${content.iso2}\` back and has a free slot (${String(reciprocal.content.relatedIso2.length)} of ${String(RELATED_MAX)} used); reciprocity is required wherever the target can carry it (spec 007 AC-18, §14 A3)`,
          ),
        );
      }
    }

    /* 20. guide-sections (spec 051 §2.2, AC-9) -------------------------- */
    const sections = guideSectionCount(content.body);
    if (sections < GUIDE_SECTIONS_MIN) {
      problems.push(
        problem(
          file,
          "body",
          "guide-sections",
          `body has ${String(sections)} \`##\` section(s); at least ${String(GUIDE_SECTIONS_MIN)} are required: the dates that matter, flower customs and taboos, how delivery works there, what we can honestly tell you today (spec 051 §2.2)`,
        ),
      );
    }
  }

  /* 21. check-record (spec 051 §2.2, §5.1, AC-9) -------------------------- */
  problems.push(...checkRecordProblems(corpus));

  return problems;
}

/* -------------------------------------------------------------------------- */
/* The published-set summary (spec 007 §11).                                  */
/* -------------------------------------------------------------------------- */

/**
 * One row of the summary (spec 007 §11, spec 051 §11): per locale, the guide files, the files
 * approved in the ledger, the check records with an `open` item, the pages that exist and the
 * pages that are indexable.
 *
 * "Exists" is the data half of `corridorPageExists()`: a parsed file for a destination that is
 * `live` or `guidePublished`. "Indexable" adds the file's approval and `isLocaleIndexable()`; the
 * deployment term (`isIndexingEnvironment()`) is left out on purpose, because the summary
 * describes the set the repository would publish, not one deployment.
 */
export interface CorridorSummaryRow {
  readonly locale: string;
  readonly guideFiles: number;
  readonly approved: number;
  readonly recordsWithOpenItems: number;
  readonly existingPages: number;
  readonly indexablePages: number;
  readonly countries: readonly string[];
}

export function corridorSummaryRows(
  corpus: CorridorCorpus,
): readonly CorridorSummaryRow[] {
  const registry = corpus.registry ?? COUNTRIES;
  const isApproved = corpus.isApproved ?? ledgerApproved;
  const localeIndexable = corpus.isLocaleIndexable ?? isLocaleIndexable;
  const published = new Set(
    registry
      .filter((country) => country.status === "live" || country.guidePublished)
      .map((country) => country.iso2),
  );
  const openRecords = new Set(
    (corpus.checkRecords ?? []).flatMap((file) => {
      const parsed = parseCheckRecord(file.path, file.source);
      return parsed.ok &&
        parsed.record.items.some((item) => item.status === "open")
        ? [parsed.record.iso2]
        : [];
    }),
  );
  return launchLocales.map((locale) => {
    const parsed = corpus.files.flatMap((file) => {
      const result = parseCorridorContentShape(
        file.path,
        file.source,
        isApproved,
      );
      return result.ok && result.content.locale === locale
        ? [result.content]
        : [];
    });
    const countries = [
      ...new Set(parsed.map((content) => content.iso2)),
    ].sort();
    const existing = parsed.filter((content) => published.has(content.iso2));
    return {
      locale,
      guideFiles: parsed.length,
      approved: parsed.filter((content) => content.reviewed).length,
      recordsWithOpenItems: countries.filter((iso2) => openRecords.has(iso2))
        .length,
      existingPages: existing.length,
      indexablePages: localeIndexable(locale)
        ? existing.filter((content) => content.reviewed).length
        : 0,
      countries,
    };
  });
}

/** The markdown table CI writes to the step summary. */
export function corridorSummary(corpus: CorridorCorpus): string {
  const rows = corridorSummaryRows(corpus);
  return [
    "| locale | guide files | approved | records with open items | existing pages | indexable pages | countries |",
    "|---|---:|---:|---:|---:|---:|---|",
    ...rows.map(
      (row) =>
        `| \`${row.locale}\` | ${String(row.guideFiles)} | ${String(row.approved)} | ${String(row.recordsWithOpenItems)} | ${String(row.existingPages)} | ${String(row.indexablePages)} | ${row.countries.length === 0 ? "-" : row.countries.join(", ")} |`,
    ),
  ].join("\n");
}

/* -------------------------------------------------------------------------- */
/* CLI.                                                                       */
/* -------------------------------------------------------------------------- */

async function main(argv: readonly string[]): Promise<number> {
  const root = resolve(
    argv.find((argument) => !argument.startsWith("--")) ??
      fileURLToPath(new URL("..", import.meta.url)),
  );
  const corpus = readCorridorCheckCorpus(root);
  const problems = checkCorridorCorpus(corpus);

  if (problems.length > 0) {
    console.error(
      `${CLI_NAME} failed with ${String(problems.length)} problem(s) in ${String(new Set(problems.map((entry) => entry.rule)).size)} of ${String(CORRIDOR_CHECK_RULES.length)} rules:`,
    );
    console.error(formatCorridorProblems(problems));
  } else {
    console.log(
      `${CLI_NAME}: ${String(corpus.files.length)} corridor file(s), all ${String(CORRIDOR_CHECK_RULES.length)} rules clean.`,
    );
  }

  if (argv.includes("--summary")) {
    const summary = corridorSummary(corpus);
    console.log(summary);
    const summaryPath = process.env["GITHUB_STEP_SUMMARY"];
    if (summaryPath !== undefined && summaryPath !== "") {
      const { appendFileSync } = await import("node:fs");
      appendFileSync(
        summaryPath,
        [
          "",
          `### \`${CLI_NAME}\` — ${problems.length === 0 ? "clean" : `${String(problems.length)} problem(s)`}`,
          "",
          summary,
          "",
          ...(problems.length > 0
            ? ["```", formatCorridorProblems(problems), "```", ""]
            : []),
        ].join("\n"),
      );
    }
  }

  return corridorCheckExitCode(problems);
}

if (
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
) {
  process.exitCode = await main(process.argv.slice(2));
}
