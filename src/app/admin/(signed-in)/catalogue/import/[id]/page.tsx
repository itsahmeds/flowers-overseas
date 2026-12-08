/**
 * @purpose GET /admin/catalogue/import/[id]: the check of one upload, every row's outcome, changes and rule ids, the warnings' reasons
 * @spec 012b
 *
 * Spec 012b §14.4, §14.10, §5.3 (TASK-319), after `docs/design/wireframes/admin-catalogue-import-*`
 * (check with errors, warnings waiting for a reason, ready, expired, applied). `catalogue.edit`
 * first. The plan is recomputed from the held payload over today's data (the same `planImport`
 * the upload ran), filtered by `?outcome=` and paged by 100 (`?page=`). Row numbers are the
 * spreadsheet's and each is a row header. The page states whether the upload can be applied and
 * why not, and takes the reasons.
 *
 * TASK-320: once ready, Apply is offered (a server action carrying the plan hash shown); its
 * refusals (changed since the check, a fault or a refused row, already applied, expired) come
 * back as `?apply=` with the row's line, SKU and rule id. An applied upload shows its report and,
 * while the payload is held, the photo step.
 */
import { notFound } from "next/navigation";
import type { ReactElement, ReactNode } from "react";
import { z } from "zod";

import { CATALOGUE_IMPORT_LIMITS } from "@/config/catalogue-import";
import { isCurrencyCode } from "@/config/currencies";
import { type LocaleCode, launchLocales } from "@/config/locales";
import {
  adminRequestId,
  adminT,
  catalogueBackupWarning,
  importPhotoStep,
  importReport,
  importView,
  requireAdminPage,
} from "@/modules/admin";
import {
  IMPORT_RULES,
  type ImportRuleId,
  type PlanIssue,
  type ImportPrice,
  type PlanRow,
  RULE_IDS,
  type RuleId,
  warningsByRule,
} from "@/modules/catalog";
import {
  formatDate,
  formatMoney,
  formatNumber,
  formatPercentBp,
} from "@/modules/i18n";
import { AdminPageTitle } from "@/modules/ui/admin/AdminChrome";
import {
  AdminRefusal,
  AdminToast,
  adminButtonClass,
} from "@/modules/ui/admin/AdminControls";
import {
  AdminChip,
  AdminRow,
  AdminTable,
  AdminTabs,
} from "@/modules/ui/admin/AdminData";

import { AdminPendingSubmit } from "@/modules/ui/admin/AdminPendingSubmit";

import { AdminFrame } from "../../../frame";
import { applyImportAction, saveReasonsAction } from "../actions";

import { ImportAppliedReport, ImportPhotoStep } from "./applied";

export const dynamic = "force-dynamic";

const BASE = "/admin/catalogue/import";
const FILTERS = ["create", "update", "skip", "error", "warning"] as const;
type Filter = (typeof FILTERS)[number];

const QuerySchema = z
  .object({
    outcome: z.enum(FILTERS).optional().catch(undefined),
    page: z.coerce.number().int().min(1).max(1_000).optional().catch(undefined),
    reasons: z.enum(["saved", "refused"]).optional().catch(undefined),
    apply: z
      .enum([
        "done",
        "invalid",
        "not_found",
        "applied",
        "expired",
        "blocked",
        "stale",
        "row_refused",
        "fault",
      ])
      .optional()
      .catch(undefined),
    line: z.coerce.number().int().positive().optional().catch(undefined),
    sku: z
      .string()
      .regex(/^FO-[A-Z]{2}-\d{3}$/u)
      .optional()
      .catch(undefined),
    why: z
      .string()
      .regex(/^[a-z_]+(?:\.[a-z_0-9]+)?$/u)
      .optional()
      .catch(undefined),
    photo: z.enum(["added", "refused"]).optional().catch(undefined),
    reason: z
      .string()
      .regex(/^[a-z_]+$/u)
      .optional()
      .catch(undefined),
  })
  .catch({});

const OUTCOME_TONE = {
  create: "ok",
  update: "ink",
  skip: "plain",
  error: "bad",
} as const;

function isImportRule(rule: string): rule is ImportRuleId {
  return (IMPORT_RULES as readonly string[]).includes(rule);
}

function isRuleId(rule: string): rule is RuleId {
  return (RULE_IDS as readonly string[]).includes(rule);
}

