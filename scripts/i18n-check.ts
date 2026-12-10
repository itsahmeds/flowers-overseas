/**
 * `pnpm i18n:check` (spec 003 §2 "Lint, checks, CI", §6 "URL pattern", §11, AC-13, AC-22;
 * TASK-040).
 *
 * The gate on translation debt. Everything it checks is a **cross-file** property that no
 * per-file schema can see — `MessagesSchema` validates one catalogue's shape, this validates the
 * catalogues, their review manifests, the code that consumes them and the URL data against each
 * other — and every fault it reports names the file and the key, so a red CI log is actionable
 * without opening an editor (AC-22).
 *
 * ```
 * pnpm i18n:check [--messages-dir messages] [--src src] [--registry <file.json>]
 *                   [--scope <file.json>] [--policy <file.json>] [--summary]
 * ```
 *
 * Exit 0 when the tree is clean; exit 1 with one line per problem otherwise. The flags exist so
 * the unit suite can point the checks at a fixture tree in a child process (the spec 001 validator
 * style, `tests/fixtures/i18n/_cases/`) instead of mutating the committed catalogues.
 *
 * ## The checks
 *
 * 1. **Key sets agree after fallback resolution** — every `en` key must resolve to a string for
 *    every registry locale, and no locale may define a key `en` does not have. Resolution is
 *    `resolveCatalogue()` itself, injected with a disk-backed `MessageSource`, so the check
 *    measures the merge the application performs and not a second implementation of it. The fault
 *    this catches in practice is a **shadowed branch**: `de.json` giving `errors.notFound` a
 *    string where `en.json` has an object silently deletes `errors.notFound.heading` for German
 *    readers, and nothing else in the pipeline notices.
 * 2. **Unused keys** — an `en` key that no code reads is dead weight in the payload budget (§6)
 *    and a translation somebody will pay for. `meta.retained: true` in `messages/en.meta.json` is
 *    the only escape (`plan/03` §5). See "the usage heuristic" below.
 * 3. **ICU syntax** — every value in every catalogue is parsed with
 *    `@formatjs/icu-messageformat-parser`, the parser `next-intl` formats with, so a message that
 *    parses here cannot throw at render time. `requiresOtherClause` is on: a plural or select with
 *    no `other` branch is a runtime error, not a style choice.
 * 4. **Argument sets agree** — a translation must take the same arguments as its `en` source,
 *    each of the same kind. A `de` value that drops `{language}`, renames it, or replaces a
 *    `plural` argument with a bare placeholder renders wrongly or throws; both are caught here
 *    rather than by a buyer. Tags are part of the set, **counted** (spec 004 §14
 *    A-founder-2026-10-14d clause 4): a `de` heading whose value lacks the italic phrase's `<em>`
 *    pair, or adds a second one, fails like a dropped argument.
 * 5. **Redundant overrides** — `en-gb` is a *thin* override (§13 Q5): a key whose value is
 *    byte-identical to the value it would inherit is noise that hides the real diff. Only locales
 *    that share their fallback's primary language are subject to it. A `de` or `pl` value equal to
 *    `en`'s is not redundancy but an undrafted key, and check 10 reports it (spec 003 §14 A15
 *    retired the "honest machine-draft debt" reading).
 * 6. **Meta-manifest completeness** — a catalogue file implies a manifest file; every key in a
 *    catalogue has a review record; no record describes a key that is not there.
 * 7. **Stale `sourceHash`** — every record's `sourceHash` must equal sha256 of the current `en`
 *    value for that key. Stale is an **error**, in both directions: a `reviewed: true` record
 *    whose English source has since changed is a translation of copy that no longer exists (the
 *    reader is shown a stale sentence, and `unreviewedShare()` counts it as reviewed, so the
 *    indexability gate would be told a lie); an unreviewed record with a stale hash means
 *    `pnpm i18n:draft --locale <code>` was not re-run after the `en` edit. Both need a human
 *    before the branch merges, which is what a non-zero exit is for.
 * 8. **`pathSegments`** — the URL data of §6/AC-13: every localised segment is lowercase ASCII
 *    with single hyphens and no slash, and no two page types share a segment inside one locale.
 *    It runs over `src/config/locales.ts` by default and over a `--registry` fixture on demand,
 *    which is how AC-13's four malformed registries are exercised without shipping a broken
 *    registry.
 *
 * 9. **Pseudo-locale regeneration is deterministic** (§2, AC-29; TASK-042) — when
 *    `messages/en-XA.json` or `messages/ar-XB.json` is present, its bytes must equal what
 *    `pnpm i18n:pseudo` produces from the current `messages/en.json`. The files are git-ignored,
 *    so a fresh clone has none and the clause is silent; a stale or hand-edited one is a fault,
 *    because a human reading `/en-XA` in a diff would be reading copy the routes do not render.
 *    The pseudo-locales themselves take no part in checks 1–7: they have no authored catalogue
 *    and no review manifest to be complete, missing or stale against.
 * 10. **Drafts** (spec 003 §14 A15 clauses 4 to 6, AC-33, AC-37, AC-39; TASK-185) — in a locale
 *    whose primary language is not `en`'s (today `de` and `pl`), a key whose resolved value is
 *    byte-identical to `en`'s is an error, naming file and key, unless
 *    `content/i18n/draft-policy.json` excludes it or lists it under that locale's `identical` with
 *    a reason from the closed set (`name`, `same-word`, `icu-only`, `held`). Stale `identical`
 *    entries, malformed entries and `reviewBeforeOrders` entries that name no key or are also
 *    excluded are errors too, and every `machine` value that differs from `en` passes the six
 *    rules of AC-37 plus clause 4's formatting rule. The rules are in
 *    `scripts/i18n-check-drafts.ts`. `--policy <file.json>` swaps the policy for a fixture; the
 *    committed policy applies to the committed tree only, so a fixture tree with no `--policy`
 *    runs without check 10, and the summary prints `n/a` in its "identical to `en`" column.
 * 11. **Scope** (spec 003 §14 A17, AC-41; TASK-224) — the scope registry
 *    (`src/modules/i18n/review-scope.ts`) says which keys the 5 % unreviewed share does not
 *    count. Check 11 holds each entry to it: it matches an `en` key, it is well formed, its keys
 *    are read only from its `paths`, its `paths` claim no shared file, and no indexable page
 *    imports a file under its `paths`, directly or through other files. The rules and their
 *    limits are in `scripts/i18n-check-scope.ts`. `--scope <file.json>` swaps the registry for a
 *    fixture, as `--registry` does for check 8. The committed registry applies to the committed
 *    tree only: a `--messages-dir` or `--src` elsewhere with no `--scope` runs with no entry.
 * 12. **Shown** (spec 003 §14 A-orchestrator-2026-12-10c, AC-55, which replaced AC-48's first
 *    sentence; TASK-237, TASK-631) — a locale whose primary language is not `en`'s (the set check
 *    10 covers) may be `shown: true` only while no message of it is still English: none
 *    byte-identical to `en` without an allowed `identical` reason (AC-53 (a)) and none whose prose
 *    trips the English detector (AC-53 (d), `scripts/i18n-english.ts`). Offering English under a
 *    German or Polish menu entry is the fault the 2026-10-14 site test found. The unreviewed share
 *    is not read: machine drafts stay unreviewed, which keeps the locale `noindex`, not hidden.
 *    `en` and `en-gb` stay outside it (check 16 judges them). It reads the registry the run reads,
 *    so `--registry` exercises it on a fixture.
 * 13. **Head punctuation** (spec 003 §14 A-founder-2026-10-15a clause 4, AC-50; TASK-242) — no
 *    value of a key in `HEAD_MESSAGE_KEYS` (`src/modules/i18n/head-punctuation.ts`), the closed
 *    list of keys that reach a `<title>`, a meta description or a JSON-LD name, carries an em dash
 *    (U+2014), a spaced hyphen or a spaced en dash (U+2013), in any authored catalogue (`en`,
 *    `en-gb`, `de`, `pl`). Each problem names the locale and the key. The spec calls this "check
 *    12"; TASK-237 had already taken 12 for "shown", so it is 13 here, with the behaviour the spec
 *    gives it. The 500 boundary's copy (`error-copy.data.ts`) is held to the same rule by
 *    `tests/unit/i18n-check.test.ts`, which reads it.
 * 14. **Relay language** (spec 018 AC-38, T-38; TASK-337) — `scripts/check-relay-language.ts` over
 *    the resolved catalogues: no value and no key name in spec 018's buyer namespaces gives a
 *    `relayMatches` match, none of them is exempt, and no pattern list is emptied.
 * 15. **Body punctuation** (spec 004 §14 A-orchestrator-2026-11-01a clauses 4 and 5, AC-117;
 *    TASK-430) — no value of any other key carries a dash either (`bodyDashesIn`, the head rule
 *    read line by line), in any authored catalogue. A key in `PENDING_DASH_KEYS` is skipped while
 *    its value still holds a dash, and is itself a problem once it does not.
 * 16. **Source-language headroom** (pre-launch SEO audit 2026-12-10 C2; TASK-576) — a launch,
 *    shown locale in `en`'s language (`en`, `en-gb`) fails when its unreviewed share is above the
 *    5 % `noindex` threshold, because every one of its pages would turn `noindex` and, `en` being
 *    x-default, every hreflang cluster would empty. At or above `SOURCE_SHARE_WARNING` (4 %) it
 *    prints a warning naming how many more unreviewed keys would cross, and still exits 0. It
 *    judges the committed tree, or a fixture tree run with its own `--attestations`; a fixture
 *    read against the committed ledger has no meaningful English share and is not judged.
 *
 * ## The usage heuristic (check 2) and its limits
 *
 * Deliberately a text scan of `--src` rather than a type-aware pass. next-intl's key access is
 * `t("key")` on a translator bound to a namespace, so the flattened key exists nowhere in the
 * source as one string, and a full solution would need type information the check cannot afford
 * to depend on. Two rules, either of which marks a key used:
 *
 *  - **namespace-aware**: a file that binds a namespace (`useTranslations("common")`,
 *    `getTranslations({ namespace: "meta" })`, `getTranslations("meta")`) marks `<namespace>.<L>`
 *    used for every key-shaped string literal `L` in that same file;
 *  - **fully-qualified**: the whole dotted path appearing anywhere in the scanned tree, as a
 *    string literal (`t("meta.home.title")`) or as a property chain
 *    (`messages.errors.serverError.retry` in `src/app/global-error.tsx`, which reads the
 *    catalogue as data), marks the key used.
 *
 * Both rules are **inclusive**: they can call a key used when it is not (a file that binds
 * `common` and happens to contain the literal `"beta"` for another reason), never the reverse.
 * That is the correct direction for a gate whose failure blocks a merge — it under-reports dead
 * keys and never accuses a live one. Only `--src` is scanned, so a key that exists solely for a
 * test (`common.floristCount`, which proves AC-20's Polish plurals) is `retained`, on purpose:
 * a key kept alive by its own test would make the check unfalsifiable.
 */
