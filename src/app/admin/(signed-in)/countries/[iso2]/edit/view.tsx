/**
 * @purpose The country edit page's cards: the delivery form, its confirm step, the guide card and its confirm step, the VAT rate and supply model card and its confirm step, the read-only facts and "Not changed here"
 * @spec 012b
 *
 * Spec 012b §2.9, AC-24 (TASK-305), drawn on `docs/design/wireframes/admin-country-edit-*.dc.html`.
 * Server components only: every control is a plain form (GET to the page for "Check the changes"
 * and the guide buttons, POST to `./actions.ts` for each save), so the flow works without
 * JavaScript; only the pending words of a save button need it. Words come from
 * `admin.countries.edit.*` and the country page's existing keys.
 */
import type { ReactElement } from "react";

import type { CountryOperations } from "@/config/countries";
import { type CountryDetailView, adminT } from "@/modules/admin";
import { supplyModels } from "@/modules/geo";
import { formatPercentBp } from "@/modules/i18n";
import {
  AdminCheckboxGroup,
  AdminRadioGroup,
} from "@/modules/ui/admin/AdminChoices";
import {
  AdminButton,
  AdminRefusal,
  adminButtonClass,
} from "@/modules/ui/admin/AdminControls";
import {
  AdminChip,
  AdminCode,
  AdminDiff,
  type AdminDiffRow,
  AdminField,
  AdminSecondLine,
  AdminTableLink,
  adminControlClass,
  adminFieldAria,
} from "@/modules/ui/admin/AdminData";
import { AdminPendingSubmit } from "@/modules/ui/admin/AdminPendingSubmit";
import {
  AdminBanner,
  AdminCard,
  AdminKeyValues,
  AdminQuiet,
} from "@/modules/ui/admin/AdminRecord";

import {
  countryPagePublished,
  cutoffText,
  daysText,
  weekdayName,
} from "../../status";
import { type FiscalChange, type FiscalDraft } from "../fiscal";
import {
  FiscalConfirm,
  VatPercentField,
  fiscalConfirmTitle,
} from "../fiscal-view";
import {
  correctCountryFiscalAction,
  saveCountryOperationsAction,
  setCountryGuideAction,
} from "./actions";
import {
  type OperationField,
  type OperationsDraft,
  changedFields,
  draftParams,
} from "./form";

export const editPath = (iso2: string): string =>
  `/admin/countries/${iso2}/edit`;

/** One refused field: the plain line and, under it, the schema's own words. */
export interface FieldError {
  readonly line: string;
  readonly schema: string | undefined;
}
export type FieldErrors = Partial<Record<OperationField, FieldError>>;

const ERROR_KEYS = {
  ianaZone: "admin.countries.edit.error.zone",
  sameDayCutoffLocal: "admin.countries.edit.error.cutoff",
  deliveryDays: "admin.countries.edit.error.days",
  sundayDelivery: "admin.countries.edit.error.sundays",
} as const satisfies Record<OperationField, string>;

/** The plain line of a refused field (`admin.countries.edit.error.*`). */
export function errorLine(field: OperationField): string {
  return adminT(ERROR_KEYS[field]);
}

const SUNDAY_RULES = ["none", "peak", "always"] as const;
const WEEK = [1, 2, 3, 4, 5, 6, 7] as const;

const FORM_GRID = "grid gap-x-[16px] gap-y-[14px] md:grid-cols-2";

function ReasonField({
  id,
  error,
  again = false,
}: {
  readonly id: string;
  readonly error: boolean;
  readonly again?: boolean;
}): ReactElement {
  const hint = adminT(
    again
      ? "admin.countries.edit.reasonAgain"
      : "admin.countries.edit.reasonHint",
  );
  const message = error
    ? adminT("admin.countries.edit.error.reason")
    : undefined;
  return (
    <AdminField
      id={id}
      label={adminT("admin.countries.fiscal.reason")}
      hint={hint}
      error={message}
      full
    >
      <textarea
        id={id}
        name="reason"
        rows={3}
        className={`${adminControlClass(error)} py-[8px]`}
        {...adminFieldAria(id, hint, message)}
      />
    </AdminField>
  );
}

