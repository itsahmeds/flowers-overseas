/**
 * @purpose The translations queue's reads and its one command: repository text against the review ledger, Approve and Request change through attest() (012b AC-33)
 * @spec 012b
 *
 * Spec 012b §2.9, §5.3 (TASK-303).
 *
 *  - `repositoryTexts(locale)`: every UI string, corridor guide file and info or legal page file
 *    of one locale **as this deployment serves it** (the bundled catalogues and the generated
 *    corpora), each beside its English counterpart.
 *  - `translationQueue`: one admin read of the reviewer's locale grants and of the newest ledger
 *    row of every repository subject of the locale, then the pure queue
 *    (`src/modules/i18n/translation-queue.ts`): counts per kind and status, and one page of items.
 *  - `reviewTranslation`: Approve, or Request change (note required, suggested text optional),
 *    through `attest()` only, the ledger's one writer. The hash it binds is computed by the
 *    server from the deployed text; the form's hash is the one the reviewer read, so a text that
 *    changed in between is refused as stale. The row is written in `attest()`'s admin
 *    transaction, which spec 012's audit trigger records (`0044`).
 *
 * A decision recorded here reaches the public pages at the **next build**: the build reads the
 * ledger into `file-review.generated.json` (`pnpm review:index`, migration `0057`). Repository
 * text is never edited here; a change request is applied in a pull request from the list
 * `pnpm i18n:requests` prints.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { staticInfoContentProvider, infoFilePath } from "@/modules/content";
import { CORRIDOR_CONTENT_DIR, corridorCorpus } from "@/modules/geo";
import {
  type AttestInput,
  type AttestOutcome,
  type AttestRefusal,
  attest,
  type FileSubjectKind,
  fileTexts,
  messageTexts,
  type QueueCounts,
  type QueueHead,
  type QueueItem,
  type QueueStatus,
  queueCounts,
  queueKey,
  queueOf,
  type RepositoryText,
  type RepositoryTextLookup,
  repositoryTextLookupOf,
} from "@/modules/i18n";

import { type AdminRunner, adminRunner } from "./users";

export const TRANSLATION_ACTIONS = Object.freeze({
  view: "translations.view",
} as const);

/** The repository subject kinds the queue lists, in tab order (`FILE_SUBJECT_KINDS`). */
export const TRANSLATION_KINDS = [
  "message",
  "corridor_file",
  "info_page_file",
] as const satisfies readonly FileSubjectKind[];

/** The queue statuses, in filter order (`QUEUE_STATUSES`). */
export const TRANSLATION_STATUSES = [
  "changes_requested",
  "unreviewed",
  "stale",
  "imported",
] as const satisfies readonly QueueStatus[];

/** One page of the queue. */
export const TRANSLATION_PAGE_SIZE = 25;

/** The locales a reviewer may pick: the launch catalogues and their content directories. */
export const TRANSLATION_LOCALES = ["en", "en-gb", "de", "pl"] as const;
export type TranslationLocale = (typeof TRANSLATION_LOCALES)[number];

export interface TranslationActor {
  readonly userId: string;
  readonly requestId?: string;
}

/* -------------------------------------------------------------------------- */
/* The deployed text.                                                          */
/* -------------------------------------------------------------------------- */

const textsByLocale = new Map<string, readonly RepositoryText[]>();

/** Every repository subject of `locale` as this deployment serves it (memoised: it never changes). */
export function repositoryTexts(locale: string): readonly RepositoryText[] {
  const cached = textsByLocale.get(locale);
  if (cached !== undefined) return cached;
  const corridors = corridorCorpus().map((file) => ({
    ref: `${CORRIDOR_CONTENT_DIR}/${file.path}`,
    text: file.source,
  }));
  const pages = staticInfoContentProvider.files().map((file) => ({
    ref: infoFilePath(file.path),
    text: file.source,
  }));
  const texts = [
    ...messageTexts(locale),
    ...fileTexts("corridor_file", corridors, locale),
    ...fileTexts("info_page_file", pages, locale),
  ];
  textsByLocale.set(locale, texts);
  return texts;
}

/* -------------------------------------------------------------------------- */
/* The queue.                                                                  */
/* -------------------------------------------------------------------------- */

export const TranslationQuerySchema = z
  .object({
    locale: z.enum(TRANSLATION_LOCALES).optional().catch(undefined),
    kind: z.enum(TRANSLATION_KINDS).optional().catch(undefined),
    status: z.enum(TRANSLATION_STATUSES).optional().catch(undefined),
    page: z.coerce.number().int().min(1).max(10_000).catch(1).default(1),
  })
  .catch({ page: 1 });
export type TranslationQuery = z.infer<typeof TranslationQuerySchema>;

export interface TranslationQueueView {
  /** The locales the reviewer holds in `reviewer_locale`, in `TRANSLATION_LOCALES` order. */
  readonly granted: readonly TranslationLocale[];
  readonly locale: TranslationLocale;
  /** Whether the reviewer may decide in this locale (Approve and Request change shown). */
  readonly mayDecide: boolean;
  readonly kind: FileSubjectKind;
  readonly status: QueueStatus | undefined;
  readonly counts: QueueCounts;
  /** The listed subjects of `kind` (and `status`) on this page. */
  readonly items: readonly QueueItem[];
  /** How many subjects match `kind` (and `status`) in all. */
  readonly matching: number;
  readonly page: number;
  readonly pages: number;
}

export interface TranslationDeps {
  readonly run: AdminRunner;
  readonly texts: (locale: string) => readonly RepositoryText[];
  readonly attest: (
    input: AttestInput,
    repositoryText: RepositoryTextLookup,
  ) => Promise<AttestOutcome>;
}

