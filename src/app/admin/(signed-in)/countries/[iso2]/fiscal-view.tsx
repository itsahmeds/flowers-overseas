/**
 * @purpose The VAT rate and supply model controls both country forms share: the percentage input, and the confirm step that shows the rate as a percentage with its basis points before saving
 * @spec 012b
 *
 * Spec 012b §2.9 (AC-24) and §14 A-orchestrator-2026-10-20a (AC-25); TASK-594. Server components
 * only: the input posts by GET to its page, which reads it with `./fiscal.ts` and renders
 * `FiscalConfirm`; the confirm step posts the basis points it showed to the page's action, with the
 * reason. Words come from `admin.countries.fiscal.*` and the edit page's review keys.
 */
import type { ReactElement } from "react";

import { type CountryDetailView, adminT } from "@/modules/admin";
import { formatPercentBp } from "@/modules/i18n";
import {
  AdminDiff,
  type AdminDiffRow,
  AdminField,
  AdminTableLink,
  adminControlClass,
  adminFieldAria,
} from "@/modules/ui/admin/AdminData";
import { AdminPendingSubmit } from "@/modules/ui/admin/AdminPendingSubmit";
import { AdminQuiet } from "@/modules/ui/admin/AdminRecord";

import {
  type FiscalChange,
  type FiscalDraft,
  fiscalDraftParams,
} from "./fiscal";

/** The VAT rate input, in percent (`vatPercent`). */
export function VatPercentField({
  id,
  value,
  error,
}: {
  readonly id: string;
  /** The text the input starts with: the echo, or the stored rate. */
  readonly value: string;
  readonly error: boolean;
}): ReactElement {
  const hint = adminT("admin.countries.fiscal.vatHint");
  const message = error ? adminT("admin.countries.fiscal.errorVat") : undefined;
  return (
    <AdminField
      id={id}
      label={adminT("admin.countries.fiscal.vat")}
      hint={hint}
      error={message}
    >
      <input
        id={id}
        name="vatPercent"
        type="text"
        inputMode="decimal"
        autoComplete="off"
        defaultValue={value}
        className={adminControlClass(error)}
        {...adminFieldAria(id, hint, message)}
      />
    </AdminField>
  );
}

/** A VAT rate as the owner reads it: the percentage, then its basis points; or Not set. */
function vatText(bp: number | null): string {
  return bp === null
    ? adminT("admin.countries.facts.notSet")
    : `${formatPercentBp(bp, "en")} ${adminT("admin.countries.facts.vatRateCode", { value: String(bp) })}`;
}

function supplyText(model: string | null): string {
  return model === "principal" || model === "agent"
    ? adminT(`admin.countries.supply.${model}`)
    : adminT("admin.countries.facts.notSet");
}

/** The confirm step's rows: the changed values only, now and after saving. */
export function fiscalDiffRows(
  country: CountryDetailView,
  change: FiscalChange,
): AdminDiffRow[] {
  return [
    ...(change.vatRateBp === undefined
      ? []
      : [
          {
            column: adminT("admin.countries.facts.vatRate"),
            before: { kind: "value", text: vatText(country.vatRateBp) },
            after: { kind: "value", text: vatText(change.vatRateBp) },
          } as const,
        ]),
    ...(change.supplyModel === undefined
      ? []
      : [
          {
            column: adminT("admin.countries.facts.supplyModel"),
            before: { kind: "value", text: supplyText(country.supplyModel) },
            after: { kind: "value", text: supplyText(change.supplyModel) },
          } as const,
        ]),
  ];
}

/** The confirm step's title (each page frames the form its own way). */
export function fiscalConfirmTitle(name: string): string {
  return adminT("admin.countries.fiscal.confirm.title", { country: name });
}

/**
 * The confirm step's form: the rate as a percentage beside its basis points, the reason, and the
 * save. Posts `vatRateBp` (the basis points shown) and `supplyModel` for the changed values only,
 * and the draft as typed so a refused reason can bring this step back.
 */
export function FiscalConfirm({
  country,
  change,
  draft,
  action,
  backPath,
  reasonRefused,
}: {
  readonly country: CountryDetailView;
  readonly change: FiscalChange;
  readonly draft: FiscalDraft;
  readonly action: (formData: FormData) => Promise<void>;
  /** The page the confirm step came from; "Change again" returns there with the draft. */
  readonly backPath: string;
  readonly reasonRefused: boolean;
}): ReactElement {
  const hint = adminT("admin.countries.fiscal.reasonHint");
  const message = reasonRefused
    ? adminT("admin.countries.fiscal.errorReason")
    : undefined;
  return (
    <form action={action} className="grid gap-[12px]">
      <AdminQuiet>{adminT("admin.countries.fiscal.confirm.body")}</AdminQuiet>
      <AdminDiff
        rows={fiscalDiffRows(country, change)}
        columnLabel={adminT("admin.countries.edit.review.field")}
        beforeLabel={adminT("admin.countries.edit.review.before")}
        afterLabel={adminT("admin.countries.edit.review.after")}
        fieldNames="text"
      />
      <input type="hidden" name="iso2" value={country.iso2} />
      {draft.vatPercent === "" ? null : (
        <input type="hidden" name="vatPercent" value={draft.vatPercent} />
      )}
      {change.vatRateBp === undefined ? null : (
        <input
          type="hidden"
          name="vatRateBp"
          value={String(change.vatRateBp)}
        />
      )}
      {change.supplyModel === undefined ? null : (
        <input type="hidden" name="supplyModel" value={change.supplyModel} />
      )}
      <AdminField
        id="fiscal-reason"
        label={adminT("admin.countries.fiscal.reason")}
        hint={hint}
        error={message}
      >
        <textarea
          id="fiscal-reason"
          name="reason"
          rows={3}
          className={`${adminControlClass(reasonRefused)} py-[8px]`}
          {...adminFieldAria("fiscal-reason", hint, message)}
        />
      </AdminField>
      <div className="flex flex-wrap items-center gap-x-[12px] gap-y-[8px]">
        <AdminPendingSubmit
          tone="primary"
          label={adminT("admin.countries.fiscal.save")}
          pendingLabel={adminT("admin.countries.edit.saving")}
        />
        <AdminTableLink
          href={`${backPath}?${fiscalDraftParams(draft).toString()}`}
        >
          {adminT("admin.countries.edit.review.back")}
        </AdminTableLink>
      </div>
    </form>
  );
}