/** The sentence of a rule id: the shared rules' own, or the upload's. */
function ruleText(rule: string): string {
  if (isImportRule(rule)) return adminT(`admin.catalogue.import.rule.${rule}`);
  if (isRuleId(rule)) return adminT(`admin.catalogue.rule.${rule}`);
  return rule;
}

/** A launch locale named like the country (`PL` → `pl`), for the second money rendering. */
function countryLocale(iso2: string): LocaleCode | undefined {
  return launchLocales.find((code) => code === iso2.toLowerCase());
}

function money(
  amountMinor: number,
  currency: string,
  locale: LocaleCode,
): string {
  return isCurrencyCode(currency)
    ? formatMoney({ amountMinor, currency }, locale)
    : String(amountMinor);
}

function PriceLine({ price }: { readonly price: ImportPrice }): ReactElement {
  const local = countryLocale(price.country);
  const fresh = money(price.newMinor, price.currency, "en");
  const localText =
    local === undefined
      ? ""
      : ` (${money(price.newMinor, price.currency, local)})`;
  return (
    <p className="text-[14px]">
      {price.oldMinor === null
        ? adminT("admin.catalogue.import.check.priceNew", {
            country: price.country,
            new: `${fresh}${localText}`,
          })
        : adminT("admin.catalogue.import.check.price", {
            country: price.country,
            old: money(price.oldMinor, price.currency, "en"),
            new: `${fresh}${localText}`,
          })}
      {price.changeBp === null
        ? null
        : ` · ${formatPercentBp(price.changeBp, "en")}`}
      {price.lowestMinor === null
        ? null
        : ` · ${adminT("admin.catalogue.import.check.lowest", { lowest: money(price.lowestMinor, price.currency, "en") })}`}
      {price.suggested ? (
        <>
          {" "}
          <AdminChip tone="sky">
            {adminT("admin.catalogue.import.check.suggested")}
          </AdminChip>
        </>
      ) : null}
      {price.flagged ? (
        <span className="text-ink-3 block text-[13px]">
          {adminT("admin.catalogue.import.check.flagged")}
        </span>
      ) : null}
    </p>
  );
}

function IssueLine({ issue }: { readonly issue: PlanIssue }): ReactElement {
  return (
    <li className={issue.severity === "hard" ? "text-danger" : "text-ink"}>
      <code className="text-[12px]">{issue.column}</code> {ruleText(issue.rule)}{" "}
      <code className="text-ink-3 text-[12px]">{issue.rule}</code>
    </li>
  );
}

function What({ row }: { readonly row: PlanRow }): ReactNode {
  const parts: ReactNode[] = [];
  if (
    row.outcome === "create" &&
    row.derivedSlugs.length + row.changes.length > 0
  ) {
    parts.push(
      <p key="new" className="font-bold">
        {adminT("admin.catalogue.import.check.newBouquet")}
      </p>,
    );
  }
  if (row.changes.length > 0) {
    parts.push(
      <ul key="changes" className="grid gap-[2px] text-[14px]">
        {row.changes.map((change) => (
          <li key={change.column} className="[overflow-wrap:anywhere]">
            <code className="text-[12px]">{change.column}</code>{" "}
            {change.old === null ? null : (
              <>
                <del className="text-ink-3">{change.old}</del> →{" "}
              </>
            )}
            <strong>{change.new}</strong>
          </li>
        ))}
      </ul>,
    );
  }
  for (const derived of row.derivedSlugs) {
    parts.push(
      <p key={`slug-${derived.locale}`} className="text-[14px]">
        {adminT("admin.catalogue.import.check.derivedSlug", derived)}{" "}
        {adminT("admin.catalogue.import.check.derived")}
      </p>,
    );
  }
  if (row.price !== null)
    parts.push(<PriceLine key="price" price={row.price} />);
  if (row.issues.length > 0) {
    parts.push(
      <ul key="issues" className="grid gap-[2px] text-[14px]">
        {row.issues.map((issue) => (
          <IssueLine key={`${issue.rule}-${issue.column}`} issue={issue} />
        ))}
      </ul>,
    );
  }
  if (parts.length === 0) {
    parts.push(
      <p key="same" className="text-ink-3">
        {adminT("admin.catalogue.import.check.same")}
      </p>,
    );
  }
  return <div className="grid gap-[6px]">{parts}</div>;
}

