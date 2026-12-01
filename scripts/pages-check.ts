/**
 * `pnpm pages:check` — the info-page honesty gate (spec 041 §2 "The honesty gate", §11, AC-5,
 * AC-16, AC-30; TASK-182).
 *
 * ```
 * pnpm pages:check            # exit 0 on a clean tree, one line per problem otherwise
 * pnpm pages:check --summary  # also print the page × locale table to the step summary (§11)
 * ```
 *
 * Every content file under `content/pages/` and `content/legal/` is read, and each problem is one
 * line naming the file, the field and the rule. The rules:
 *
 * | rule | fails when |
 * |---|---|
 * | `parses` | the name, the frontmatter or its shape does not parse (AC-3) |
 * | `seo-title` / `seo-description` | the title is over 60, the description over 155 characters |
 * | `review-field` | a `reviewed`, `reviewedBy` or `reviewedAt` field: review is the ledger's (spec 012b AC-31) |
 * | `source-human` | `source: machine` in an `en` or `en-gb` file |
 * | `faq-count` | the help page's questions are outside 10–14 |
 * | `banned-words` | one of the nine words of `src/config/voice.ts`, in any prose |
 * | `relay-language` | a `RELAY_PATTERNS` match in any prose; `honestyAllow` never exempts one |
 * | `scale-claim` / `price-literal` | a digit-bearing claim of scale or a price literal |
 * | `trust-claims` | a trust page claims delivery timing, a cutoff, a delivery date, a florist count, a rating, a review or a delivery photo outside a sentence its `honestyAllow` lists |
 * | `honesty-allow-unused` | an `honestyAllow` entry matches no sentence, or a sentence that trips no claim pattern |
 * | `freshness-days` | a sentence states a number of days of freshness, or "7-day" (AC-16) |
 * | `florist-faq-count` | the florists' landing has questions outside 8–10 (spec 011 §2) |
 * | `florist-landing-blocks` | the florists' landing's sections are not §2's blocks in §2's order (spec 011 AC-2) |
 * | `walkthrough-words` | the walkthrough carries under 350 words of prose beyond its screens (spec 011 §6, AC-7) |
 * | `business-faq-count` | the business page has questions outside 6 to 10 (spec 048 §2, AC-7) |
 * | `business-words` | the business page's `en` file carries under 400 words of prose (spec 048 §6, AC-7) |
 *
 * Spec 011's florists family (TASK-210) keeps every rule above but `relay-language`: its pages
 * address florists, whose own work is accepting and declining orders, and its routes are listed in
 * `RELAY_EXEMPT` as non-buyer routes. The nine banned words, "partner" among them, still fail
 * (spec 011 §13 Q11).
 *
 * The claim, scale and price-literal patterns are `src/config/honesty.ts`'s, the list
 * `corridor:check` reads too (spec 041 §2 "One list, two readers"). Legal documents are exempt
 * from the claim patterns (a contract has to name delivery dates and refunds) and keep the
 * word, relay, scale and price rules.
 *
 * Pure over a corpus value (`checkInfoCorpus`), so the cases in `tests/unit/pages-check.test.ts`
 * are small overlays on the committed files. No clock, no network, no database.
 */
import { appendFileSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import {
  CLAIM_PATTERNS,
  PRICE_LITERAL_PATTERN,
  SCALE_CLAIM_PATTERN,
  relayExemptRoute,
  relayMatches,
  sentencesOf,
} from "../src/config/honesty.ts";
import { infoPage } from "../src/config/info-pages.ts";
import {
  LAUNCH_LOCALE_DATA,
  PSEUDO_LOCALE_DATA,
} from "../src/config/locales.data.ts";
import { guaranteeTextViolations } from "../src/config/freshness-claim.ts";
import { bannedVoiceWordsIn } from "../src/config/voice.ts";
import { readInfoContent } from "../src/modules/content/corpus-files.ts";
import { getFileReviewIndex } from "../src/modules/i18n/file-review.ts";
import {
  type InfoSourceFile,
  type ParsedInfoFile,
  infoFilePath,
  parseInfoFile,
} from "../src/modules/content/parse.ts";
import {
  INFO_FAQ_MAX,
  INFO_FAQ_MIN,
  type HonestyAllow,
} from "../src/modules/content/schemas.ts";

const CLI_NAME = "pages:check";

export const PAGES_CHECK_RULES = [
  "parses",
  "seo-title",
  "seo-description",
  "review-field",
  "source-human",
  "faq-count",
  "banned-words",
  "relay-language",
  "scale-claim",
  "price-literal",
  "trust-claims",
  "honesty-allow-unused",
  "freshness-days",
  "florist-faq-count",
  "florist-landing-blocks",
  "walkthrough-words",
  "business-faq-count",
  "business-words",
] as const;
export type PagesCheckRule = (typeof PAGES_CHECK_RULES)[number];

/** The florists' landing's question band (spec 011 §2: 8–10 visible questions). */
export const FLORIST_FAQ_MIN = 8;
export const FLORIST_FAQ_MAX = 10;

/** Spec 011 §6 "Thin-content risk": the walkthrough's prose beyond its screens. */
export const WALKTHROUGH_MIN_WORDS = 350;

/** Spec 048 §2: the business page's visible questions. */
export const BUSINESS_FAQ_MIN = 6;
export const BUSINESS_FAQ_MAX = 10;

/** Spec 048 §6 "Thin-content risk": the business page's prose in `en`. */
export const BUSINESS_MIN_WORDS = 400;

/** The words of a page's prose: the intro, every section's body and items, and the FAQ. */
function proseWords(content: {
  readonly intro?: string | undefined;
  readonly sections: readonly {
    readonly body?: string | undefined;
    readonly items?:
      readonly { readonly title: string; readonly text: string }[] | undefined;
  }[];
  readonly faq?:
    readonly { readonly q: string; readonly a: string }[] | undefined;
}): number {
  return wordCount(
    [
      content.intro ?? "",
      ...content.sections.flatMap((section) => [
        section.body ?? "",
        ...(section.items ?? []).map((item) => `${item.title} ${item.text}`),
      ]),
      ...(content.faq ?? []).map((item) => `${item.q} ${item.a}`),
    ].join(" "),
  );
}

/**
 * The landing's sections, in §2's order (AC-2): what we do, what you do, what you receive (the
 * payout example), when you are paid, what we never ask for, how an order reaches you, the
 * questions, talk to us first, where we start. The heading, intro, calls to action and status line
 * come before them and the closing call to action after; neither is a section.
 */
export const FLORIST_LANDING_SECTION_IDS = [
  "what-we-do",
  "what-you-do",
  "receive",
  "paid",
  "never",
  "steps",
  "questions",
  "talk",
  "start",
] as const;

/** Words of prose: whitespace-separated tokens. */
export function wordCount(text: string): number {
  return text.split(/\s+/u).filter((word) => word !== "").length;
}

/** The `forFlorists` segment of a locale, the route `RELAY_EXEMPT` names. */
function floristSegment(locale: string): string | undefined {
  return [...LAUNCH_LOCALE_DATA, ...PSEUDO_LOCALE_DATA].find(
    (entry) => entry.code === locale,
  )?.pathSegments.forFlorists;
}

export interface PagesCheckProblem {
  readonly file: string;
  readonly field: string;
  readonly rule: PagesCheckRule;
  readonly message: string;
}

/** A strict schema's refusal of a review field (spec 012b §2.9, AC-31). */
const REVIEW_FIELD = /^Unrecognized keys?: .*"reviewed(?:By|At)?"/u;

/** The parse issue, mapped to the rule it breaks. */
function ruleForIssue(field: string, message: string): PagesCheckRule {
  if (field === "seoTitle") return "seo-title";
  if (field === "seoDescription") return "seo-description";
  if (REVIEW_FIELD.test(message)) return "review-field";
  return "parses";
}

/** Every prose field of a parsed file, as `[field, text]` pairs. */
function proseOf(file: ParsedInfoFile): readonly (readonly [string, string])[] {
  if (file.kind === "extends") return [];
  const content = file.content;
  const fields: [string, string][] = [
    ["seoTitle", content.seoTitle],
    ["seoDescription", content.seoDescription],
    ["h1", content.h1],
  ];
  if (file.kind === "legal") {
    const legal = file.content;
    fields.push(["body", file.body]);
    legal.changeLog.forEach((entry, index) => {
      fields.push([`changeLog.${String(index)}.summary`, entry.summary]);
    });
    (legal.links ?? []).forEach((link, index) => {
      fields.push([`links.${String(index)}.label`, link.label]);
    });
    for (const [group, labels] of Object.entries(legal.labels ?? {})) {
      for (const [name, text] of Object.entries(labels ?? {})) {
        fields.push([`labels.${group}.${name}`, text]);
      }
    }
    if (legal.interim !== undefined) {
      fields.push(["interim.heading", legal.interim.heading]);
    }
    return fields;
  }
  const trust = file.content;
  if (trust.intro !== undefined) fields.push(["intro", trust.intro]);
  trust.sections.forEach((section, index) => {
    const at = `sections.${String(index)}`;
    fields.push([`${at}.heading`, section.heading]);
    if (section.body !== undefined) fields.push([`${at}.body`, section.body]);
    (section.items ?? []).forEach((item, itemIndex) => {
      fields.push([
        `${at}.items.${String(itemIndex)}`,
        `${item.title} ${item.text}`,
      ]);
    });
    (section.bullets ?? []).forEach((bullet, bulletIndex) => {
      fields.push([`${at}.bullets.${String(bulletIndex)}`, bullet]);
    });
    if (section.caption !== undefined) {
      fields.push([`${at}.caption`, section.caption]);
    }
  });
  const labels = trust.florists;
  if (labels !== undefined) {
    const flat = (prefix: string, value: unknown): void => {
      if (typeof value === "string") fields.push([prefix, value]);
      else if (typeof value === "object" && value !== null) {
        for (const [key, inner] of Object.entries(value)) {
          flat(`${prefix}.${key}`, inner);
        }
      }
    };
    flat("florists", labels);
  }
  (trust.faq ?? []).forEach((item, index) => {
    fields.push([`faq.${String(index)}.q`, item.q]);
    fields.push([`faq.${String(index)}.a`, item.a]);
  });
  trust.links.forEach((link, index) => {
    fields.push([`links.${String(index)}.label`, link.label]);
  });
  return fields;
}

function normalise(sentence: string): string {
  return sentence.replaceAll(/\s+/gu, " ").trim();
}

/** The checks over one parsed file. */
function checkFile(file: ParsedInfoFile, path: string): PagesCheckProblem[] {
  const problems: PagesCheckProblem[] = [];
  const push = (field: string, rule: PagesCheckRule, message: string): void => {
    problems.push({ file: path, field, rule, message });
  };
  if (file.kind === "extends") return problems;

  if (
    file.content.source === "machine" &&
    (file.locale === "en" || file.locale === "en-gb")
  ) {
    push(
      "source",
      "source-human",
      "an `en` or `en-gb` file is written by a person, never machine-drafted (plan/02 §12)",
    );
  }
  if (file.kind === "trust" && file.pageId === "for-florists") {
    const count = file.content.faq?.length ?? 0;
    if (count < FLORIST_FAQ_MIN || count > FLORIST_FAQ_MAX) {
      push(
        "faq",
        "florist-faq-count",
        `the florists' landing has ${String(count)} questions; spec 011 §2 asks for ${String(FLORIST_FAQ_MIN)}–${String(FLORIST_FAQ_MAX)}`,
      );
    }
    const ids = file.content.sections.map((section) => section.id);
    if (ids.join(",") !== FLORIST_LANDING_SECTION_IDS.join(",")) {
      push(
        "sections",
        "florist-landing-blocks",
        `the landing's sections are [${ids.join(", ")}]; spec 011 §2 asks for [${FLORIST_LANDING_SECTION_IDS.join(", ")}] in that order (AC-2)`,
      );
    }
  }
  if (file.kind === "trust" && file.pageId === "how-orders-work") {
    const content = file.content;
    const words =
      wordCount(content.intro ?? "") +
      content.sections.reduce(
        (sum, section) => sum + wordCount(section.body ?? ""),
        0,
      );
    if (words < WALKTHROUGH_MIN_WORDS) {
      push(
        "sections",
        "walkthrough-words",
        `the walkthrough carries ${String(words)} words of prose beyond its screens; spec 011 §6 asks for at least ${String(WALKTHROUGH_MIN_WORDS)}, or the page is thin`,
      );
    }
  }
  if (file.kind === "trust" && file.pageId === "business") {
    const count = file.content.faq?.length ?? 0;
    if (count < BUSINESS_FAQ_MIN || count > BUSINESS_FAQ_MAX) {
      push(
        "faq",
        "business-faq-count",
        `the business page has ${String(count)} questions; spec 048 §2 asks for ${String(BUSINESS_FAQ_MIN)} to ${String(BUSINESS_FAQ_MAX)}`,
      );
    }
    const words = proseWords(file.content);
    if (file.locale === "en" && words < BUSINESS_MIN_WORDS) {
      push(
        "sections",
        "business-words",
        `the business page carries ${String(words)} words of prose; spec 048 §6 asks for at least ${String(BUSINESS_MIN_WORDS)} in \`en\`, or the page is thin`,
      );
    }
  }
  if (file.kind === "trust" && file.pageId === "help") {
    const count = file.content.faq?.length ?? 0;
    if (count < INFO_FAQ_MIN || count > INFO_FAQ_MAX) {
      push(
        "faq",
        "faq-count",
        `the help page has ${String(count)} questions; spec 041 §2 asks for 10–14`,
      );
    }
  }

  const allow: readonly HonestyAllow[] =
    file.kind === "trust"
      ? file.content.honestyAllow
      : (file.content.honestyAllow ?? []);
  const allowed = new Set(allow.map((entry) => normalise(entry.sentence)));
  const allowUsed = new Set<string>();

  for (const [field, text] of proseOf(file)) {
    for (const word of bannedVoiceWordsIn(text)) {
      push(
        field,
        "banned-words",
        `uses the banned word \`${word}\` (spec 004 §14 A5, src/config/voice.ts)`,
      );
    }
    const floristRoute =
      infoPage(file.pageId).family === "florists" &&
      relayExemptRoute(floristSegment(file.locale) ?? "");
    for (const match of floristRoute ? [] : relayMatches(text, file.locale)) {
      push(
        field,
        "relay-language",
        `relay language \`${match.match}\` (${match.id}) in "${match.sentence}"; no honestyAllow entry can exempt it (spec 041 AC-30)`,
      );
    }
    const scale = SCALE_CLAIM_PATTERN.exec(text);
    if (scale !== null) {
      push(
        field,
        "scale-claim",
        `a digit-bearing claim of scale (\`${scale[0].trim()}\`); we count nothing we cannot show`,
      );
    }
    const price = PRICE_LITERAL_PATTERN.exec(text);
    if (price !== null) {
      push(
        field,
        "price-literal",
        `a price literal (\`${price[0].trim()}\`); prices are data, formatted by formatMoney`,
      );
    }
    // The one freshness matcher (`src/config/freshness-claim.ts`, spec 009 §14 A11), never a
    // second copy: the retired "7-day" in any spelling, an ICU argument naming days, a number of
    // days beside a freshness word, and a day count beside a guarantee word.
    for (const violation of guaranteeTextViolations(text)) {
      push(
        field,
        "freshness-days",
        `states a number of days of freshness (${violation.check}: ${violation.detail}); spec 041 AC-16, spec 009 §14 A11`,
      );
    }
    if (file.kind !== "trust") continue;
    for (const sentence of sentencesOf(text)) {
      const key = normalise(sentence);
      for (const claim of CLAIM_PATTERNS) {
        const match = claim.pattern.exec(sentence);
        if (match === null) continue;
        if (allowed.has(key)) {
          allowUsed.add(key);
          continue;
        }
        push(
          field,
          "trust-claims",
          `makes a ${claim.label} claim (\`${match[0].trim()}\`) in "${key}"; list the sentence in honestyAllow with a reason, or reword it (spec 041 §2)`,
        );
      }
    }
  }

  allow.forEach((entry, index) => {
    if (!allowUsed.has(normalise(entry.sentence))) {
      push(
        `honestyAllow.${String(index)}`,
        "honesty-allow-unused",
        `"${entry.sentence}" matches no sentence that trips a claim pattern; remove the entry (spec 041 §2)`,
      );
    }
  });
  return problems;
}

/** The whole gate over a corpus value: pure, so the tests drive it with overlays. */
export function checkInfoCorpus(
  files: readonly InfoSourceFile[],
): readonly PagesCheckProblem[] {
  const problems: PagesCheckProblem[] = [];
  for (const source of files) {
    const path = infoFilePath(source.path);
    const result = parseInfoFile(
      source.path,
      source.source,
      (file, locale, text) =>
        getFileReviewIndex().reviewed("info_page_file", file, locale, text),
    );
    if (!result.ok) {
      for (const issue of result.issues) {
        problems.push({
          file: issue.file,
          field: issue.field,
          rule: ruleForIssue(issue.field, issue.message),
          message: issue.message,
        });
      }
      continue;
    }
    problems.push(...checkFile(result.file, path));
  }
  return problems;
}

/** §11's build-time table: page × locale × reviewed × (legal) inForce / lawyerReviewed. */
export function summaryTable(files: readonly InfoSourceFile[]): string {
  const rows = [
    "| page | locale | reviewed | in force | lawyer reviewed |",
    "|---|---|---|---|---|",
  ];
  for (const source of files) {
    const result = parseInfoFile(
      source.path,
      source.source,
      (file, locale, text) =>
        getFileReviewIndex().reviewed("info_page_file", file, locale, text),
    );
    if (!result.ok) continue;
    const file = result.file;
    if (file.kind === "extends") {
      rows.push(`| ${file.pageId} | ${file.locale} | extends en | | |`);
      continue;
    }
    const legal = file.kind === "legal" ? file.content : undefined;
    rows.push(
      `| ${file.pageId} | ${file.locale} | ${String(file.content.reviewed)} | ${legal === undefined ? "" : String(legal.inForce)} | ${legal === undefined ? "" : String(legal.lawyerReviewed)} |`,
    );
  }
  return `${rows.join("\n")}\n`;
}

function main(): number {
  const files = readInfoContent();
  const problems = checkInfoCorpus(files);
  if (process.argv.includes("--summary")) {
    const table = `## Info pages (spec 041 §11)\n\n${summaryTable(files)}`;
    process.stdout.write(table);
    const target = process.env["GITHUB_STEP_SUMMARY"];
    if (target !== undefined && target !== "") appendFileSync(target, table);
  }
  if (problems.length === 0) {
    process.stdout.write(
      `${CLI_NAME}: ${String(files.length)} content file(s), all ${String(PAGES_CHECK_RULES.length)} rules clean.\n`,
    );
    return 0;
  }
  process.stderr.write(
    `${CLI_NAME} failed with ${String(problems.length)} problem(s):\n`,
  );
  for (const problem of problems) {
    process.stderr.write(
      `  - ${problem.file} [${problem.field}] ${problem.rule}: ${problem.message}\n`,
    );
  }
  return 1;
}

if (
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
) {
  process.exitCode = main();
}