const defaults: TranslationDeps = {
  run: adminRunner,
  texts: repositoryTexts,
  attest: (input, repositoryText) => attest(input, repositoryText),
};

function context(actor: TranslationActor, action: string) {
  return {
    userId: actor.userId,
    ...(actor.requestId === undefined ? {} : { requestId: actor.requestId }),
    action,
  };
}

const HeadRowSchema = z.object({
  subject_kind: z.enum(TRANSLATION_KINDS),
  subject_ref: z.string(),
  decision: z.enum(["approved", "changes_requested", "rejected"]),
  value_hash: z.string(),
  source_hash: z.string().nullable(),
  channel: z.enum(["admin", "import"]),
  note: z.string().nullable(),
  suggested_text: z.string().nullable(),
});

/** The queue of one locale for one reviewer (see the header). */
export async function translationQueue(
  actor: TranslationActor,
  query: TranslationQuery,
  overrides: Partial<TranslationDeps> = {},
): Promise<TranslationQueueView> {
  const deps: TranslationDeps = { ...defaults, ...overrides };
  const { granted, locale, heads } = await deps.run(
    context(actor, TRANSLATION_ACTIONS.view),
    async (db) => {
      const grants = await db.execute<{ locale_code: string }>(sql`
        SELECT locale_code FROM public.reviewer_locale WHERE user_id = ${actor.userId}::uuid`);
      const held = new Set(grants.map((row) => row.locale_code));
      const locale =
        query.locale ??
        TRANSLATION_LOCALES.find((code) => held.has(code)) ??
        TRANSLATION_LOCALES[0];
      const rows = await db.execute(sql`
        SELECT DISTINCT ON (a.subject_kind, a.subject_ref)
               a.subject_kind, a.subject_ref, a.decision, a.value_hash::text AS value_hash,
               a.source_hash::text AS source_hash, a.channel, a.note, a.suggested_text
          FROM public.review_attestation a
         WHERE a.locale_code = ${locale}
           AND a.subject_kind IN ('message', 'corridor_file', 'info_page_file')
         ORDER BY a.subject_kind, a.subject_ref, a.attested_at DESC,
                  (a.channel = 'admin') DESC, a.id DESC`);
      const map = new Map<string, QueueHead>();
      for (const raw of rows) {
        const row = HeadRowSchema.parse(raw);
        map.set(queueKey(row.subject_kind, row.subject_ref), {
          decision: row.decision,
          valueHash: row.value_hash,
          sourceHash: row.source_hash,
          channel: row.channel,
          note: row.note,
          suggestedText: row.suggested_text,
        });
      }
      return {
        granted: TRANSLATION_LOCALES.filter((code) => held.has(code)),
        locale,
        heads: map,
      };
    },
  );
  const items = queueOf(deps.texts(locale), heads);
  const counts = queueCounts(items);
  const kind =
    query.kind ??
    TRANSLATION_KINDS.find((candidate) =>
      TRANSLATION_STATUSES.some((status) => counts[candidate][status] > 0),
    ) ??
    "message";
  const matching = items.filter(
    (item) =>
      item.kind === kind &&
      (query.status === undefined || item.status === query.status),
  );
  const pages = Math.max(1, Math.ceil(matching.length / TRANSLATION_PAGE_SIZE));
  const page = Math.min(query.page, pages);
  return {
    granted,
    locale,
    mayDecide: granted.includes(locale),
    kind,
    status: query.status,
    counts,
    items: matching.slice(
      (page - 1) * TRANSLATION_PAGE_SIZE,
      page * TRANSLATION_PAGE_SIZE,
    ),
    matching: matching.length,
    page,
    pages,
  };
}

/* -------------------------------------------------------------------------- */
/* The decision.                                                               */
/* -------------------------------------------------------------------------- */

export const TranslationDecisionSchema = z
  .object({
    kind: z.enum(TRANSLATION_KINDS),
    ref: z.string().trim().min(1).max(512),
    locale: z.enum(TRANSLATION_LOCALES),
    decision: z.enum(["approved", "changes_requested"]),
    valueHash: z.string().regex(/^[0-9a-f]{64}$/u),
    note: z.string().trim().max(2000).optional(),
    suggestedText: z.string().max(20_000).optional(),
  })
  .strict();
export type TranslationDecision = z.infer<typeof TranslationDecisionSchema>;

export type TranslationRefusal = AttestRefusal | "invalid";

export type TranslationResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: TranslationRefusal };

/** Approve or Request change on one repository subject, through `attest()` (see the header). */
export async function reviewTranslation(
  actor: TranslationActor,
  input: unknown,
  overrides: Partial<TranslationDeps> = {},
): Promise<TranslationResult> {
  const deps: TranslationDeps = { ...defaults, ...overrides };
  const parsed = TranslationDecisionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const decision = parsed.data;
  const outcome = await deps.attest(
    {
      userId: actor.userId,
      subject: {
        kind: decision.kind,
        ref: decision.ref,
        locale: decision.locale,
      },
      decision: decision.decision,
      valueHash: decision.valueHash,
      ...(decision.note === undefined || decision.note === ""
        ? {}
        : { note: decision.note }),
      ...(decision.suggestedText === undefined ||
      decision.suggestedText.trim() === ""
        ? {}
        : { suggestedText: decision.suggestedText }),
      ...(actor.requestId === undefined ? {} : { requestId: actor.requestId }),
    },
    repositoryTextLookupOf(deps.texts),
  );
  return outcome.ok ? { ok: true } : { ok: false, reason: outcome.refusal };
}
