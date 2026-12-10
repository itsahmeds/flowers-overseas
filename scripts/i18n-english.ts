/**
 * The English detector and the message walk of AC-53 (a) and (d) (spec 003 §14
 * A-orchestrator-2026-12-10c, AC-53, AC-54, AC-55; TASK-625, TASK-631).
 *
 * German and Polish are machine-translated; a page in either must not show English. Three readers
 * share the one rule here, so they cannot drift:
 *
 *  - `tests/unit/i18n-no-english-de-pl.test.ts` (T-53) walks the committed tree;
 *  - `pnpm i18n:check` check 12 (AC-55) refuses a locale in another language that is
 *    `shown: true` while this walk reports a message of it;
 *  - the built-site crawl (`scripts/i18n-crawl.ts`, T-54) runs `englishRun` over every text node.
 *
 * **The detector** (AC-53 (d)): a run of four or more consecutive words, lower-cased, of which two
 * or more are in the closed list `ENGLISH_MARKERS`. `{…}` arguments, URLs and the names given are
 * dropped first; a run ends at punctuation, so a list of short labels is not one run.
 *
 * **The message walk** (AC-53 (a), (d)): every `en` key, resolved in the locale (English where the
 * locale has no value), is a finding when it is byte-identical to English and the draft policy's
 * `identical` list gives no reason from `NO_ENGLISH_IDENTICAL_REASONS` (a `held` value is English
 * held back, so it counts), and when its rendered prose trips the detector (a `name` entry is
 * exempt: a brand or proper name is the same in every language).
 */
import { type IdenticalEntry, icuProse } from "./i18n-check-drafts.ts";

/** AC-53 (d)'s closed list of English function words. */
export const ENGLISH_MARKERS: ReadonlySet<string> = new Set([
  "the",
  "and",
  "your",
  "you",
  "our",
  "with",
  "this",
  "that",
  "are",
  "of",
  "for",
  "from",
  "is",
  "have",
  "has",
  "it's",
  "can't",
]);

/** The words a run needs, and the markers among them, for the detector to flag it. */
const RUN_WORDS = 4;
const RUN_MARKERS = 2;

/**
 * The first run of four or more consecutive words, two or more of them English markers, or
 * `undefined`. `{…}` arguments and URLs are dropped first, and so are the `names` given (brand and
 * product names); a run ends at punctuation, so a list of short labels is not one run.
 */
export function englishRun(
  text: string,
  names: readonly string[] = [],
): string | undefined {
  let prose = text.replaceAll(/https?:\/\/\S+/gu, " ");
  for (const name of names) {
    if (name !== "") prose = prose.replaceAll(name, " ");
  }
  while (/\{[^{}]*\}/u.test(prose)) {
    prose = prose.replaceAll(/\{[^{}]*\}/gu, " ");
  }
  for (const run of prose.replaceAll("’", "'").split(/[^\p{L}\p{N}'\s-]+/u)) {
    const words = run.toLowerCase().split(/\s+/u).filter(Boolean);
    if (words.length < RUN_WORDS) continue;
    if (
      words.filter((word) => ENGLISH_MARKERS.has(word)).length >= RUN_MARKERS
    ) {
      return run.trim();
    }
  }
  return undefined;
}

/** The `identical` reasons that let a value stay byte-identical to English (AC-53 (a)). */
export const NO_ENGLISH_IDENTICAL_REASONS: ReadonlySet<string> = new Set([
  "name",
  "same-word",
  "icu-only",
]);

/** The allowed `identical` reason of `key` in `entries`, or `undefined`. */
export function allowedIdenticalReason(
  entries: readonly IdenticalEntry[],
  key: string,
): string | undefined {
  const entry = entries.find((candidate) => candidate.key === key);
  return entry !== undefined && NO_ENGLISH_IDENTICAL_REASONS.has(entry.reason)
    ? entry.reason
    : undefined;
}

export interface MessageWalkInput {
  /** Every `en` key and its value. */
  readonly sourceFlat: ReadonlyMap<string, string>;
  /** The locale's resolved value of a key, or `undefined` (English then fills it in). */
  readonly valueOf: (key: string) => string | undefined;
  /** The draft policy's `identical` list for the locale (empty for a run with no policy). */
  readonly identical: readonly IdenticalEntry[];
}

export interface EnglishMessages {
  /** AC-53 (a): keys whose value is English, byte for byte, with no allowed reason. */
  readonly identical: readonly string[];
  /** AC-53 (d): keys whose rendered prose trips the detector. */
  readonly detected: readonly string[];
}

/** AC-53 (a) and (d) over one locale's messages, keys in `en`'s order. */
export function englishMessages(input: MessageWalkInput): EnglishMessages {
  const identical: string[] = [];
  const detected: string[] = [];
  for (const [key, enValue] of input.sourceFlat) {
    const value = input.valueOf(key) ?? enValue;
    const reason = allowedIdenticalReason(input.identical, key);
    if (value === enValue && reason === undefined) identical.push(key);
    if (reason !== "name" && englishRun(icuProse(value)) !== undefined) {
      detected.push(key);
    }
  }
  return { identical, detected };
}