/** The four delivery inputs, filled from the draft, each with its refusal. */
function DeliveryFields({
  draft,
  errors,
}: {
  readonly draft: OperationsDraft;
  readonly errors: FieldErrors;
}): ReactElement {
  const zoneHint = adminT("admin.countries.edit.zoneHint");
  const cutoffHint = adminT("admin.countries.edit.cutoffHint");
  const zone = errors.ianaZone;
  const cutoff = errors.sameDayCutoffLocal;
  return (
    <>
      <AdminField
        id="edit-zone"
        label={adminT("admin.countries.facts.zone")}
        hint={zoneHint}
        error={zone?.line}
        schemaMessage={zone?.schema}
      >
        <input
          id="edit-zone"
          name="ianaZone"
          type="text"
          autoComplete="off"
          spellCheck={false}
          defaultValue={draft.ianaZone}
          className={adminControlClass(zone !== undefined)}
          {...adminFieldAria("edit-zone", zoneHint, zone?.line, zone?.schema)}
        />
      </AdminField>
      <AdminField
        id="edit-cutoff"
        label={adminT("admin.countries.facts.cutoff")}
        hint={cutoffHint}
        error={cutoff?.line}
        schemaMessage={cutoff?.schema}
      >
        <input
          id="edit-cutoff"
          name="sameDayCutoffLocal"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          defaultValue={draft.sameDayCutoffLocal}
          className={adminControlClass(cutoff !== undefined)}
          {...adminFieldAria(
            "edit-cutoff",
            cutoffHint,
            cutoff?.line,
            cutoff?.schema,
          )}
        />
      </AdminField>
      <AdminCheckboxGroup
        id="edit-days"
        legend={adminT("admin.countries.facts.deliveryDays")}
        name="deliveryDays"
        choices={WEEK.map((day) => ({
          value: String(day),
          label: weekdayName(day),
        }))}
        checked={draft.deliveryDays}
        hint={adminT("admin.countries.edit.daysHint")}
        error={errors.deliveryDays?.line}
        schemaMessage={errors.deliveryDays?.schema}
      />
      <AdminRadioGroup
        id="edit-sundays"
        legend={adminT("admin.countries.facts.sundays")}
        name="sundayDelivery"
        choices={SUNDAY_RULES.map((rule) => ({
          value: rule,
          label: adminT(`admin.countries.sunday.${rule}`),
        }))}
        checked={draft.sundayDelivery}
        error={errors.sundayDelivery?.line}
        schemaMessage={errors.sundayDelivery?.schema}
      />
    </>
  );
}

/**
 * The Delivery card. A live country's form is a GET to this page ("Check the changes" opens the
 * confirm step); a demo or disabled one posts the save with its reason in one step.
 */
export function DeliveryForm({
  country,
  name,
  draft,
  errors,
  refusedCount,
  reasonRefused,
}: {
  readonly country: CountryDetailView;
  readonly name: string;
  readonly draft: OperationsDraft;
  readonly errors: FieldErrors;
  /** The fields the last save refused (the count line); 0 when nothing was refused. */
  readonly refusedCount: number;
  readonly reasonRefused: boolean;
}): ReactElement {
  const live = country.status === "live";
  const fields = (
    <>
      {refusedCount === 0 ? null : (
        <AdminRefusal>
          {adminT("admin.countries.edit.refused", { count: refusedCount })}
        </AdminRefusal>
      )}
      <div className={FORM_GRID}>
        <DeliveryFields draft={draft} errors={errors} />
        {live ? (
          <>
            <div className="col-span-full">
              <AdminBanner>
                {adminT("admin.countries.edit.liveNote", { country: name })}
              </AdminBanner>
            </div>
            <div className="col-span-full flex flex-wrap items-center gap-[10px]">
              <button
                type="submit"
                name="step"
                value="check"
                className={adminButtonClass("primary")}
              >
                {adminT("admin.countries.edit.check")}
              </button>
            </div>
          </>
        ) : (
          <>
            <ReasonField
              id="edit-reason"
              error={reasonRefused}
              again={refusedCount > 0}
            />
            <div className="col-span-full flex flex-wrap items-center gap-[10px]">
              <AdminPendingSubmit
                tone="primary"
                label={adminT("admin.countries.fiscal.save")}
                pendingLabel={adminT("admin.countries.edit.saving")}
              />
            </div>
          </>
        )}
      </div>
    </>
  );
  return (
    <AdminCard title={adminT("admin.countries.edit.operations")}>
      {live ? (
        <form
          method="get"
          action={editPath(country.iso2)}
          noValidate
          className="grid gap-[12px]"
        >
          {fields}
        </form>
      ) : (
        <form
          action={saveCountryOperationsAction}
          noValidate
          className="grid gap-[12px]"
        >
          <input type="hidden" name="iso2" value={country.iso2} />
          {fields}
        </form>
      )}
    </AdminCard>
  );
}