import { createHash } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { TYPE, parse } from "@formatjs/icu-messageformat-parser";
import { z } from "zod";

import {
  LOCALES,
  LocaleRegistrySchema,
  type LocaleConfig,
} from "../src/config/locales.ts";
import {
  SCAN_LOCALES,
  type ScanLocale,
  relayLanguageProblems,
} from "./check-relay-language.ts";
import {
  DRAFT_POLICY_FILE,
  type DraftPolicy,
  draftProblems,
  readDraftPolicy,
} from "./i18n-check-drafts.ts";
import { scopeProblems, validScopeEntries } from "./i18n-check-scope.ts";
import { englishMessages } from "./i18n-english.ts";
import {
  PENDING_DASH_KEYS,
  type PendingDashKey,
  bodyDashesIn,
  describeHeadDashes,
  headDashesIn,
  isHeadMessageKey,
} from "../src/modules/i18n/head-punctuation.ts";
import {
  SOURCE_LOCALE as PSEUDO_SOURCE_LOCALE,
  pseudoFileProblems,
} from "./i18n-pseudo.ts";
import {
  type MessageSource,
  fallbackChain,
  resolveCatalogue,
  withMessageSource,
} from "../src/modules/i18n/messages.ts";
import { AttestationsFileSchema } from "../src/modules/i18n/attestation.ts";
import {
  fileReviewIndexFileOf,
  fileReviewIndexOf,
  getFileReviewIndex,
  withFileReviewIndex,
} from "../src/modules/i18n/file-review.ts";
import {
  getLocaleRegistry,
  localeRegistryOf,
  withLocaleRegistry,
} from "../src/modules/i18n/registry.ts";
import {
  UNREVIEWED_SHARE_THRESHOLD,
  isLocaleIndexable,
  resetReviewCache,
  reviewBreakdown,
  unreviewedShare,
} from "../src/modules/i18n/review.ts";
import {
  BUYER_FACING_SURFACES,
  NON_INDEXABLE_SCOPE,
  matchReaches,
  scopeEntryFor,
  withReviewScope,
} from "../src/modules/i18n/review-scope.ts";
import {
  type MessageMetaManifest,
  MessageMetaManifestSchema,
  MessagesSchema,
} from "../src/modules/i18n/schemas.ts";

export const CLI_NAME = "i18n:check";
export const DEFAULT_MESSAGES_DIR = "messages";
export const DEFAULT_SRC_DIR = "src";
/** The locale every other catalogue is a translation of; also `i18n:draft`'s source. */
export const SOURCE_LOCALE = "en";

/** One fault. `key` is absent only for problems that are not about a single message. */
export interface Problem {
  /** Repo-relative path of the offending file, so the CI log names it (AC-22). */
  readonly file: string;
  readonly key?: string;
  readonly reason: string;
}

export interface LocaleSummaryRow {
  readonly locale: string;
  /** Every key of the resolved catalogue. */
  readonly keys: number;
  /** Keys the share counts (A17): the rest are in neither number. */
  readonly counted: number;
  readonly notCounted: number;
  readonly missing: number;
  /** Counted keys not reviewed in the locale's language. */
  readonly unreviewed: number;
  readonly share: number;
  readonly stale: number;
  readonly indexable: boolean;
  /**
   * Check 10: keys whose resolved value is identical to `en`'s with no exclusion and no
   * `identical` entry. Absent for `en`-language locales and for runs with no draft policy.
   */
  readonly identical?: number;
}

export interface CheckResult {
  readonly problems: readonly Problem[];
  /** Printed and never failing: check 16's 4 % line. */
  readonly warnings: readonly Problem[];
  readonly rows: readonly LocaleSummaryRow[];
  /**
   * `en` keys under a buyer-facing scope entry that are still `reviewed: false` (A17 clause 5,
   * AC-43): not counted, and not yet approved by the founder.
   */
  readonly unapproved: readonly string[];
}

export interface CheckOptions {
  readonly root: string;
  readonly messagesDir?: string;
  readonly srcDir?: string;
  readonly registryFile?: string;
  /** A fixture scope registry (a JSON array of entries) in place of `review-scope.ts`. */
  readonly scopeFile?: string;
  /** A fixture draft policy in place of `content/i18n/draft-policy.json` (check 10). */
  readonly policyFile?: string;
  /**
   * A fixture review ledger (`seed/data/attestations.json`'s shape) in place of the committed
   * index: a string's review is the ledger's answer for its value (spec 012b §2.9).
   */
  readonly attestationsFile?: string;
}

// ---------------------------------------------------------------------------------------------
// small shared helpers
// ---------------------------------------------------------------------------------------------

function displayPath(path: string, root: string): string {
  const rel = relative(root, path);
  return rel === "" || rel.startsWith("..") ? path : rel;
}

