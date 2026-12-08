/**
 * @purpose The applied report and the photo step of /admin/catalogue/import/[id] (012b AC-43, AC-45, AC-48)
 * @spec 012b
 *
 * Spec 012b §14.5, §14.7, §14.8 (TASK-320), after `docs/design/wireframes/admin-catalogue-import-*`
 * (applied report, photo step, photo step closed). The report is read back from the audit log by
 * Apply's request id (`importReport`): the drafts created, the prices written, the texts waiting
 * for a reviewer with a link to each copy tab, and what the upload left alone. The photo step is
 * open while the payload is held; the drop is a client island over the photos handler.
 */
import type { ReactElement } from "react";

import { isCurrencyCode } from "@/config/currencies";
import { adminT, type ImportReport } from "@/modules/admin";
import { formatDate, formatMoney } from "@/modules/i18n";
import { AdminRefusal, AdminToast } from "@/modules/ui/admin/AdminControls";
import { ImportPhotoDrop } from "@/modules/ui/admin/ImportPhotoDrop";

const PRODUCTS = "/admin/catalogue/products";
const CARD =
  "bg-card grid gap-[10px] rounded-[12px] p-[16px] shadow-[inset_0_0_0_1px_var(--color-rule)]";

const PHOTO_REASONS = [
  "unmatched",
  "ambiguous",
  "closed",
  "invalid",
  "empty",
  "too_large",
  "type",
  "too_many_pixels",
  "undecodable",
  "duplicate",
  "supplier_unknown",
  "product_unknown",
  "storage_unconfigured",
  "delivery",
  "supplier_required",
  "provenance",
  "network",
] as const;

type PhotoReason = (typeof PHOTO_REASONS)[number];

function isPhotoReason(reason: string): reason is PhotoReason {
  return (PHOTO_REASONS as readonly string[]).includes(reason);
}

function reasonText(reason: string): string {
  return isPhotoReason(reason)
    ? adminT(`admin.catalogue.import.photos.reason.${reason}`)
    : reason;
}

