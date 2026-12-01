/**
 * @purpose GET /admin/translations: per locale and kind, every UI string, guide and page waiting for a reviewer, source beside draft, Approve and Request change
 * @spec 012b
 *
 * Spec 012b §2.9, §5.3 (TASK-303). The queue reads the text this deployment serves against the
 * review ledger (`translationQueue`); repository text is read-only, shown with its file path, and
 * a change request is applied in a pull request (`pnpm i18n:requests`). Machine drafts carry
 * their mark. Approve and Request change are absent, with the reason as text, in a language the
 * reviewer does not hold (spec 004 §14 A20). An approval reaches the public pages at the next
 * build, and the page says so.
 *
 * Drawn in `docs/design/wireframes/admin-translations-{desktop,mobile}.dc.html`: each card is
 * headed by its key (an `h3`), the status chip keeps its tone and the machine mark is the plain
 * chip, and every text box is a labelled keyboard stop so a long text scrolls by keyboard.
 */
import type { ReactElement } from "react";
import { z } from "zod";

import {
  TRANSLATION_KINDS,
  TRANSLATION_LOCALES,
  TRANSLATION_STATUSES,
  type TranslationQueueView,
  TranslationQuerySchema,
  adminRequestId,
  adminT,
  requireAdminPage,
  translationQueue,
} from "@/modules/admin";
import {
  type FileSubjectKind,
  type QueueItem,
  type QueueStatus,
  formatNumber,
} from "@/modules/i18n";
import { AdminPageTitle } from "@/modules/ui/admin/AdminChrome";
import {
  AdminButton,
  AdminRefusal,
  AdminToast,
} from "@/modules/ui/admin/AdminControls";
import {
  AdminChip,
  AdminEmpty,
  AdminField,
  AdminFilterBar,
  AdminFilterSelect,
  AdminFilterSubmit,
  AdminNote,
  AdminTabs,
  adminControlClass,
  adminFieldAria,
} from "@/modules/ui/admin/AdminData";
import { AdminCard, AdminPager } from "@/modules/ui/admin/AdminRecord";

import { AdminFrame } from "../frame";
import { reviewTranslationAction } from "./actions";

export const dynamic = "force-dynamic";

const BASE = "/admin/translations";
const REFUSALS = [
  "invalid",
  "not_a_reviewer",
  "no_display_name",
  "locale_not_granted",
  "permission_denied",
  "unknown_subject",
  "stale_hash",
  "no_supplier_terms",
  "note_required",
] as const;

const OutcomeSchema = z
  .object({
    result: z
      .enum(["approved", "changes_requested", "refused"])
      .optional()
      .catch(undefined),
    reason: z.enum(REFUSALS).optional().catch(undefined),
  })
  .catch({});

const STATUS_TONE: Readonly<Record<QueueStatus, "bad" | "warn" | "sky">> = {
  changes_requested: "bad",
  unreviewed: "warn",
  stale: "sky",
  imported: "warn",
};

function hrefOf(
  view: Pick<TranslationQueueView, "locale">,
  extra: Readonly<Record<string, string>>,
): string {
  return `${BASE}?${new URLSearchParams({ locale: view.locale, ...extra }).toString()}`;
}

function languageOf(locale: string): string {
  const known = z.enum(TRANSLATION_LOCALES).safeParse(locale);
  return known.success
    ? adminT(`admin.translations.locale.${known.data}`)
    : locale;
}

function kindTotal(view: TranslationQueueView, kind: FileSubjectKind): number {
  return TRANSLATION_STATUSES.reduce(
    (sum, status) => sum + view.counts[kind][status],
    0,
  );
}

/** The file the text lives in: the key itself is the card's heading, so it is not repeated. */
function Location({ item }: { readonly item: QueueItem }): ReactElement {
  return (
    <AdminNote>
      {adminT("admin.translations.fileAt", {
        path:
          item.kind === "message" ? `messages/${item.locale}.json` : item.ref,
      })}
    </AdminNote>
  );
}

/**
 * One side of the card. A long text scrolls inside its box, so the box is a keyboard stop
 * (`tabIndex` 0) and a named region, its label the column and the key (axe
 * `scrollable-region-focusable`); the application's `:focus-visible` ring shows on it.
 */