function sideText(
  field: OperationField,
  values: {
    readonly ianaZone: string;
    readonly sameDayCutoffLocal: string | null;
    readonly deliveryDays: readonly number[];
    readonly sundayDelivery: CountryOperations["sundayDelivery"];
  },
): string {
  switch (field) {
    case "ianaZone":
      return values.ianaZone;
    case "sameDayCutoffLocal":
      return cutoffText(values.sameDayCutoffLocal, values.ianaZone);
    case "deliveryDays":
      return values.deliveryDays.length === 0
        ? adminT("admin.countries.facts.notSet")
        : daysText(values.deliveryDays);
    case "sundayDelivery":
      return adminT(`admin.countries.sunday.${values.sundayDelivery}`);
  }
}

const FIELD_LABEL_KEYS = {
  ianaZone: "admin.countries.facts.zone",
  sameDayCutoffLocal: "admin.countries.facts.cutoff",
  deliveryDays: "admin.countries.facts.deliveryDays",
  sundayDelivery: "admin.countries.facts.sundays",
} as const satisfies Record<OperationField, string>;

/** The diff of the confirm step: the changed fields only, now and after saving. */
export function diffRows(
  country: CountryDetailView,
  next: CountryOperations,
): AdminDiffRow[] {
  return changedFields(country, next).map((field) => ({
    column: adminT(FIELD_LABEL_KEYS[field]),
    before: { kind: "value", text: sideText(field, country) },
    after: { kind: "value", text: sideText(field, next) },
  }));
}

/**
 * A live country's confirm step: the diff, the reason, and the save, with every one of the four
 * values carried as hidden inputs (not only the changed ones).
 */
export function OperationsConfirm({
  country,
  name,
  next,
  reasonRefused,
}: {
  readonly country: CountryDetailView;
  readonly name: string;
  readonly next: CountryOperations;
  readonly reasonRefused: boolean;
}): ReactElement {
  const values: OperationsDraft = {
    ianaZone: next.ianaZone,
    sameDayCutoffLocal: next.sameDayCutoffLocal,
    deliveryDays: next.deliveryDays.map(String),
    sundayDelivery: next.sundayDelivery,
  };
  return (
    <div className="max-w-[720px]">
      <AdminCard
        title={adminT("admin.countries.edit.review.title", { country: name })}
      >
        <form action={saveCountryOperationsAction} className="grid gap-[12px]">
          <AdminQuiet>
            {adminT("admin.countries.edit.review.body", { country: name })}
          </AdminQuiet>
          <AdminDiff
            rows={diffRows(country, next)}
            columnLabel={adminT("admin.countries.edit.review.field")}
            beforeLabel={adminT("admin.countries.edit.review.before")}
            afterLabel={adminT("admin.countries.edit.review.after")}
            fieldNames="text"
          />
          <input type="hidden" name="iso2" value={country.iso2} />
          <input type="hidden" name="step" value="check" />
          <input type="hidden" name="ianaZone" value={values.ianaZone} />
          <input
            type="hidden"
            name="sameDayCutoffLocal"
            value={values.sameDayCutoffLocal}
          />
          {values.deliveryDays.map((day) => (
            <input key={day} type="hidden" name="deliveryDays" value={day} />
          ))}
          <input
            type="hidden"
            name="sundayDelivery"
            value={values.sundayDelivery}
          />
          <ReasonField id="review-reason" error={reasonRefused} />
          <div className="flex flex-wrap items-center gap-x-[12px] gap-y-[8px]">
            <AdminPendingSubmit
              tone="primary"
              label={adminT("admin.countries.edit.review.confirm")}
              pendingLabel={adminT("admin.countries.edit.saving")}
            />
            <AdminTableLink
              href={`${editPath(country.iso2)}?${draftParams(values).toString()}`}
            >
              {adminT("admin.countries.edit.review.back")}
            </AdminTableLink>
          </div>
        </form>
      </AdminCard>
    </div>
  );
}

function PublishedChip({ value }: { readonly value: boolean }): ReactElement {
  return value ? (
    <AdminChip tone="ok">{adminT("admin.countries.published")}</AdminChip>
  ) : (
    <AdminChip>{adminT("admin.countries.notPublished")}</AdminChip>
  );
}