/** sha256 hex of an `en` source value — the same function `i18n:draft` stamps with. */
function hashOf(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** `{ a: { b: "x" } }` -> `{ "a.b": "x" }`; the dot paths the manifests are keyed by. */
export function flatten(
  tree: Record<string, unknown>,
  prefix = "",
): Map<string, string> {
  const flat = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix === "" ? key : `${prefix}.${key}`;
    if (typeof value === "string") {
      flat.set(path, value);
    } else if (isRecord(value)) {
      for (const [nested, leaf] of flatten(value, path)) flat.set(nested, leaf);
    }
  }
  return flat;
}

/** The string at a dot path, or `undefined` when the path is absent or shadowed by an object. */
function valueAt(
  tree: Readonly<Record<string, unknown>>,
  key: string,
): string | undefined {
  let value: unknown = tree;
  for (const segment of key.split(".")) {
    if (!isRecord(value)) return undefined;
    value = value[segment];
  }
  return typeof value === "string" ? value : undefined;
}

function formatZodIssues(error: z.ZodError): string {
  return formatIssues(error.issues);
}

function formatIssues(issues: readonly z.core.$ZodIssue[]): string {
  return issues
    .map((issue) => {
      const path = issue.path.map((part) => String(part)).join(".");
      return path === "" ? issue.message : `${path}: ${issue.message}`;
    })
    .join("; ");
}

// ---------------------------------------------------------------------------------------------
// loading
// ---------------------------------------------------------------------------------------------

interface LoadedLocale {
  readonly code: string;
  readonly cataloguePath: string;
  readonly metaPath: string;
  /** `undefined` when the locale ships no catalogue file (a legitimate state — AC-31). */
  readonly catalogue: Record<string, unknown> | undefined;
  readonly meta: MessageMetaManifest | undefined;
  readonly flat: Map<string, string>;
}

interface LoadResult {
  readonly locales: readonly LoadedLocale[];
  readonly problems: readonly Problem[];
  /** False when a file is unreadable or malformed: the cross-file checks cannot run on it. */
  readonly usable: boolean;
}

/**
 * Read and parse `<dir>/{code}.json` and `<dir>/{code}.meta.json` for each code. Both files are a
 * boundary (`CLAUDE.md`: zod at every boundary) and both are hand-editable, so a malformed one is
 * reported here and stops the cross-file checks rather than throwing halfway through them.
 */
function loadLocales(
  dir: string,
  codes: readonly string[],
  root: string,
): LoadResult {
  const problems: Problem[] = [];
  const locales: LoadedLocale[] = [];
  let usable = true;

  for (const code of codes) {
    const cataloguePath = join(dir, `${code}.json`);
    const metaPath = join(dir, `${code}.meta.json`);
    const catalogueFile = displayPath(cataloguePath, root);
    const metaFile = displayPath(metaPath, root);

    let catalogue: Record<string, unknown> | undefined;
    if (existsSync(cataloguePath)) {
      const raw = readJson(cataloguePath, catalogueFile, problems);
      if (raw === undefined) {
        usable = false;
      } else {
        const parsed = MessagesSchema.safeParse(raw);
        if (!parsed.success) {
          problems.push({
            file: catalogueFile,
            reason: `is not a valid message catalogue (${formatZodIssues(parsed.error)})`,
          });
          usable = false;
        } else {
          catalogue = parsed.data as Record<string, unknown>;
        }
      }
    }

    let meta: MessageMetaManifest | undefined;
    if (existsSync(metaPath)) {
      const raw = readJson(metaPath, metaFile, problems);
      if (raw === undefined) {
        usable = false;
      } else {
        const parsed = MessageMetaManifestSchema.safeParse(raw);
        if (!parsed.success) {
          problems.push({
            file: metaFile,
            reason: `is not a valid review manifest (${formatZodIssues(parsed.error)})`,
          });
          usable = false;
        } else {
          meta = parsed.data;
        }
      }
    }

    locales.push({
      code,
      cataloguePath: catalogueFile,
      metaPath: metaFile,
      catalogue,
      meta,
      flat: catalogue === undefined ? new Map() : flatten(catalogue),
    });
  }

  return { locales, problems, usable };
}

function readJson(
  path: string,
  file: string,
  problems: Problem[],
): unknown | undefined {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    problems.push({
      file,
      reason: `is not valid JSON (${error instanceof Error ? error.message : String(error)})`,
    });
    return undefined;
  }
}

// ---------------------------------------------------------------------------------------------
// check 3 + 4: ICU syntax and argument sets
// ---------------------------------------------------------------------------------------------

const ARGUMENT_KINDS: Readonly<Record<number, string>> = {
  [TYPE.argument]: "argument",
  [TYPE.number]: "number",
  [TYPE.date]: "date",
  [TYPE.time]: "time",
  [TYPE.select]: "select",
  [TYPE.plural]: "plural",
  [TYPE.tag]: "tag",
};

/**
 * The arguments a message takes, as `name:kind` strings — `language:argument`,
 * `count:plural`. Plural and select **categories** are deliberately not part of the signature:
 * CLDR gives Polish `one/few/many/other` where English has `one/other`, so comparing branch names
 * across locales would fail every correctly translated plural.
 */
export function argumentSignature(message: string): ReadonlySet<string> {
  const found = new Set<string>();
  // Tags are counted (A-founder-2026-10-14d clause 4): the second `<em>` pair is `em:tag#2`, so a
  // locale that adds a pair or drops one of two differs from its source.
  const tagCount = new Map<string, number>();
  const walk = (elements: readonly unknown[]): void => {
    for (const element of elements) {
      if (!isRecord(element)) continue;
      const type = element["type"];
      if (typeof type !== "number") continue;
      const kind = ARGUMENT_KINDS[type];
      const name = element["value"];
      if (kind === "tag" && typeof name === "string") {
        const count = (tagCount.get(name) ?? 0) + 1;
        tagCount.set(name, count);
        found.add(count === 1 ? `${name}:tag` : `${name}:tag#${String(count)}`);
      } else if (kind !== undefined && typeof name === "string") {
        found.add(`${name}:${kind}`);
      }
      const options = element["options"];
      if (isRecord(options)) {
        for (const option of Object.values(options)) {
          if (isRecord(option) && Array.isArray(option["value"])) {
            walk(option["value"] as readonly unknown[]);
          }
        }
      }
      // A tag element's children are the message inside `<b>…</b>`.
      if (Array.isArray(element["children"])) {
        walk(element["children"] as readonly unknown[]);
      }
    }
  };
  walk(parse(message, { requiresOtherClause: true }));
  return found;
}

/** The parser's own message for an unparseable value, with its 1-based position. */
function icuError(message: string, error: unknown): string {
  const location = isRecord(error) ? error["location"] : undefined;
  const start = isRecord(location) ? location["start"] : undefined;
  const column = isRecord(start) ? start["column"] : undefined;
  const reason =
    error instanceof Error ? error.message.split("\n")[0] : String(error);
  const where =
    typeof column === "number" ? ` at column ${String(column)}` : "";
  return `is not valid ICU MessageFormat${where}: ${String(reason)} (${JSON.stringify(message)})`;
}

// ---------------------------------------------------------------------------------------------
// check 2: the usage scan
// ---------------------------------------------------------------------------------------------