function TextColumn({
  title,
  text,
  lang,
  subject,
}: {
  readonly title: string;
  readonly text: string | null;
  readonly lang: string;
  readonly subject: string;
}): ReactElement {
  return (
    <div className="grid min-w-0 content-start gap-[6px]">
      <p className="text-ink-3 text-[12px] font-bold tracking-[0.08em] uppercase">
        {title}
      </p>
      {text === null ? (
        <AdminNote>{adminT("admin.translations.noSource")}</AdminNote>
      ) : (
        <pre
          lang={lang}
          dir="auto"
          tabIndex={0}
          role="region"
          aria-label={adminT("admin.translations.textRegion", {
            title,
            subject,
          })}
          className="bg-paper-2 max-h-[220px] overflow-auto rounded-[8px] p-[10px] font-sans text-[14px] leading-[1.5] break-words whitespace-pre-wrap"
        >
          {text}
        </pre>
      )}
    </div>
  );
}

function Decision({
  item,
  view,
}: {
  readonly item: QueueItem;
  readonly view: TranslationQueueView;
}): ReactElement {
  const id = `tr-${item.valueHash.slice(0, 12)}`;
  const hidden = (
    <>
      <input type="hidden" name="kind" value={item.kind} />
      <input type="hidden" name="ref" value={item.ref} />
      <input type="hidden" name="locale" value={item.locale} />
      <input type="hidden" name="valueHash" value={item.valueHash} />
      <input type="hidden" name="status" value={view.status ?? ""} />
      <input type="hidden" name="page" value={String(view.page)} />
    </>
  );
  return (
    <div className="grid gap-[10px]">
      <form action={reviewTranslationAction}>
        {hidden}
        <input type="hidden" name="decision" value="approved" />
        <AdminButton tone="primary">
          {adminT("admin.translations.approve")}
        </AdminButton>
      </form>
      <details className="grid gap-[10px]">
        <summary className="text-link min-h-[24px] cursor-pointer text-[14px] font-bold underline underline-offset-[3px]">
          {adminT("admin.translations.requestChange")}
        </summary>
        <form
          action={reviewTranslationAction}
          className="mt-[10px] grid gap-[10px]"
        >
          {hidden}
          <input type="hidden" name="decision" value="changes_requested" />
          <AdminField
            id={`${id}-note`}
            label={adminT("admin.translations.note")}
            hint={adminT("admin.translations.noteHint")}
          >
            <textarea
              id={`${id}-note`}
              name="note"
              rows={3}
              required
              maxLength={2000}
              className={adminControlClass(false)}
              {...adminFieldAria(
                `${id}-note`,
                adminT("admin.translations.noteHint"),
                undefined,
              )}
            />
          </AdminField>
          <AdminField
            id={`${id}-suggested`}
            label={adminT("admin.translations.suggestedLabel")}
            hint={adminT("admin.translations.suggestedHint")}
          >
            <textarea
              id={`${id}-suggested`}
              name="suggestedText"
              rows={3}
              lang={item.locale}
              dir="auto"
              maxLength={20_000}
              className={adminControlClass(false)}
              {...adminFieldAria(
                `${id}-suggested`,
                adminT("admin.translations.suggestedHint"),
                undefined,
              )}
            />
          </AdminField>
          <div>
            <AdminButton tone="danger">
              {adminT("admin.translations.requestChange")}
            </AdminButton>
          </div>
        </form>
      </details>
    </div>
  );
}

function Item({
  item,
  view,
}: {
  readonly item: QueueItem;
  readonly view: TranslationQueueView;
}): ReactElement {
  return (
    <li>
      <AdminCard>
        <div className="flex flex-wrap items-center gap-[6px]">
          <AdminChip tone={STATUS_TONE[item.status]}>
            {adminT(`admin.translations.status.${item.status}`)}
          </AdminChip>
          {item.machine ? (
            <AdminChip>{adminT("admin.translations.machine")}</AdminChip>
          ) : null}
        </div>
        <h3 className="font-mono text-[14px] font-bold [overflow-wrap:anywhere]">
          {item.ref}
        </h3>
        <Location item={item} />
        {item.request === undefined ? null : (
          <div className="grid gap-[4px] text-[14px]">
            <p>
              {adminT("admin.translations.request", {
                note: item.request.note,
              })}
            </p>
            {item.request.suggestedText === null ? null : (
              <p lang={item.locale} dir="auto">
                {adminT("admin.translations.suggested", {
                  text: item.request.suggestedText,
                })}
              </p>
            )}
          </div>
        )}
        <div
          className={`grid gap-[12px] ${item.locale === "en" ? "" : "md:grid-cols-2"}`}
        >
          {item.locale === "en" ? null : (
            <TextColumn
              title={adminT("admin.translations.sourceTitle")}
              text={item.sourceText}
              lang="en"
              subject={item.ref}
            />
          )}
          <TextColumn
            title={adminT("admin.translations.draftTitle", {
              language: languageOf(item.locale),
            })}
            text={item.text}
            lang={item.locale}
            subject={item.ref}
          />
        </div>
        {view.mayDecide ? <Decision item={item} view={view} /> : null}
      </AdminCard>
    </li>
  );
}