/**
 * The Guide card: its state, and the button that opens its confirm step; absent with the reason
 * when taking it down would break spec 007's corridor refinement (`blocked`).
 */
export function GuideCard({
  country,
  name,
  blocked,
}: {
  readonly country: CountryDetailView;
  readonly name: string;
  readonly blocked: boolean;
}): ReactElement {
  const on = country.guidePublished;
  return (
    <AdminCard title={adminT("admin.countries.facts.guide")}>
      <p>
        <PublishedChip value={on} />
      </p>
      {blocked ? (
        <AdminBanner>
          {adminT("admin.countries.edit.guide.blocked", { country: name })}
        </AdminBanner>
      ) : (
        <form method="get" action={editPath(country.iso2)}>
          <input type="hidden" name="guide" value={on ? "off" : "on"} />
          <AdminButton tone={on ? "danger" : "ghost"}>
            {adminT(
              on
                ? "admin.countries.edit.guide.down"
                : "admin.countries.edit.guide.up",
            )}
          </AdminButton>
        </form>
      )}
    </AdminCard>
  );
}

/** The guide's confirm step: what changes, the reason, and the switch. */
export function GuideConfirm({
  country,
  name,
  publish,
  reasonRefused,
}: {
  readonly country: CountryDetailView;
  readonly name: string;
  /** `true` publishes the guide, `false` takes it down. */
  readonly publish: boolean;
  readonly reasonRefused: boolean;
}): ReactElement {
  return (
    <div className="max-w-[720px]">
      <AdminCard
        title={adminT(
          publish
            ? "admin.countries.edit.guide.upTitle"
            : "admin.countries.edit.guide.downTitle",
          { country: name },
        )}
      >
        <form action={setCountryGuideAction} className="grid gap-[12px]">
          <AdminQuiet>
            {adminT(
              publish
                ? "admin.countries.edit.guide.upBody"
                : "admin.countries.edit.guide.downBody",
              { country: name },
            )}
          </AdminQuiet>
          <input type="hidden" name="iso2" value={country.iso2} />
          <input
            type="hidden"
            name="guidePublished"
            value={publish ? "true" : "false"}
          />
          <ReasonField id="guide-reason" error={reasonRefused} />
          <div className="flex flex-wrap items-center gap-x-[12px] gap-y-[8px]">
            <AdminPendingSubmit
              tone={publish ? "primary" : "dangerFill"}
              label={adminT(
                publish
                  ? "admin.countries.edit.guide.confirmUp"
                  : "admin.countries.edit.guide.confirmDown",
              )}
              pendingLabel={adminT("admin.countries.edit.saving")}
            />
            <AdminTableLink href={editPath(country.iso2)}>
              {adminT("admin.countries.goLive.cancel")}
            </AdminTableLink>
          </div>
        </form>
      </AdminCard>
    </div>
  );
}

/** Without `country.edit`: the values as text and who can change them. */
export function ReadOnlyFacts({
  country,
}: {
  readonly country: CountryDetailView;
}): ReactElement {
  return (
    <AdminCard title={adminT("admin.countries.edit.operations")}>
      <AdminKeyValues
        variant="tight"
        items={[
          {
            key: "zone",
            label: adminT("admin.countries.facts.zone"),
            value: country.ianaZone,
          },
          {
            key: "cutoff",
            label: adminT("admin.countries.facts.cutoff"),
            value: sideText("sameDayCutoffLocal", country),
          },
          {
            key: "days",
            label: adminT("admin.countries.facts.deliveryDays"),
            value: sideText("deliveryDays", country),
          },
          {
            key: "sundays",
            label: adminT("admin.countries.facts.sundays"),
            value: sideText("sundayDelivery", country),
          },
          {
            key: "guide",
            label: adminT("admin.countries.facts.guide"),
            value: adminT(
              country.guidePublished
                ? "admin.countries.published"
                : "admin.countries.notPublished",
            ),
          },
        ]}
      />
      <AdminQuiet>{adminT("admin.countries.edit.forbidden")}</AdminQuiet>
    </AdminCard>
  );
}

/**
 * The VAT rate and supply model, for `country.status` (admin): a GET to this page whose confirm
 * step shows the rate as a percentage with its basis points before the save (TASK-594).
 */