export function ImportAppliedReport({
  report,
  zone,
  counts,
}: {
  readonly report: ImportReport;
  readonly zone: string;
  readonly counts: {
    readonly rows: number;
    readonly create: number;
    readonly update: number;
    readonly skip: number;
  };
}): ReactElement {
  return (
    <section className="grid gap-[14px]" aria-labelledby="import-report">
      <div
        className="bg-card grid gap-[4px] rounded-[10px] p-[14px] [border-inline-start:4px_solid_var(--color-leaf)]"
        role="status"
        aria-live="polite"
      >
        <h2 id="import-report" className="font-bold">
          {adminT("admin.catalogue.import.report.saved", {
            count: counts.rows,
          })}
        </h2>
        <p className="text-ink-3 text-[14px]">
          {adminT("admin.catalogue.import.report.meta", {
            at: formatDate(report.appliedAt, "en", "dayMonthYearTime", zone),
            zone,
            by: report.appliedBy,
            rows: counts.rows,
            create: counts.create,
            update: counts.update,
            skip: counts.skip,
          })}
        </p>
      </div>
      <section className={CARD} aria-labelledby="import-prices">
        <h3 id="import-prices" className="text-[16px] font-bold">
          {adminT("admin.catalogue.import.report.pricesTitle")}
        </h3>
        {report.prices.length === 0 ? (
          <p className="text-ink-3 text-[14px]">
            {adminT("admin.catalogue.import.report.pricesNone")}
          </p>
        ) : (
          <ul className="grid gap-[4px] text-[14px]">
            {report.prices.map((price) => (
              <li key={`${price.sku}-${price.iso2}-${price.tierKey}`}>
                <a href={`${PRODUCTS}/${price.sku}?tab=prices`}>{price.sku}</a>{" "}
                {price.tierKey} {price.iso2}{" "}
                <strong>
                  {isCurrencyCode(price.currency)
                    ? formatMoney(
                        {
                          amountMinor: price.amountMinor,
                          currency: price.currency,
                        },
                        "en",
                      )
                    : price.amountMinor}
                </strong>{" "}
                {adminT("admin.catalogue.import.report.priceFrom", {
                  date: price.activeFrom,
                })}{" "}
                ·{" "}
                {adminT(
                  price.live
                    ? "admin.catalogue.import.report.onSale"
                    : "admin.catalogue.import.report.draft",
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className={CARD} aria-labelledby="import-drafts">
        <h3 id="import-drafts" className="text-[16px] font-bold">
          {adminT("admin.catalogue.import.report.draftsTitle")}
        </h3>
        {report.created.length === 0 ? (
          <p className="text-ink-3 text-[14px]">
            {adminT("admin.catalogue.import.report.draftsNone")}
          </p>
        ) : (
          <>
            <p className="text-ink-2 text-[14px]">
              {adminT("admin.catalogue.import.report.draftsBody")}
            </p>
            <ul className="grid gap-[4px] text-[14px]">
              {report.created.map((sku) => (
                <li key={sku}>
                  {sku}{" "}
                  <a href={`${PRODUCTS}/${sku}`}>
                    {adminT("admin.catalogue.import.report.open")}
                  </a>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <section className={CARD} aria-labelledby="import-texts">
        <h3 id="import-texts" className="text-[16px] font-bold">
          {adminT("admin.catalogue.import.report.textsTitle")}
        </h3>
        <p className="text-ink-2 text-[14px]">
          {adminT("admin.catalogue.import.report.textsBody")}
        </p>
        {report.unreviewed.length === 0 ? (
          <p className="text-ink-3 text-[14px]">
            {adminT("admin.catalogue.import.report.textsNone")}
          </p>
        ) : (
          <ul className="grid gap-[4px] text-[14px]">
            {report.unreviewed.map((text) => (
              <li key={`${text.sku}-${text.locale}`}>
                {text.sku} <code>{text.locale}</code>{" "}
                <a
                  href={`${PRODUCTS}/${text.sku}?tab=text&locale=${text.locale}`}
                >
                  {adminT("admin.catalogue.import.report.review")}
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className={CARD} aria-labelledby="import-left">
        <h3 id="import-left" className="text-[16px] font-bold">
          {adminT("admin.catalogue.import.report.leftTitle")}
        </h3>
        <ul className="text-ink-2 grid list-disc gap-[2px] ps-[20px] text-[14px]">
          <li>{adminT("admin.catalogue.import.report.leftStatus")}</li>
          <li>{adminT("admin.catalogue.import.report.leftCountry")}</li>
          <li>{adminT("admin.catalogue.import.report.leftPublish")}</li>
          <li>{adminT("admin.catalogue.import.report.leftReview")}</li>
        </ul>
      </section>
    </section>
  );
}

export function ImportPhotoStep({
  importId,
  open,
  until,
  zone,
  names,
  outcome,
}: {
  readonly importId: string;
  readonly open: boolean;
  readonly until: Date;
  readonly zone: string;
  readonly names: readonly { name: string; skus: readonly string[] }[];
  /** A plain form post's answer: added with its SKU, or refused with its code. */
  readonly outcome:
    | { readonly kind: "added"; readonly sku: string }
    | { readonly kind: "refused"; readonly reason: string }
    | undefined;
}): ReactElement {
  if (!open) {
    return (
      <section className={CARD} role="status" aria-labelledby="import-photos">
        <h2 id="import-photos" className="text-[18px] font-bold">
          {adminT("admin.catalogue.import.photos.closed")}
        </h2>
        <p className="text-ink-2 text-[14px]">
          {adminT("admin.catalogue.import.photos.closedBody")}
        </p>
      </section>
    );
  }
  return (
    <section id="photos" className={CARD} aria-labelledby="import-photos">
      <h2 id="import-photos" className="text-[18px] font-bold">
        {adminT("admin.catalogue.import.photos.title")}
      </h2>
      <p className="text-ink-2 text-[14px]">
        {adminT("admin.catalogue.import.photos.body", {
          until: formatDate(until, "en", "dayMonthYearTime", zone),
          zone,
        })}
      </p>
      {outcome?.kind === "added" ? (
        <AdminToast>
          {adminT("admin.catalogue.import.photos.addedOne", {
            sku: outcome.sku,
          })}
        </AdminToast>
      ) : null}
      {outcome?.kind === "refused" ? (
        <AdminRefusal>
          {adminT("admin.catalogue.import.photos.refusedOne", {
            reason: reasonText(outcome.reason),
          })}
        </AdminRefusal>
      ) : null}
      <ImportPhotoDrop
        action={`/admin/api/catalogue/import/${encodeURIComponent(importId)}/photos`}
        labels={{
          choose: adminT("admin.catalogue.import.photos.choose"),
          hint: adminT("admin.catalogue.import.photos.hint"),
          submit: adminT("admin.catalogue.import.photos.submit"),
          progress: adminT("admin.catalogue.import.photos.progress"),
          added: adminT("admin.catalogue.import.photos.added"),
          refused: adminT("admin.catalogue.import.photos.refused"),
        }}
        reasons={Object.fromEntries(
          PHOTO_REASONS.map((reason) => [reason, reasonText(reason)]),
        )}
      />
      <p className="text-ink-3 text-[13px]">
        {adminT("admin.catalogue.import.photos.pendingNote")}
      </p>
      <h3 className="text-[16px] font-bold">
        {adminT("admin.catalogue.import.photos.names")}
      </h3>
      {names.length === 0 ? (
        <p className="text-ink-3 text-[14px]">
          {adminT("admin.catalogue.import.photos.none")}
        </p>
      ) : (
        <ul className="grid gap-[2px] text-[14px]">
          {names.map((item) => (
            <li key={item.name} className="[overflow-wrap:anywhere]">
              <code>{item.name}</code> {item.skus.join(" · ")}
              {item.skus.length > 1
                ? ` · ${adminT("admin.catalogue.import.photos.namedTwice")}`
                : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