function Outcome({
  outcome,
}: {
  readonly outcome: z.infer<typeof OutcomeSchema>;
}): ReactElement | null {
  if (outcome.result === "refused") {
    return (
      <AdminRefusal>
        {adminT(`admin.translations.refused.${outcome.reason ?? "invalid"}`)}{" "}
        {adminT("admin.translations.refusedNote")}
      </AdminRefusal>
    );
  }
  if (outcome.result === undefined) return null;
  return (
    <AdminToast>
      {adminT(`admin.translations.result.${outcome.result}`)}
    </AdminToast>
  );
}

export default async function TranslationsPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const session = await requireAdminPage("translation.attest");
  const params = await searchParams;
  const view = await translationQueue(
    { userId: session.userId, requestId: await adminRequestId() },
    TranslationQuerySchema.parse(params),
  );
  const outcome = OutcomeSchema.parse(params);
  const language = languageOf(view.locale);
  const waiting = TRANSLATION_KINDS.reduce(
    (sum, kind) => sum + kindTotal(view, kind),
    0,
  );
  const pageHref = (page: number): string =>
    hrefOf(view, {
      kind: view.kind,
      ...(view.status === undefined ? {} : { status: view.status }),
      page: String(page),
    });

  return (
    <AdminFrame session={session} current="translations">
      <div className="grid gap-[16px]">
        <header className="grid gap-[6px]">
          <AdminPageTitle>{adminT("admin.translations.title")}</AdminPageTitle>
          <p className="text-ink-3 text-[14px]">
            {adminT("admin.translations.summary", {
              language,
              count: formatNumber(waiting, "en"),
            })}
          </p>
          <AdminNote>{adminT("admin.translations.nextBuild")}</AdminNote>
        </header>
        <Outcome outcome={outcome} />
        <AdminTabs
          label={adminT("admin.translations.localeLabel")}
          tabs={TRANSLATION_LOCALES.map((locale) => ({
            key: locale,
            label: languageOf(locale),
            href: `${BASE}?locale=${locale}`,
            current: locale === view.locale,
          }))}
        />
        {view.mayDecide ? null : (
          <AdminNote>
            {adminT("admin.translations.notGranted", { language })}
          </AdminNote>
        )}
        {waiting === 0 ? (
          <AdminEmpty
            title={adminT("admin.translations.empty", { language })}
          />
        ) : (
          <>
            <AdminTabs
              label={adminT("admin.translations.kindsLabel")}
              tabs={TRANSLATION_KINDS.map((kind) => ({
                key: kind,
                label: adminT(`admin.translations.kind.${kind}`),
                count: formatNumber(kindTotal(view, kind), "en"),
                href: hrefOf(view, { kind }),
                current: kind === view.kind,
              }))}
            />
            <AdminFilterBar
              action={BASE}
              label={adminT("admin.translations.statusLabel")}
            >
              <input type="hidden" name="locale" value={view.locale} />
              <input type="hidden" name="kind" value={view.kind} />
              <AdminFilterSelect
                id="tr-status"
                name="status"
                label={adminT("admin.translations.statusLabel")}
                anyLabel={adminT("admin.translations.statusAny")}
                value={view.status}
                options={TRANSLATION_STATUSES.map((status) => ({
                  value: status,
                  label: `${adminT(`admin.translations.status.${status}`)} (${formatNumber(view.counts[view.kind][status], "en")})`,
                }))}
              />
              <AdminFilterSubmit>
                {adminT("admin.translations.show")}
              </AdminFilterSubmit>
            </AdminFilterBar>
            {view.items.length === 0 ? (
              <AdminEmpty title={adminT("admin.translations.filteredEmpty")} />
            ) : (
              <ul className="grid gap-[12px]">
                {view.items.map((item) => (
                  <Item
                    key={`${item.kind}|${item.ref}`}
                    item={item}
                    view={view}
                  />
                ))}
              </ul>
            )}
            <AdminPager
              label={adminT("admin.translations.pagerLabel")}
              summary={adminT("admin.translations.pager", {
                page: formatNumber(view.page, "en"),
                pages: formatNumber(view.pages, "en"),
              })}
              {...(view.page > 1
                ? {
                    previous: {
                      href: pageHref(view.page - 1),
                      label: adminT("admin.translations.previous"),
                    },
                  }
                : {})}
              {...(view.page < view.pages
                ? {
                    next: {
                      href: pageHref(view.page + 1),
                      label: adminT("admin.translations.next"),
                    },
                  }
                : {})}
            />
          </>
        )}
      </div>
    </AdminFrame>
  );
}