export function FiscalCard({
  country,
  draft,
  errors,
}: {
  readonly country: CountryDetailView;
  readonly draft: FiscalDraft;
  readonly errors: readonly string[];
}): ReactElement {
  return (
    <AdminCard title={adminT("admin.countries.edit.fiscal.title")}>
      <form
        method="get"
        action={editPath(country.iso2)}
        className="grid gap-[12px]"
      >
        <AdminQuiet>{adminT("admin.countries.edit.fiscal.body")}</AdminQuiet>
        <input type="hidden" name="fiscalStep" value="check" />
        <VatPercentField
          id="edit-vat"
          value={draft.vatPercent}
          error={errors.includes("vatRateBp")}
        />
        <AdminRadioGroup
          id="edit-supply"
          legend={adminT("admin.countries.fiscal.supply")}
          name="supplyModel"
          choices={supplyModels.map((model) => ({
            value: model,
            label: adminT(`admin.countries.supply.${model}`),
          }))}
          checked={draft.supplyModel}
          error={
            errors.includes("supplyModel")
              ? adminT("admin.countries.fiscal.errorSupply")
              : undefined
          }
        />
        <div>
          <AdminButton tone="ghost">
            {adminT("admin.countries.fiscal.check")}
          </AdminButton>
        </div>
      </form>
    </AdminCard>
  );
}

/** The correction's confirm step, in its own card like the other two (TASK-594). */
export function FiscalReview({
  country,
  name,
  change,
  draft,
  reasonRefused,
}: {
  readonly country: CountryDetailView;
  readonly name: string;
  readonly change: FiscalChange;
  readonly draft: FiscalDraft;
  readonly reasonRefused: boolean;
}): ReactElement {
  return (
    <div className="max-w-[720px]">
      <AdminCard title={fiscalConfirmTitle(name)}>
        <FiscalConfirm
          country={country}
          change={change}
          draft={draft}
          action={correctCountryFiscalAction}
          backPath={editPath(country.iso2)}
          reasonRefused={reasonRefused}
        />
      </AdminCard>
    </div>
  );
}

/**
 * "Not changed here": the country page, and, for a viewer without `country.status`, the VAT rate
 * and supply model read only (`fiscal`).
 */
export function FixedCard({
  country,
  name,
  fiscal,
}: {
  readonly country: CountryDetailView;
  readonly name: string;
  readonly fiscal: boolean;
}): ReactElement {
  const notSet = adminT("admin.countries.facts.notSet");
  const fiscalItems = [
    {
      key: "vat",
      label: adminT("admin.countries.facts.vatRate"),
      value:
        country.vatRateBp === null ? (
          <AdminChip tone="bad">{notSet}</AdminChip>
        ) : (
          <>
            {formatPercentBp(country.vatRateBp, "en")}{" "}
            <AdminCode>
              {adminT("admin.countries.facts.vatRateCode", {
                value: String(country.vatRateBp),
              })}
            </AdminCode>
          </>
        ),
    },
    {
      key: "supply",
      label: adminT("admin.countries.facts.supplyModel"),
      value: (
        <>
          {country.supplyModel === "principal" ||
          country.supplyModel === "agent" ? (
            adminT(`admin.countries.supply.${country.supplyModel}`)
          ) : (
            <AdminChip tone="bad">{notSet}</AdminChip>
          )}{" "}
          <AdminSecondLine>
            {adminT("admin.countries.facts.supplyNote")}
          </AdminSecondLine>
        </>
      ),
    },
  ];
  return (
    <AdminCard title={adminT("admin.countries.edit.fixed.title")}>
      <AdminKeyValues
        variant="tight"
        items={[
          ...(fiscal ? fiscalItems : []),
          {
            key: "countryPage",
            label: adminT("admin.countries.facts.countryPage"),
            value: adminT(
              countryPagePublished(country.iso2)
                ? "admin.countries.published"
                : "admin.countries.notPublished",
            ),
          },
        ]}
      />
      {fiscal ? (
        <p>
          <AdminQuiet>{adminT("admin.countries.edit.fixed.fiscal")}</AdminQuiet>
        </p>
      ) : null}
      <p>
        <AdminQuiet>
          {adminT("admin.countries.edit.fixed.countryPage")}
        </AdminQuiet>
      </p>
      <AdminTableLink href={`/admin/countries/${country.iso2}`}>
        {name}
      </AdminTableLink>
    </AdminCard>
  );
}