function matches(row: PlanRow, filter: Filter | undefined): boolean {
  if (filter === undefined) return true;
  if (filter === "warning")
    return row.issues.some((issue) => issue.severity === "soft");
  return row.outcome === filter;
}

type Query = z.infer<typeof QuerySchema>;

/** What a refused Apply came back with: nothing was saved, and why. */
function ApplyRefusal({ query }: { readonly query: Query }): ReactNode {
  const at = { line: query.line ?? 0, sku: query.sku ?? "" };
  switch (query.apply) {
    case undefined:
    case "done":
    case "applied":
      return null;
    case "stale":
      return (
        <AdminRefusal>
          <strong>{adminT("admin.catalogue.import.apply.stale")}</strong>{" "}
          {adminT("admin.catalogue.import.apply.staleBody")}
        </AdminRefusal>
      );
    case "fault":
      return (
        <AdminRefusal>
          <strong>{adminT("admin.catalogue.import.apply.fault")}</strong>{" "}
          {adminT("admin.catalogue.import.apply.faultBody", at)}
        </AdminRefusal>
      );
    case "row_refused":
      return (
        <AdminRefusal>
          <strong>
            {adminT("admin.catalogue.import.apply.rowRefused", at)}
          </strong>{" "}
          {adminT("admin.catalogue.import.apply.rowRefusedBody", {
            why: query.why ?? "",
          })}
        </AdminRefusal>
      );
    case "blocked":
      return (
        <AdminRefusal>
          {adminT("admin.catalogue.import.apply.blocked")}
        </AdminRefusal>
      );
    case "expired":
      return (
        <AdminRefusal>
          {adminT("admin.catalogue.import.check.expiredTitle")}
        </AdminRefusal>
      );
    case "invalid":
    case "not_found":
      return (
        <AdminRefusal>
          {adminT("admin.catalogue.import.apply.invalid")}
        </AdminRefusal>
      );
  }
}

