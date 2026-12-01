/**
 * @purpose The translations queue's pure half: repository text per locale and each subject's queue status from its newest ledger row (AC-33)
 * @spec 012b
 *
 * Spec 012b §2.9 (TASK-303). `/admin/translations` lists, per locale and per kind, every
 * repository subject (a UI string, a corridor guide file, an info or legal page file) that needs
 * a reviewer: **changes requested** (the newest decision asks for a change and the text has not
 * changed since), **unreviewed** (never approved, or approved for a text that has since changed),
 * **stale** (approved for the text served now, but the English source changed since: `plan/03`
 * §6 step 5, still indexable) and **imported, not re-read** (approved through the one-time import
 * of §2.0 item 4 and not yet re-read by a signed-in reviewer). A subject approved in admin for
 * the text served now, against the English served now, is not listed.
 *
 * The text is the text **this deployment serves**: the message catalogues and the generated
 * corridor and info corpora compiled into the bundle. So the hash a reviewer approves is computed
 * on the server from the deployed text (`fileTextHash`), never sent by a browser as the truth: the
 * form's hash only proves which text the reviewer read, and `attest()` refuses it as stale when
 * the deployment serves something else.
 *
 * Pure and database-free (`pnpm check:no-db` scans this module); the ledger reads are the admin
 * module's (`src/modules/admin/translations.ts`).
 */
import {
  type FileSubjectKind,
  fileTextHash,
  type ReviewChannel,
  type ReviewDecision,
  reviewStateOf,
  SOURCE_LOCALE,
} from "./attestation.ts";
import { englishCounterpartPath } from "./file-review.ts";
import { getMessageSource, type MessageCatalogue } from "./messages.ts";

/** One repository subject as this deployment serves it. */
export interface RepositoryText {
  readonly kind: FileSubjectKind;
  /** A message's dot path, or a file's repo-relative path. */
  readonly ref: string;
  readonly locale: string;
  readonly text: string;
  /** The English text it is read beside; `null` for English itself or when there is none. */
  readonly sourceText: string | null;
  /** A machine draft (`source: machine`), marked as such until a native reviewer approves it. */
  readonly machine: boolean;
}

/** The deployed text of one subject, or `undefined` when this deployment serves none. */
export type RepositoryTextLookup = (
  kind: FileSubjectKind,
  ref: string,
  locale: string,
) => RepositoryText | undefined;

export const QUEUE_STATUSES = [
  "changes_requested",
  "unreviewed",
  "stale",
  "imported",
] as const;
export type QueueStatus = (typeof QUEUE_STATUSES)[number];

/** A subject's newest ledger row, as the queue shows it (the change request's note and text). */
export interface QueueHead {
  readonly decision: ReviewDecision;
  readonly valueHash: string;
  readonly sourceHash: string | null;
  readonly channel: ReviewChannel;
  readonly note: string | null;
  readonly suggestedText: string | null;
}

/** One listed subject. */
export interface QueueItem extends RepositoryText {
  readonly status: QueueStatus;
  /** `fileTextHash` of the text served now: what an approval binds to. */
  readonly valueHash: string;
  /** The open change request's note and suggested text (status `changes_requested` only). */
  readonly request?: {
    readonly note: string;
    readonly suggestedText: string | null;
  };
}

/** The key a subject is found under in a head map: `kind|ref`. */
export function queueKey(kind: FileSubjectKind, ref: string): string {
  return `${kind}|${ref}`;
}

/** Where a subject stands in the queue, or `null` when it is reviewed and nothing is pending. */
export function queueStatus(
  head: QueueHead | undefined,
  entry: RepositoryText,
): QueueStatus | null {
  const hash = fileTextHash(entry.kind, entry.text);
  if (head?.decision === "changes_requested" && head.valueHash === hash) {
    return "changes_requested";
  }
  const state = reviewStateOf(
    head,
    hash,
    entry.sourceText === null
      ? null
      : fileTextHash(entry.kind, entry.sourceText),
  );
  if (!state.reviewed) return "unreviewed";
  if (state.stale) return "stale";
  return state.importedNotReRead ? "imported" : null;
}