const SCANNED_EXTENSIONS = [".ts", ".tsx"];
const NAMESPACE_PATTERNS = [
  /useTranslations\(\s*["'`]([A-Za-z][A-Za-z0-9.]*)["'`]/g,
  /getTranslations\(\s*["'`]([A-Za-z][A-Za-z0-9.]*)["'`]/g,
  /namespace:\s*["'`]([A-Za-z][A-Za-z0-9.]*)["'`]/g,
];
/** Key-shaped string literals: `"home.title"`, `"beta"`. */
const KEY_LITERAL =
  /["'`]([A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z][A-Za-z0-9]*)*)["'`]/g;

function sourceFiles(dir: string): string[] {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return [];
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...sourceFiles(path));
    } else if (
      entry.isFile() &&
      SCANNED_EXTENSIONS.some((extension) => entry.name.endsWith(extension))
    ) {
      files.push(path);
    }
  }
  return files.sort();
}

/** The namespace-aware rule for one file: `<bound namespace>.<key-shaped literal>`. */
function namespaceRuleKeys(content: string): Set<string> {
  const used = new Set<string>();
  const namespaces = new Set<string>();
  for (const pattern of NAMESPACE_PATTERNS) {
    for (const match of content.matchAll(pattern)) {
      if (match[1] !== undefined) namespaces.add(match[1]);
    }
  }
  if (namespaces.size === 0) return used;
  const literals = new Set(
    [...content.matchAll(KEY_LITERAL)].flatMap((match) =>
      match[1] === undefined ? [] : [match[1]],
    ),
  );
  for (const namespace of namespaces) {
    for (const literal of literals) used.add(`${namespace}.${literal}`);
  }
  return used;
}

/** Every scanned source file of a tree, absolute path to text. */
export function sourceFileContents(dir: string): Map<string, string> {
  return new Map(
    sourceFiles(dir).map((path) => [path, readFileSync(path, "utf8")]),
  );
}

/**
 * Check 2's two rules, per file and for the given `keys` only: which of them each file reaches.
 * Check 11 reads it to find a scoped key read from outside the entry's `paths`.
 */
export function usedKeysByFile(
  files: ReadonlyMap<string, string>,
  keys: readonly string[],
): Map<string, ReadonlySet<string>> {
  const wanted = new Set(keys);
  const patterns = keys.map(
    (key) =>
      [
        key,
        new RegExp(
          `(?<![A-Za-z0-9_])${key.replace(/\./g, "\\.")}(?![A-Za-z0-9_])`,
        ),
      ] as const,
  );
  const result = new Map<string, ReadonlySet<string>>();
  for (const [file, content] of files) {
    const used = new Set<string>();
    for (const key of namespaceRuleKeys(content)) {
      if (wanted.has(key)) used.add(key);
    }
    for (const [key, pattern] of patterns) {
      if (!used.has(key) && pattern.test(content)) used.add(key);
    }
    if (used.size > 0) result.set(file, used);
  }
  return result;
}

/** The two-rule heuristic of the header, applied to a whole tree. */
export function usedKeys(
  dir: string,
  keys: readonly string[],
): ReadonlySet<string> {
  const used = new Set<string>();
  const contents = sourceFiles(dir).map((path) => readFileSync(path, "utf8"));

  for (const content of contents) {
    for (const key of namespaceRuleKeys(content)) used.add(key);
  }

  for (const key of keys) {
    if (used.has(key)) continue;
    const pattern = new RegExp(
      `(?<![A-Za-z0-9_])${key.replace(/\./g, "\\.")}(?![A-Za-z0-9_])`,
    );
    if (contents.some((content) => pattern.test(content))) used.add(key);
  }

  return used;
}

// ---------------------------------------------------------------------------------------------
// check 8: pathSegments (AC-13)
// ---------------------------------------------------------------------------------------------

/** `plan/02` §4: lowercase ASCII, single hyphens, no slash, no trailing separator. */
const PATH_SEGMENT_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Locales as `--registry` may hand them over: the two fields this check reads, nothing else, so a
 * fixture registry that is deliberately malformed elsewhere still reaches the segment rules.
 */
const RawRegistrySchema = z
  .array(
    z
      .object({
        code: z.string().min(1),
        pathSegments: z.record(z.string(), z.unknown()),
      })
      .loose(),
  )
  .min(1);

export interface SegmentSource {
  readonly code: string;
  readonly pathSegments: Readonly<Record<string, unknown>>;
}

export function pathSegmentProblems(
  locales: readonly SegmentSource[],
  file: string,
): readonly Problem[] {
  const problems: Problem[] = [];
  for (const locale of locales) {
    const owner = new Map<string, string>();
    for (const [pageType, segment] of Object.entries(locale.pathSegments)) {
      const key = `${locale.code}.pathSegments.${pageType}`;
      if (typeof segment !== "string") {
        problems.push({
          file,
          key,
          reason: `path segment must be a string, not ${typeof segment}`,
        });
        continue;
      }
      if (!PATH_SEGMENT_PATTERN.test(segment)) {
        problems.push({
          file,
          key,
          reason: `path segment ${JSON.stringify(segment)} must be lowercase ASCII, hyphen-separated, with no slash and no trailing separator (plan/02 §4)`,
        });
      }
      const existing = owner.get(segment);
      if (existing !== undefined) {
        problems.push({
          file,
          key,
          reason: `path segment ${JSON.stringify(segment)} is already used by \`${existing}\` in locale \`${locale.code}\`: two page types would share one URL`,
        });
      }
      owner.set(segment, pageType);
    }
  }
  return problems;
}

/**
 * The registry half of the run: the live `src/config/locales.ts` by default, a fixture file when
 * `--registry` is given. Returns the parsed registry when it is well formed enough to resolve
 * fallback chains with, so the catalogue checks can run under it.
 */
function checkRegistry(
  options: CheckOptions,
  problems: Problem[],
): readonly LocaleConfig[] | undefined {
  if (options.registryFile === undefined) {
    problems.push(...pathSegmentProblems(LOCALES, "src/config/locales.ts"));
    return LOCALES;
  }

  const path = resolve(options.root, options.registryFile);
  const file = displayPath(path, options.root);
  const raw = readJson(path, file, problems);
  if (raw === undefined) return undefined;

  const loose = RawRegistrySchema.safeParse(raw);
  if (!loose.success) {
    problems.push({
      file,
      reason: `is not a locale registry (${formatZodIssues(loose.error)})`,
    });
    return undefined;
  }
  const segmentProblems = pathSegmentProblems(loose.data, file);
  problems.push(...segmentProblems);

  const parsed = LocaleRegistrySchema.safeParse(raw);
  if (!parsed.success) {
    // Segment faults are already reported above in this check's own words; anything else the
    // registry schema objects to is reported here, so a fixture can never fail for a hidden
    // reason (and a malformed-segment fixture is not reported twice).
    const others = parsed.error.issues.filter(
      (issue) => !issue.path.includes("pathSegments"),
    );
    if (others.length > 0 || segmentProblems.length === 0) {
      problems.push({
        file,
        reason: `does not parse as a locale registry (${formatIssues(others.length > 0 ? others : parsed.error.issues)})`,
      });
    }
    return undefined;
  }
  return parsed.data;
}

// ---------------------------------------------------------------------------------------------
// the catalogue checks
// ---------------------------------------------------------------------------------------------

/** Primary language subtag, by string: `en-gb` -> `en` (the `review.ts` rule, same wording). */
function primaryLanguage(code: string): string {
  return (code.split("-")[0] ?? code).toLowerCase();
}

interface CatalogueCheckInput {
  readonly locales: readonly LoadedLocale[];
  readonly srcDir: string;
  readonly srcFile: string;
  readonly root: string;
  /** Check 11: the registry as written, and the file it came from. */
  readonly scopeRaw: readonly unknown[];
  readonly scopeFile: string;
  /** Check 12: the locale registry's file, named in its problems. */
  readonly registryFile: string;
  /** Check 10: the draft policy in force, or `undefined` for a run without one. */
  readonly policy:
    { readonly policy: DraftPolicy; readonly file: string } | undefined;
  /** Check 16 runs only where the review ledger in force describes this tree (`checkTree`). */
  readonly judgeSourceHeadroom: boolean;
}

function catalogueChecks(input: CatalogueCheckInput): CheckResult {
  const problems: Problem[] = [];
  const rows: LocaleSummaryRow[] = [];
  const byCode = new Map(input.locales.map((locale) => [locale.code, locale]));
  const source = byCode.get(SOURCE_LOCALE);

  if (source?.catalogue === undefined) {
    problems.push({
      file: source?.cataloguePath ?? `${SOURCE_LOCALE}.json`,
      reason: `the source catalogue \`${SOURCE_LOCALE}\` is missing: every other locale is a translation of it (spec 003 §2)`,
    });
    return { problems, warnings: [], rows, unapproved: [] };
  }
  const sourceFlat = source.flat;

  // 3 + 4: ICU syntax everywhere, argument sets against `en`.
  const sourceSignatures = new Map<string, ReadonlySet<string>>();
  for (const locale of input.locales) {
    for (const [key, value] of locale.flat) {
      let signature: ReadonlySet<string>;
      try {
        signature = argumentSignature(value);
      } catch (error) {
        problems.push({
          file: locale.cataloguePath,
          key,
          reason: icuError(value, error),
        });
        continue;
      }
      if (locale.code === SOURCE_LOCALE) {
        sourceSignatures.set(key, signature);
        continue;
      }
      const expected = sourceSignatures.get(key);
      if (expected === undefined) continue;
      const missing = [...expected].filter((entry) => !signature.has(entry));
      const extra = [...signature].filter((entry) => !expected.has(entry));
      if (missing.length > 0 || extra.length > 0) {
        problems.push({
          file: locale.cataloguePath,
          key,
          reason: `argument set differs from \`${SOURCE_LOCALE}\`: expected {${[...expected].sort().join(", ")}}, found {${[...signature].sort().join(", ")}}`,
        });
      }
    }
  }

  // 1: key sets after fallback resolution, and 5: redundant overrides.
  for (const locale of input.locales) {
    const chain = fallbackChain(locale.code);
    const resolved = resolveCatalogue(locale.code);

    for (const key of sourceFlat.keys()) {
      if (valueAt(resolved, key) === undefined) {
        problems.push({
          file: locale.cataloguePath,
          key,
          reason: `is missing after fallback resolution (chain ${chain.join(" -> ")}): \`${SOURCE_LOCALE}\` defines it but \`${locale.code}\` resolves it to nothing — a key shadowed by a string where \`${SOURCE_LOCALE}\` has a branch does this`,
        });
      }
    }

    if (locale.catalogue === undefined) continue;

    for (const key of locale.flat.keys()) {
      if (!sourceFlat.has(key)) {
        problems.push({
          file: locale.cataloguePath,
          key,
          reason: `is not a key of \`${SOURCE_LOCALE}\`: a translation of a message that does not exist is never rendered (\`pnpm i18n:draft --locale ${locale.code}\` removes it)`,
        });
      }
    }

    // 5: only where the fallback speaks the same language (see the header).
    const inherited = chain
      .slice(1)
      .map((code) => byCode.get(code))
      .find(
        (candidate) =>
          candidate !== undefined &&
          primaryLanguage(candidate.code) === primaryLanguage(locale.code),
      );
    if (inherited === undefined) continue;
    for (const [key, value] of locale.flat) {
      if (inherited.flat.get(key) === value) {
        problems.push({
          file: locale.cataloguePath,
          key,
          reason: `is a redundant override: identical to \`${inherited.code}\`, and \`${locale.code}\` is a thin override that should carry only the wording that differs (spec 003 §2, §13 Q5)`,
        });
      }
    }
  }

  // 6 + 7: manifest completeness and `sourceHash` freshness.
  for (const locale of input.locales) {
    if (locale.catalogue === undefined) continue;
    if (locale.meta === undefined) {
      problems.push({
        file: locale.metaPath,
        reason: `is missing: a catalogue file needs its review manifest (spec 003 §2 "Messages", ${String(locale.flat.size)} key(s) unaccounted for)`,
      });
      continue;
    }
    for (const key of locale.flat.keys()) {
      if (locale.meta[key] === undefined) {
        problems.push({
          file: locale.metaPath,
          key,
          reason: `has no review record, so nothing says who wrote it or whether it was reviewed (spec 003 §2 "Messages")`,
        });
      }
    }
    for (const key of Object.keys(locale.meta)) {
      if (!locale.flat.has(key)) {
        problems.push({
          file: locale.metaPath,
          key,
          reason: `is an orphan review record: \`${locale.cataloguePath}\` has no such message`,
        });
      }
    }
    for (const [key, record] of Object.entries(locale.meta)) {
      const sourceValue = sourceFlat.get(key);
      if (sourceValue === undefined) continue;
      const expected = hashOf(sourceValue);
      if (record.sourceHash !== expected) {
        problems.push({
          file: locale.metaPath,
          key,
          reason: getFileReviewIndex().reviewed(
            "message",
            key,
            locale.code,
            locale.flat.get(key),
          )
            ? `has a stale sourceHash: the \`${SOURCE_LOCALE}\` value changed after this translation was reviewed, so \`${locale.code}\` renders copy that no longer exists (expected ${expected}, found ${record.sourceHash}) — re-review it`
            : `has a stale sourceHash: the \`${SOURCE_LOCALE}\` value changed since it was drafted (expected ${expected}, found ${record.sourceHash}) — re-run \`pnpm i18n:draft --locale ${locale.code}\``,
        });
      }
    }
  }

  // 2: unused `en` keys.
  const used = usedKeys(input.srcDir, [...sourceFlat.keys()]);
  for (const key of sourceFlat.keys()) {
    if (used.has(key)) continue;
    if (source.meta?.[key]?.retained === true) continue;
    problems.push({
      file: source.cataloguePath,
      key,
      reason: `is unused: no \`t()\` call or catalogue read in \`${input.srcFile}\` reaches it. Delete it, or set \`retained: true\` on its record in \`${source.metaPath}\` when a shipped consumer is still coming`,
    });
  }

  // 11: the scope registry holds to its claim (A17).
  const sourceKeys = [...sourceFlat.keys()];
  const files = sourceFileContents(input.srcDir);
  const scoped = sourceKeys.filter((key) =>
    validScopeEntries(input.scopeRaw).some((entry) =>
      matchReaches(entry.match, key),
    ),
  );
  for (const problem of scopeProblems({
    base: dirname(input.srcDir),
    srcDir: input.srcDir,
    display: (absolute) => displayPath(absolute, input.root),
    scopeFile: input.scopeFile,
    raw: input.scopeRaw,
    sourceKeys,
    files,
    usageByFile: usedKeysByFile(files, scoped),
  })) {
    problems.push(problem);
  }

  // 10: drafts, not echoes (A15).
  const drafts =
    input.policy === undefined
      ? undefined
      : draftProblems({
          policy: input.policy.policy,
          policyFile: input.policy.file,
          sourceFlat,
          locales: input.locales
            .filter(
              (locale) =>
                primaryLanguage(locale.code) !== primaryLanguage(SOURCE_LOCALE),
            )
            .map((locale) => {
              const resolved = resolveCatalogue(locale.code);
              return {
                code: locale.code,
                cataloguePath: locale.cataloguePath,
                resolved: (key: string) => valueAt(resolved, key),
                flat: locale.flat,
                source: (key: string) => locale.meta?.[key]?.source,
              };
            }),
        });
  if (drafts !== undefined) problems.push(...drafts.problems);

  // §11: the per-locale table, from the same functions `isLocaleIndexable()` uses.
  for (const locale of input.locales) {
    const resolved = resolveCatalogue(locale.code);
    const keys = flatten(resolved).size;
    const share = unreviewedShare(locale.code);
    const breakdown = reviewBreakdown(locale.code);
    const missing = [...sourceFlat.keys()].filter(
      (key) => valueAt(resolved, key) === undefined,
    ).length;
    const stale =
      locale.meta === undefined
        ? 0
        : Object.entries(locale.meta).filter(([key, record]) => {
            const sourceValue = sourceFlat.get(key);
            return (
              sourceValue !== undefined &&
              record.sourceHash !== hashOf(sourceValue)
            );
          }).length;
    rows.push({
      locale: locale.code,
      keys,
      counted: breakdown.counted,
      notCounted: breakdown.notCounted,
      missing,
      // The counts and the share come from the one function `isLocaleIndexable()` reads, never
      // from a second computation here (AC-43).
      unreviewed: breakdown.unreviewedCounted,
      share,
      stale,
      indexable: isLocaleIndexable(locale.code),
      ...(drafts?.identicalCount.has(locale.code) === true
        ? { identical: drafts.identicalCount.get(locale.code) ?? 0 }
        : {}),
    });
  }

  // 12: a shown locale in another language has no English left (A-orchestrator-2026-12-10c, AC-55).
  problems.push(
    ...shownLocaleProblems(
      input.locales,
      input.registryFile,
      sourceFlat,
      input.policy?.policy,
    ),
  );

  // 13: no dash in head copy (A-founder-2026-10-15a clause 4, AC-50).
  problems.push(...headPunctuationProblems(input.locales));

  // 14: no relay language in spec 018's buyer namespaces (spec 018 AC-38, T-38; TASK-337).
  problems.push(...relayProblems(input.locales));

  // 15: no dash in body copy (spec 004 §14 A-orchestrator-2026-11-01a, AC-117).
  problems.push(...bodyPunctuationProblems(input.locales));

  // 16: the source language keeps its headroom under the noindex line (audit C2, TASK-576).
  const headroom = input.judgeSourceHeadroom
    ? sourceHeadroom(
        rows,
        (code) => {
          const config = getLocaleRegistry().get(code);
          return config?.isLaunch === true && config.shown;
        },
        (code) => byCode.get(code)?.cataloguePath ?? `${code}.json`,
      )
    : { problems: [], warnings: [] };
  problems.push(...headroom.problems);

  const unapproved = [...sourceFlat.keys()].filter((key) => {
    const entry = scopeEntryFor(key);
    return (
      entry !== undefined &&
      BUYER_FACING_SURFACES.includes(entry.surface) &&
      !getFileReviewIndex().reviewed(
        "message",
        key,
        SOURCE_LOCALE,
        sourceFlat.get(key),
      )
    );
  });

  return { problems, warnings: headroom.warnings, rows, unapproved };
}

/** Check 16's warning line: at or above this unreviewed share a source-language locale is named. */
export const SOURCE_SHARE_WARNING = 0.04;

/**
 * Check 16 over the summary rows (the counts `isLocaleIndexable()` reads): each launch, shown
 * locale in `en`'s language above the threshold is a problem, and one at or above
 * `SOURCE_SHARE_WARNING` is a warning naming how many more unreviewed keys would cross it.
 */
export function sourceHeadroom(
  rows: readonly LocaleSummaryRow[],
  launchedAndShown: (code: string) => boolean,
  fileOf: (code: string) => string,
): { readonly problems: Problem[]; readonly warnings: Problem[] } {
  const problems: Problem[] = [];
  const warnings: Problem[] = [];
  const sourceLanguage = primaryLanguage(SOURCE_LOCALE);
  for (const row of rows) {
    if (primaryLanguage(row.locale) !== sourceLanguage) continue;
    if (!launchedAndShown(row.locale)) continue;
    const counts = `${String(row.unreviewed)} of ${String(row.counted)} counted keys (${formatShare(row.share)})`;
    if (row.share > UNREVIEWED_SHARE_THRESHOLD) {
      problems.push({
        file: fileOf(row.locale),
        reason: `locale \`${row.locale}\` has ${counts} unreviewed, above the ${formatShare(UNREVIEWED_SHARE_THRESHOLD)} threshold: every \`${row.locale}\` page turns \`noindex\` and drops out of hreflang. Record the founder's approvals of the new texts first`,
      });
    } else if (row.share >= SOURCE_SHARE_WARNING) {
      let more = 1;
      while (
        (row.unreviewed + more) / row.counted <=
        UNREVIEWED_SHARE_THRESHOLD
      )
        more += 1;
      warnings.push({
        file: fileOf(row.locale),
        reason: `locale \`${row.locale}\` has ${counts} unreviewed, at or above the ${formatShare(SOURCE_SHARE_WARNING)} warning line: ${String(more)} more would turn every \`${row.locale}\` page \`noindex\``,
      });
    }
  }
  return { problems, warnings };
}

/** How many keys a check-12 line names before it says how many more there are. */
const SHOWN_KEYS_NAMED = 10;

function namedKeys(keys: readonly string[]): string {
  const named = keys
    .slice(0, SHOWN_KEYS_NAMED)
    .map((key) => `\`${key}\``)
    .join(", ");
  const more = keys.length - SHOWN_KEYS_NAMED;
  return more > 0 ? `${named} and ${String(more)} more` : named;
}

/**
 * Check 12, the flip guard (spec 003 §14 A-orchestrator-2026-12-10c, AC-55). A locale whose
 * primary language is not `en`'s may be `shown: true` only while AC-53 (a) and (d) report nothing
 * for it: no message byte-identical to English without an allowed `identical` reason, and no
 * message whose prose trips the English detector (`scripts/i18n-english.ts`). It does not read
 * the unreviewed share: machine drafts are unreviewed, and that keeps a shown locale `noindex`
 * (`isLocaleIndexable()`), not hidden. Runs inside the injected registry and message source, so
 * `shown` and the values are the registry's and the tree's under test; with no draft policy in
 * force (a fixture run with no `--policy`) no value has an `identical` reason.
 */
function shownLocaleProblems(
  locales: readonly LoadedLocale[],
  registryFile: string,
  sourceFlat: ReadonlyMap<string, string>,
  policy: DraftPolicy | undefined,
): Problem[] {
  const problems: Problem[] = [];
  const sourceLanguage = primaryLanguage(SOURCE_LOCALE);
  for (const locale of locales) {
    if (primaryLanguage(locale.code) === sourceLanguage) continue;
    if (getLocaleRegistry().get(locale.code)?.shown !== true) continue;
    const resolved = resolveCatalogue(locale.code);
    const found = englishMessages({
      sourceFlat,
      valueOf: (key) => valueAt(resolved, key),
      identical: policy?.identical[locale.code] ?? [],
    });
    if (found.identical.length === 0 && found.detected.length === 0) continue;
    const parts = [
      ...(found.identical.length === 0
        ? []
        : [
            `${String(found.identical.length)} identical to \`${SOURCE_LOCALE}\` (${namedKeys(found.identical)})`,
          ]),
      ...(found.detected.length === 0
        ? []
        : [
            `${String(found.detected.length)} reading as English (${namedKeys(found.detected)})`,
          ]),
    ];
    problems.push({
      file: registryFile,
      reason: `locale \`${locale.code}\` is \`shown: true\` while messages are still English: ${parts.join("; ")}. A language is shown only once no English is left in it (spec 003 §14 A-orchestrator-2026-12-10c, AC-55). Draft them in \`${locale.cataloguePath}\`, or set \`shown: false\``,
    });
  }
  return problems;
}

/**
 * Check 13. Every authored value, locale by locale, so a dash in `pl` alone is named as `pl`'s
 * (a value `en-gb` inherits from `en` is `en`'s problem, reported once, where it is written).
 */
/**
 * Check 14 (spec 018 AC-38): `scripts/check-relay-language.ts` over the catalogues as
 * `resolveCatalogue()` resolves them, each problem named against the locale's catalogue file.
 */
function relayProblems(locales: readonly LoadedLocale[]): Problem[] {
  const resolved: Partial<Record<ScanLocale, Record<string, unknown>>> = {};
  const files = new Map<string, string>();
  for (const locale of locales) {
    files.set(locale.code, locale.cataloguePath);
    if ((SCAN_LOCALES as readonly string[]).includes(locale.code)) {
      resolved[locale.code as ScanLocale] = resolveCatalogue(locale.code);
    }
  }
  return relayLanguageProblems(resolved).map((problem) => ({
    file:
      problem.locale === undefined
        ? "src/config/honesty.ts"
        : (files.get(problem.locale) ?? "messages"),
    ...(problem.key === undefined ? {} : { key: problem.key }),
    reason:
      problem.locale === undefined
        ? problem.reason
        : `in locale \`${problem.locale}\` ${problem.reason} (spec 018 AC-38: reword it; no exemption)`,
  }));
}

function headPunctuationProblems(locales: readonly LoadedLocale[]): Problem[] {
  const problems: Problem[] = [];
  for (const locale of locales) {
    for (const [key, value] of locale.flat) {
      if (!isHeadMessageKey(key)) continue;
      const found = headDashesIn(value);
      if (found.length === 0) continue;
      problems.push({
        file: locale.cataloguePath,
        key,
        reason: `in locale \`${locale.code}\` is head copy (it reaches a \`<title>\`, a meta description or a JSON-LD name) and carries ${describeHeadDashes(found)}: use a colon or a full stop (spec 003 §14 A-founder-2026-10-15a)`,
      });
    }
  }
  return problems;
}

/** The part of a loaded locale check 15 reads, so a test can hand it a catalogue directly. */
export type BodyCopyLocale = Pick<
  LoadedLocale,
  "code" | "cataloguePath" | "flat"
>;

/**
 * Check 15. Every authored value that is not head copy (check 13 holds those to the stricter
 * rule), locale by locale; a `PENDING_DASH_KEYS` entry is skipped while it holds a dash and named
 * once it does not, in any locale that carries it, so the list only shrinks.
 */
export function bodyPunctuationProblems(
  locales: readonly BodyCopyLocale[],
  pending: readonly PendingDashKey[] = PENDING_DASH_KEYS,
): Problem[] {
  const problems: Problem[] = [];
  const pendingByKey = new Map(pending.map((entry) => [entry.key, entry]));
  const present = new Set<string>();
  const stillDashed = new Set<string>();
  for (const locale of locales) {
    for (const [key, value] of locale.flat) {
      if (isHeadMessageKey(key)) continue;
      present.add(key);
      const found = bodyDashesIn(value);
      if (found.length === 0) continue;
      if (pendingByKey.has(key)) {
        stillDashed.add(key);
        continue;
      }
      problems.push({
        file: locale.cataloguePath,
        key,
        reason: `in locale \`${locale.code}\` carries ${describeHeadDashes(found)}: use a colon or a full stop for one dash, commas or brackets for a pair (spec 004 §14 A-orchestrator-2026-11-01a)`,
      });
    }
  }
  for (const entry of pending) {
    // A key the tree does not carry (a fixture catalogue) has nothing to judge.
    if (!present.has(entry.key) || stillDashed.has(entry.key)) continue;
    problems.push({
      file: "src/modules/i18n/head-punctuation.ts",
      key: entry.key,
      reason: `is in \`PENDING_DASH_KEYS\` for ${entry.task} but holds no dash in any locale: delete the entry (spec 004 §14 A-orchestrator-2026-11-01a clause 5)`,
    });
  }
  return problems;
}

// ---------------------------------------------------------------------------------------------
// orchestration
// ---------------------------------------------------------------------------------------------

const COMMITTED_SCOPE_FILE = "src/modules/i18n/review-scope.ts";
const COMMITTED_REGISTRY_FILE = "src/config/locales.ts";

/** The repository this script belongs to; the committed registry describes its tree alone. */
const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * The draft policy check 10 reads: `--policy <file>` when given; otherwise the committed one, but
 * only over the committed `messages/` (its keys are the committed keys). A fixture tree with no
 * `--policy` runs without check 10 (see the header).
 */
function readPolicy(
  options: CheckOptions,
  messagesDir: string,
  problems: Problem[],
): { policy: DraftPolicy; file: string } | undefined {
  let path: string;
  if (options.policyFile !== undefined) {
    path = resolve(options.root, options.policyFile);
  } else {
    const committed = join(REPOSITORY_ROOT, DEFAULT_MESSAGES_DIR);
    const isCommitted =
      existsSync(messagesDir) &&
      existsSync(committed) &&
      realpathSync(messagesDir) === realpathSync(committed);
    if (!isCommitted) return undefined;
    path = join(REPOSITORY_ROOT, DRAFT_POLICY_FILE);
  }
  const file = displayPath(path, options.root);
  const read = readDraftPolicy(path, file);
  problems.push(...read.problems);
  return read.policy === undefined ? undefined : { policy: read.policy, file };
}

/** The label check 11 names when a tree other than the committed one runs with no `--scope`. */
export const NO_SCOPE_FILE = "(no scope registry: not the committed tree)";

/**
 * The registry check 11 reads: `--scope <file.json>` when given; otherwise the committed one, but
 * only over the committed tree (this repository's own `messages/` and `src/`). The committed
 * registry names the committed keys and source files, so over a fixture tree every entry would
 * "match no `en` key"; a fixture tree with no `--scope` runs with no entry, where every key
 * counts (the side that fails safe: an unmatched key pushes the share toward `noindex`).
 */
function readScope(
  options: CheckOptions,
  dirs: { readonly messagesDir: string; readonly srcDir: string },
  problems: Problem[],
): { raw: readonly unknown[]; file: string } {
  if (options.scopeFile === undefined) {
    const same = (a: string, b: string): boolean =>
      existsSync(a) && existsSync(b) && realpathSync(a) === realpathSync(b);
    const committedTree =
      same(dirs.messagesDir, join(REPOSITORY_ROOT, DEFAULT_MESSAGES_DIR)) &&
      same(dirs.srcDir, join(REPOSITORY_ROOT, DEFAULT_SRC_DIR));
    return committedTree
      ? { raw: NON_INDEXABLE_SCOPE, file: COMMITTED_SCOPE_FILE }
      : { raw: [], file: NO_SCOPE_FILE };
  }
  const path = resolve(options.root, options.scopeFile);
  const file = displayPath(path, options.root);
  const raw = readJson(path, file, problems);
  if (raw === undefined) return { raw: [], file };
  if (!Array.isArray(raw)) {
    problems.push({
      file,
      reason: "is not a scope registry (expected a JSON array of entries)",
    });
    return { raw: [], file };
  }
  return { raw, file };
}

/**
 * Run every check. The catalogue half runs **inside** `withLocaleRegistry` and
 * `withMessageSource` so `resolveCatalogue()`, `fallbackChain()`, `unreviewedShare()` and
 * `isLocaleIndexable()` — the production implementations — answer about the tree under test
 * rather than about the statically imported one. That is what §11 means by "the same number
 * `isLocaleIndexable()` uses": there is no second copy of the rule here to drift from it.
 */
export async function runCheck(options: CheckOptions): Promise<CheckResult> {
  if (options.attestationsFile === undefined) {
    return checkTree(options, options.messagesDir === undefined);
  }
  const ledger = AttestationsFileSchema.parse(
    JSON.parse(
      readFileSync(resolve(options.root, options.attestationsFile), "utf8"),
    ),
  );
  return withFileReviewIndex(
    fileReviewIndexOf(fileReviewIndexFileOf(ledger.rows).heads),
    () => checkTree(options, true),
  );
}

/**
 * `runCheck` under the review ledger in force. `ledgerOfTree` says whether that ledger describes
 * this tree's catalogues (the committed tree, or a fixture with its own `--attestations`): only
 * then is check 16's source-language share a fact about the tree rather than about a fixture read
 * against the committed approvals.
 */
async function checkTree(
  options: CheckOptions,
  ledgerOfTree: boolean,
): Promise<CheckResult> {
  const problems: Problem[] = [];
  const registry = checkRegistry(options, problems);
  if (registry === undefined)
    return { problems, warnings: [], rows: [], unapproved: [] };

  const messagesDir = resolve(
    options.root,
    options.messagesDir ?? DEFAULT_MESSAGES_DIR,
  );
  const srcDir = resolve(options.root, options.srcDir ?? DEFAULT_SRC_DIR);
  // Checks 1–7 are about authored catalogues; the pseudo-locales have none (check 9 covers them,
  // and `src/modules/i18n/pseudo.ts` derives their values from `en`). Dropping them from the
  // injected registry too keeps `fallbackChain()`, `unreviewedShare()` and the summary table
  // describing translation debt only.
  const authored = registry.filter((locale) => !locale.isPseudo);
  const codes = authored.map((locale) => locale.code);
  const loaded = loadLocales(messagesDir, codes, options.root);
  problems.push(...loaded.problems);
  if (!loaded.usable)
    return { problems, warnings: [], rows: [], unapproved: [] };

  // Check 9: the generated pseudo catalogues, when present, are current (§2, AC-29).
  if (existsSync(join(messagesDir, `${PSEUDO_SOURCE_LOCALE}.json`))) {
    problems.push(
      ...pseudoFileProblems(messagesDir, { root: options.root }).map(
        (problem) => ({ file: problem.file, reason: problem.reason }),
      ),
    );
  }

  const diskSource: MessageSource = {
    catalogue: (locale) =>
      loaded.locales.find((entry) => entry.code === locale)?.catalogue,
    meta: (locale) =>
      loaded.locales.find((entry) => entry.code === locale)?.meta,
  };

  // Check 11 reads the registry as written; the share and the summary run under the entries that
  // parse, so a malformed entry is reported once and, being unmatched, counts (it fails safe).
  const scope = readScope(options, { messagesDir, srcDir }, problems);
  const policy = readPolicy(options, messagesDir, problems);

  const result = await withReviewScope(validScopeEntries(scope.raw), () =>
    withLocaleRegistry(localeRegistryOf(authored), () =>
      withMessageSource(diskSource, () => {
        resetReviewCache();
        try {
          return catalogueChecks({
            locales: loaded.locales,
            srcDir,
            srcFile: displayPath(srcDir, options.root),
            root: options.root,
            scopeRaw: scope.raw,
            scopeFile: scope.file,
            policy,
            registryFile:
              options.registryFile === undefined
                ? COMMITTED_REGISTRY_FILE
                : displayPath(
                    resolve(options.root, options.registryFile),
                    options.root,
                  ),
            judgeSourceHeadroom: ledgerOfTree,
          });
        } finally {
          resetReviewCache();
        }
      }),
    ),
  );

  return {
    problems: [...problems, ...result.problems],
    warnings: result.warnings,
    rows: result.rows,
    unapproved: result.unapproved,
  };
}

export function formatProblems(problems: readonly Problem[]): string {
  return [
    `${CLI_NAME} failed with ${String(problems.length)} problem(s):`,
    ...problems.map(
      (problem) =>
        `  - ${problem.file}${problem.key === undefined ? "" : ` [${problem.key}]`}: ${problem.reason}`,
    ),
  ].join("\n");
}

/** A share as a percentage with one decimal: `0.05` -> `5.0%`. */
export function formatShare(share: number): string {
  return `${(share * 100).toFixed(1)}%`;
}

/**
 * The §11 step-summary table: per locale the keys it renders, how many of them the share counts
 * and how many it does not (A17), how many are missing after fallback, the unreviewed count and
 * share over the counted keys, the stale count, and whether it is indexable. Below it, the `en`
 * keys under a buyer-facing scope entry that are still unreviewed (A17 clause 5, AC-43): not
 * counted is not approved.
 */
export function formatSummary(
  rows: readonly LocaleSummaryRow[],
  unapproved: readonly string[] = [],
): string {
  const lines = [
    `### ${CLI_NAME}`,
    "",
    "| locale | keys | counted | not counted | missing after fallback | unreviewed (counted) | unreviewed share | stale | indexable | identical to `en` |",
    "|---|---|---|---|---|---|---|---|---|---|",
  ];
  for (const row of rows) {
    lines.push(
      `| \`${row.locale}\` | ${String(row.keys)} | ${String(row.counted)} | ${String(row.notCounted)} | ${String(row.missing)} | ${String(row.unreviewed)} | ${formatShare(row.share)} | ${String(row.stale)} | ${row.indexable ? "yes" : "no"} | ${row.identical === undefined ? "n/a" : String(row.identical)} |`,
    );
  }
  lines.push(
    "",
    "`indexable` is `isLocaleIndexable()` itself (`src/modules/i18n/review.ts`): a launch locale,",
    "shown to visitors, whose unreviewed share is at or below 5 % (`plan/03` §6). The share counts the keys a page",
    "that can be indexed may render; a key under an entry of `src/modules/i18n/review-scope.ts`",
    "(checkout, florist portal, email and the like) is in neither number. A locale that reads",
    "`no` here is excluded from hreflang, sitemaps and robots-meta lifting by spec 007, which is",
    "the correct answer while `de` and `pl` are machine-drafted and hidden.",
    "",
    "The column `identical to en` is check 10 (spec 003 §14 A15): keys of a `de` or `pl` catalogue still",
    "byte-identical to English with no exclusion and no `identical` entry in",
    "`content/i18n/draft-policy.json`; `n/a` for English and for runs without a policy.",
    "",
    "#### Buyer-facing keys not yet approved (not counted, not exempt)",
    "",
    "Checkout, order confirmation, order tracking and email keys still `reviewed: false` in `en`.",
    "The founder approves each exact text before the PR that ships it merges (spec 003 §14 A17",
    "clause 5).",
    "",
  );
  if (unapproved.length === 0) lines.push("none");
  else for (const key of unapproved) lines.push(`- \`${key}\``);
  return lines.join("\n");
}

export interface CliStreams {
  readonly out: { write: (chunk: string) => unknown };
  readonly err: { write: (chunk: string) => unknown };
  readonly appendSummary?: (body: string) => void;
}

function argValue(argv: readonly string[], flag: string): string | undefined {
  const index = argv.indexOf(flag);
  const value = index === -1 ? undefined : argv[index + 1];
  return value === undefined || value === "" ? undefined : value;
}

export async function main(
  argv: readonly string[],
  streams: CliStreams = { out: process.stdout, err: process.stderr },
): Promise<number> {
  const messagesDir = argValue(argv, "--messages-dir");
  const srcDir = argValue(argv, "--src");
  const registryFile = argValue(argv, "--registry");
  const scopeFile = argValue(argv, "--scope");
  const policyFile = argValue(argv, "--policy");
  const attestationsFile = argValue(argv, "--attestations");
  const options: CheckOptions = {
    root: process.cwd(),
    ...(messagesDir === undefined ? {} : { messagesDir }),
    ...(srcDir === undefined ? {} : { srcDir }),
    ...(registryFile === undefined ? {} : { registryFile }),
    ...(scopeFile === undefined ? {} : { scopeFile }),
    ...(policyFile === undefined ? {} : { policyFile }),
    ...(attestationsFile === undefined ? {} : { attestationsFile }),
  };

  const { problems, warnings, rows, unapproved } = await runCheck(options);

  if (argv.includes("--summary") && rows.length > 0) {
    const summary = formatSummary(rows, unapproved);
    streams.out.write(`${summary}\n`);
    streams.appendSummary?.(summary);
  }

  for (const warning of warnings) {
    streams.err.write(
      `${CLI_NAME} warning: ${warning.file}: ${warning.reason}\n`,
    );
  }

  if (problems.length > 0) {
    streams.err.write(`${formatProblems(problems)}\n`);
    return 1;
  }
  streams.out.write(
    `${CLI_NAME}: ${String(rows.length)} locale(s) ok, no missing, unused, stale or malformed key\n`,
  );
  return 0;
}

const isMain =
  typeof process.argv[1] === "string" &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const summaryFile = process.env["GITHUB_STEP_SUMMARY"];
  const code = await main(process.argv.slice(2), {
    out: process.stdout,
    err: process.stderr,
    ...(summaryFile === undefined || summaryFile === ""
      ? {}
      : {
          appendSummary: (body: string) => {
            appendFileSync(summaryFile, `${body}\n`, "utf8");
          },
        }),
  });
  if (code !== 0) process.exit(code);
}