export default async function CatalogueImportCheckPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ id: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const session = await requireAdminPage("catalogue.edit");
  const { id } = await params;
  const query = QuerySchema.parse(await searchParams);
  const view = await importView(
    {
      userId: session.userId,
      requestId: await adminRequestId(),
      roles: session.roles,
    },
    id,
  );
  if (view === undefined) notFound();
  const actor = {
    userId: session.userId,
    requestId: await adminRequestId(),
    roles: session.roles,
  };
  const report =
    view.status === "applied" ? await importReport(actor, view.id) : undefined;
  const photos =
    view.status === "applied"
      ? await importPhotoStep(actor, view.id)
      : { open: false, names: [] };
  const zone = session.timeZone;
  const n = (value: number): string => formatNumber(value, "en");
  const until = new Date(
    view.createdAt.getTime() + CATALOGUE_IMPORT_LIMITS.payloadHours * 3_600_000,
  );
  const plan = view.plan;
  const counts = plan?.counts ?? view.counts;
  const warnings =
    plan === null ? new Map<string, PlanRow[]>() : warningsByRule(plan);
  const missing = [...warnings.keys()].filter(
    (rule) => (view.reasons[rule] ?? "") === "",
  ).length;
  const rows =
    plan === null ? [] : plan.rows.filter((row) => matches(row, query.outcome));
  const size = CATALOGUE_IMPORT_LIMITS.previewPageSize;
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.min(query.page ?? 1, pages);
  const shown = rows.slice((page - 1) * size, page * size);
  const href = (filter: Filter | undefined, to = 1): string => {
    const search = new URLSearchParams();
    if (filter !== undefined) search.set("outcome", filter);
    if (to > 1) search.set("page", String(to));
    const text = search.toString();
    return `${BASE}/${view.id}${text === "" ? "" : `?${text}`}`;
  };
  const tally: {
    key: "rows" | "create" | "update" | "skip" | "error" | "warning";
    filter: Filter | undefined;
  }[] = [
    { key: "rows", filter: undefined },
    { key: "create", filter: "create" },
    { key: "update", filter: "update" },
    { key: "skip", filter: "skip" },
    { key: "error", filter: "error" },
    { key: "warning", filter: "warning" },
  ];
  const card =
    "bg-card grid gap-[10px] rounded-[12px] p-[16px] shadow-[inset_0_0_0_1px_var(--color-rule)]";
  const band = (tone: "danger" | "warning" | "ok"): string =>
    `${tone === "danger" ? "bg-blush" : "bg-card"} grid gap-[4px] rounded-[10px] p-[14px] [border-inline-start:4px_solid_var(--color-${tone === "ok" ? "leaf" : tone})]`;

  return (
    <AdminFrame
      session={session}
      current="catalogue"
      backupWarning={await catalogueBackupWarning()}
    >
      <div className="grid gap-[18px]">
        <header className="grid gap-[4px]">
          <a href={BASE} className="text-ink-2 text-[14px]">
            {adminT("admin.catalogue.import.check.back")}
          </a>
          <AdminPageTitle>
            {adminT("admin.catalogue.import.check.title")}
          </AdminPageTitle>
          <p className="text-ink-3 text-[14px]">
            {adminT("admin.catalogue.import.check.meta", {
              format: adminT(`admin.catalogue.import.format.${view.format}`),
              uploaded: formatDate(
                view.createdAt,
                "en",
                "dayMonthYearTime",
                zone,
              ),
              zone,
              by: view.createdBy,
              until: formatDate(until, "en", "dayMonthYearTime", zone),
            })}
          </p>
        </header>
        <nav aria-label={adminT("admin.catalogue.import.check.steps.label")}>
          <ol className="flex flex-wrap gap-[14px] text-[14px]">
            {(["upload", "check", "apply", "photos"] as const).map(
              (step, index) => (
                <li
                  key={step}
                  {...(step === "check"
                    ? { "aria-current": "step" as const }
                    : {})}
                  className={
                    step === "check" ? "text-ink font-bold" : "text-ink-3"
                  }
                >
                  {n(index + 1)} ·{" "}
                  {adminT(`admin.catalogue.import.check.steps.${step}`)}
                </li>
              ),
            )}
          </ol>
        </nav>
        <dl className="grid grid-cols-3 gap-[10px] md:grid-cols-6">
          {tally.map((item) => (
            <div
              key={item.key}
              className="bg-card rounded-[10px] p-[12px] shadow-[inset_0_0_0_1px_var(--color-rule)]"
            >
              <dt className="text-ink-3 text-[12px] font-bold uppercase">
                {adminT(`admin.catalogue.import.check.tally.${item.key}`)}
              </dt>
              <dd className="text-[24px] font-bold tabular-nums">
                {n(counts[item.key])}
              </dd>
            </div>
          ))}
        </dl>
        {view.status === "expired" || plan === null ? (
          <div className={band("warning")} role="status">
            <p className="font-bold">
              {adminT("admin.catalogue.import.check.expiredTitle")}
            </p>
            <p className="text-[14px]">
              {adminT("admin.catalogue.import.check.expiredBody")}
            </p>
            <a href={BASE} className={adminButtonClass("ghost")}>
              {adminT("admin.catalogue.import.check.uploadAgain")}
            </a>
          </div>
        ) : view.status === "applied" ? (
          <>
            {query.apply === "applied" ? (
              <div className={band("warning")} role="status">
                <p className="font-bold">
                  {adminT("admin.catalogue.import.apply.applied")}
                </p>
                <p className="text-[14px]">
                  {adminT("admin.catalogue.import.apply.appliedBody")}
                </p>
              </div>
            ) : null}
            {report === undefined ? (
              <div className={band("ok")} role="status">
                <p className="font-bold">
                  {adminT("admin.catalogue.import.check.appliedTitle")}
                </p>
              </div>
            ) : (
              <ImportAppliedReport
                report={report}
                zone={zone}
                counts={view.counts}
              />
            )}
            <ImportPhotoStep
              importId={view.id}
              open={photos.open}
              until={until}
              zone={zone}
              names={photos.names}
              outcome={
                query.photo === "added" && query.sku !== undefined
                  ? { kind: "added", sku: query.sku }
                  : query.photo === "refused"
                    ? { kind: "refused", reason: query.reason ?? "" }
                    : undefined
              }
            />
          </>
        ) : (
          <div
            className={band(
              counts.error > 0 ? "danger" : missing > 0 ? "warning" : "ok",
            )}
            role="status"
            aria-live="polite"
          >
            {plan.hash === view.planHash ? null : (
              <AdminRefusal>
                {adminT("admin.catalogue.import.check.changed")}
              </AdminRefusal>
            )}
            <ApplyRefusal query={query} />
            {counts.error > 0 ? (
              <>
                <p className="font-bold">
                  {adminT("admin.catalogue.import.check.blockedErrors", {
                    count: counts.error,
                  })}
                </p>
                <p className="text-[14px]">
                  {adminT("admin.catalogue.import.check.blockedErrorsBody")}
                </p>
                <a href={BASE} className={adminButtonClass("ghost")}>
                  {adminT("admin.catalogue.import.check.uploadAgain")}
                </a>
              </>
            ) : missing > 0 ? (
              <>
                <p className="font-bold">
                  {adminT("admin.catalogue.import.check.blockedReasons")}
                </p>
                <p className="text-[14px]">
                  {adminT("admin.catalogue.import.check.blockedReasonsBody", {
                    count: missing,
                  })}
                </p>
              </>
            ) : (
              <>
                <p className="font-bold">
                  {adminT("admin.catalogue.import.check.ready")}
                </p>
                <p className="text-[14px]">
                  {adminT("admin.catalogue.import.check.readyBody")}
                </p>
                {plan.hash === view.planHash ? (
                  <form
                    action={applyImportAction}
                    className="grid gap-[8px] pt-[6px]"
                  >
                    <input type="hidden" name="importId" value={view.id} />
                    <input
                      type="hidden"
                      name="planHash"
                      value={view.planHash}
                    />
                    <ul className="grid list-disc gap-[2px] ps-[20px] text-[14px]">
                      <li>{adminT("admin.catalogue.import.apply.drafts")}</li>
                      <li>{adminT("admin.catalogue.import.apply.prices")}</li>
                    </ul>
                    <p className="text-ink-2 text-[14px]">
                      {adminT("admin.catalogue.import.apply.body")}
                    </p>
                    <div className="flex flex-wrap items-center gap-[10px]">
                      <AdminPendingSubmit
                        label={adminT("admin.catalogue.import.apply.button", {
                          count: counts.rows,
                        })}
                        pendingLabel={adminT(
                          "admin.catalogue.import.apply.pending",
                        )}
                      />
                      <a href={BASE} className={adminButtonClass("ghost")}>
                        {adminT("admin.catalogue.import.check.uploadAgain")}
                      </a>
                    </div>
                  </form>
                ) : (
                  <a href={BASE} className={adminButtonClass("ghost")}>
                    {adminT("admin.catalogue.import.check.uploadAgain")}
                  </a>
                )}
              </>
            )}
          </div>
        )}
        {plan === null ? null : (
          <>
            <AdminTabs
              label={adminT("admin.catalogue.import.check.filters")}
              tabs={[
                {
                  key: "all",
                  label: adminT("admin.catalogue.import.check.all"),
                  href: href(undefined),
                  current: query.outcome === undefined,
                  count: n(counts.rows),
                },
                ...FILTERS.map((filter) => ({
                  key: filter,
                  label: adminT(`admin.catalogue.import.check.tally.${filter}`),
                  href: href(filter),
                  current: query.outcome === filter,
                  count: n(counts[filter]),
                })),
              ]}
            />
            <AdminTable
              caption={adminT(
                query.outcome === undefined
                  ? "admin.catalogue.import.check.caption"
                  : "admin.catalogue.import.check.captionFiltered",
              )}
              columns={[
                {
                  key: "row",
                  label: adminT("admin.catalogue.import.check.columns.row"),
                },
                {
                  key: "sku",
                  label: adminT("admin.catalogue.import.check.columns.sku"),
                },
                {
                  key: "size",
                  label: adminT("admin.catalogue.import.check.columns.size"),
                },
                {
                  key: "country",
                  label: adminT("admin.catalogue.import.check.columns.country"),
                },
                {
                  key: "outcome",
                  label: adminT("admin.catalogue.import.check.columns.outcome"),
                },
                {
                  key: "what",
                  label: adminT("admin.catalogue.import.check.columns.what"),
                },
              ]}
              foot={
                <div className="flex flex-wrap items-center justify-between gap-[10px] text-[13px]">
                  <span>
                    {adminT("admin.catalogue.import.check.page", {
                      from: n(rows.length === 0 ? 0 : (page - 1) * size + 1),
                      to: n(Math.min(page * size, rows.length)),
                      total: n(rows.length),
                    })}
                    {" · "}
                    {adminT("admin.catalogue.import.check.pageSize")}
                  </span>
                  <span className="flex gap-[10px]">
                    {page > 1 ? (
                      <a href={href(query.outcome, page - 1)}>
                        {adminT("admin.catalogue.import.check.previous")}
                      </a>
                    ) : null}
                    {page < pages ? (
                      <a href={href(query.outcome, page + 1)}>
                        {adminT("admin.catalogue.import.check.next")}
                      </a>
                    ) : null}
                  </span>
                </div>
              }
            >
              {shown.map((row) => (
                <AdminRow
                  key={row.line}
                  danger={row.outcome === "error"}
                  highlight={row.outcome === "create"}
                >
                  <th
                    scope="row"
                    className="border-rule border-b px-[14px] py-[10px] text-start align-top tabular-nums"
                  >
                    {n(row.line)}
                  </th>
                  <td className="border-rule border-b px-[14px] py-[10px] align-top whitespace-nowrap">
                    {row.sku ?? ""}
                  </td>
                  <td className="border-rule border-b px-[14px] py-[10px] align-top whitespace-nowrap">
                    {row.size ?? ""}
                  </td>
                  <td className="border-rule border-b px-[14px] py-[10px] align-top">
                    {row.country ?? ""}
                  </td>
                  <td className="border-rule border-b px-[14px] py-[10px] align-top">
                    <AdminChip tone={OUTCOME_TONE[row.outcome]}>
                      {adminT(
                        `admin.catalogue.import.check.outcome.${row.outcome}`,
                      )}
                    </AdminChip>
                  </td>
                  <td className="border-rule border-b px-[14px] py-[10px] align-top">
                    <What row={row} />
                  </td>
                </AdminRow>
              ))}
            </AdminTable>
          </>
        )}
        {plan === null ||
        warnings.size === 0 ||
        view.status !== "previewed" ? null : (
          <section className={card} aria-labelledby="import-reasons">
            <h2 id="import-reasons" className="text-[18px] font-bold">
              {adminT("admin.catalogue.import.reasons.title")}
            </h2>
            <p className="text-ink-2 text-[14px]">
              {adminT("admin.catalogue.import.reasons.body")}
            </p>
            {query.reasons === "saved" ? (
              <AdminToast>
                {adminT("admin.catalogue.import.reasons.saved")}
              </AdminToast>
            ) : null}
            {query.reasons === "refused" ? (
              <AdminRefusal>
                {adminT("admin.catalogue.import.reasons.refused")}
              </AdminRefusal>
            ) : null}
            <form action={saveReasonsAction} className="grid gap-[14px]">
              <input type="hidden" name="importId" value={view.id} />
              {[...warnings.entries()].map(([rule, covered]) => (
                <div key={rule} className="grid gap-[4px]">
                  <p className="text-[14px]">
                    <code className="font-bold">{rule}</code> {ruleText(rule)}
                  </p>
                  <p className="text-ink-3 text-[13px]">
                    {adminT("admin.catalogue.import.reasons.rows", {
                      count: covered.length,
                      rows: covered
                        .map((row) => `${n(row.line)} (${row.sku ?? ""})`)
                        .join(", "),
                    })}
                  </p>
                  <label
                    htmlFor={`reason-${rule}`}
                    className="text-ink-3 text-[12px] font-bold uppercase"
                  >
                    {adminT("admin.catalogue.import.reasons.label")}
                  </label>
                  <textarea
                    id={`reason-${rule}`}
                    name={`reason.${rule}`}
                    defaultValue={view.reasons[rule] ?? ""}
                    placeholder={adminT(
                      "admin.catalogue.import.reasons.placeholder",
                    )}
                    maxLength={500}
                    rows={2}
                    className="border-field-edge bg-card rounded-[8px] border p-[8px] text-[14px]"
                  />
                </div>
              ))}
              <div>
                <button type="submit" className={adminButtonClass("ink")}>
                  {adminT("admin.catalogue.import.reasons.save")}
                </button>
              </div>
            </form>
          </section>
        )}
      </div>
    </AdminFrame>
  );
}