/** Every subject of `entries` that is in the queue, in the order given. */
export function queueOf(
  entries: readonly RepositoryText[],
  heads: ReadonlyMap<string, QueueHead>,
): QueueItem[] {
  return entries.flatMap((entry): QueueItem[] => {
    const head = heads.get(queueKey(entry.kind, entry.ref));
    const status = queueStatus(head, entry);
    if (status === null) return [];
    const item: QueueItem = {
      ...entry,
      status,
      valueHash: fileTextHash(entry.kind, entry.text),
    };
    return status === "changes_requested" && head?.note != null
      ? [
          {
            ...item,
            request: { note: head.note, suggestedText: head.suggestedText },
          },
        ]
      : [item];
  });
}

export type QueueCounts = Readonly<
  Record<FileSubjectKind, Readonly<Record<QueueStatus, number>>>
>;

/** How many listed subjects each kind has, per status. */
export function queueCounts(items: readonly QueueItem[]): QueueCounts {
  const zero = (): Record<QueueStatus, number> => ({
    changes_requested: 0,
    unreviewed: 0,
    stale: 0,
    imported: 0,
  });
  const counts: Record<FileSubjectKind, Record<QueueStatus, number>> = {
    message: zero(),
    corridor_file: zero(),
    info_page_file: zero(),
  };
  for (const item of items) counts[item.kind][item.status] += 1;
  return counts;
}

/* -------------------------------------------------------------------------- */
/* The deployed text.                                                          */
/* -------------------------------------------------------------------------- */

function stringsOf(
  tree: MessageCatalogue | undefined,
  prefix = "",
): [string, string][] {
  if (tree === undefined) return [];
  return Object.entries(tree).flatMap(([key, value]): [string, string][] => {
    const path = prefix === "" ? key : `${prefix}.${key}`;
    if (typeof value === "string") return [[path, value]];
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? stringsOf(value as MessageCatalogue, path)
      : [];
  });
}

/**
 * Every UI string `locale`'s own catalogue defines (what its pages render in that language; a
 * key it inherits through the fallback chain is the providing locale's subject), with the
 * English value and the manifest's machine-draft mark.
 */
export function messageTexts(locale: string): RepositoryText[] {
  const source = getMessageSource();
  const english = new Map(stringsOf(source.catalogue(SOURCE_LOCALE)));
  const meta = source.meta(locale);
  return stringsOf(source.catalogue(locale)).map(([key, text]) => ({
    kind: "message",
    ref: key,
    locale,
    text,
    sourceText: locale === SOURCE_LOCALE ? null : (english.get(key) ?? null),
    machine: meta?.[key]?.source === "machine",
  }));
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---/u;
const MACHINE_SOURCE = /^source:\s*["']?machine["']?\s*$/mu;

/** Does a content file's frontmatter mark it as a machine draft (`source: machine`)? */
export function isMachineDraftFile(text: string): boolean {
  return MACHINE_SOURCE.test(FRONTMATTER.exec(text)?.[1] ?? "");
}

/** One committed content file: its repo-relative path and its text. */
export interface RepositoryFile {
  readonly ref: string;
  readonly text: string;
}

/**
 * The files of `locale` among `files` (`content/<root>/<locale>/<name>.md`), each beside its
 * English counterpart at the same path under `en`.
 */
export function fileTexts(
  kind: Exclude<FileSubjectKind, "message">,
  files: readonly RepositoryFile[],
  locale: string,
): RepositoryText[] {
  const byRef = new Map(files.map((file) => [file.ref, file.text]));
  return files
    .filter((file) => file.ref.split("/")[2] === locale)
    .map((file) => ({
      kind,
      ref: file.ref,
      locale,
      text: file.text,
      sourceText:
        locale === SOURCE_LOCALE
          ? null
          : (byRef.get(englishCounterpartPath(file.ref, locale)) ?? null),
      machine: isMachineDraftFile(file.text),
    }));
}

/** A lookup over per-locale text lists (`attest()`'s view of the deployed text). */
export function repositoryTextLookupOf(
  textsOf: (locale: string) => readonly RepositoryText[],
): RepositoryTextLookup {
  return (kind, ref, locale) =>
    textsOf(locale).find((entry) => entry.kind === kind && entry.ref === ref);
}
