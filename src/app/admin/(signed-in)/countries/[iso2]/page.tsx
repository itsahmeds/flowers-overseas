/**
 * @purpose GET /admin/countries/[iso2]: one country read-only, its go-live check, the typed-code flip and the fiscal fields
 * @spec 012b
 *
 * Spec 012b §2.8, §5.3 "`/admin/countries/[iso2]`" (AC-25, AC-39 preflight half, AC-24's slice A
 * clause, §14 A-orchestrator-2026-10-20a; TASK-300), after
 * `docs/design/wireframes/admin-country-detail-desktop.dc.html` and `-mobile` and
 * `flows/admin-go-live.dc.html`. Admin layout, English, SSR `no-store`; any admin role reads it.
 *
 * Operations and corridor flags are shown read-only here, with the link to their editor
 * (`./edit`, slice B, AC-24; `admin-country-edit-desktop.dc.html` "the link on the country
 * page"). The go-live card lists the preflight, read-only on any status. Controls that cannot act
 * are absent with the reason as text (spec 004 §14 A20): Go live only on a demo country whose
 * check is clear, Back to demo on a live or disabled one, both only for `country.status`; the
 * fiscal form only while the VAT rate or the supply model is null, with exactly the null inputs,
 * the VAT rate typed in percent and shown back as a percentage with its basis points on a confirm
 * step (`fiscalStep=check&vatPercent=…&supplyModel=…`) before the save (TASK-594).
 */
import { notFound } from "next/navigation";
import type { ReactElement, ReactNode } from "react";
import { z } from "zod";

import {
  type CountryDetailView,
  adminRequestId,
  adminT,
  can,
  catalogueBackupWarning,
  countryDetail,
  requireAdminPage,
  zoneCity,
} from "@/modules/admin";
import {
  type PreflightReason,
  fiscalInputsFor,
  supplyModels,
} from "@/modules/geo";
import {
  formatDate,
  formatList,
  formatNumber,
  formatPercentBp,
  formatRegionName,
} from "@/modules/i18n";
import { AdminActionDialog } from "@/modules/ui/admin/AdminActionDialog";
import {
  AdminButton,
  AdminRefusal,
  AdminToast,
} from "@/modules/ui/admin/AdminControls";
import {
  AdminCell,
  AdminChip,
  AdminCode,
  AdminEmpty,
  AdminField,
  AdminNote,
  AdminRow,
  AdminSecondLine,
  AdminTable,
  AdminTableLink,
  adminControlClass,
  adminFieldAria,
} from "@/modules/ui/admin/AdminData";
import {
  AdminBackLink,
  AdminCard,
  AdminChecklist,
  AdminKeyValues,
  AdminLabel,
  AdminQuiet,
  AdminRecordColumns,
  AdminRecordHead,
  AdminSection,
} from "@/modules/ui/admin/AdminRecord";

import { CORE_MIN_FLORISTS } from "@/config/commerce";

import { setSortWeightAction } from "../../coverage/actions";
import { OrderNumberCard } from "../../coverage/view";
import { AdminFrame } from "../../frame";
import {
  CountryStatusChip,
  countryPagePublished,
  cutoffText,
  daysText,
} from "../status";
import { flipCountryStatusAction, saveFiscalFieldsAction } from "./actions";
import { type FiscalDraft, checkFiscalDraft } from "./fiscal";
import {
  FiscalConfirm,
  VatPercentField,
  fiscalConfirmTitle,
} from "./fiscal-view";

export const dynamic = "force-dynamic";

const list = (value: string | string[] | undefined): string[] =>
  value === undefined ? [] : [value].flat();

const QuerySchema = z
  .object({
    result: z
      .enum([
        "live",
        "demo",
        "disabled",
        "mismatch",
        "conflict",
        "preflight",
        "unchanged",
        "liveToDisabled",
        "disabledToLive",
        "invalid",
        "notFound",
        "forbidden",
      ])
      .optional(),
    publish: z.enum(["requested", "notStarted"]).optional(),
    code: z
      .string()
      .regex(/^[A-Z_]{1,40}$/u)
      .optional(),
    order: z.enum(["saved", "invalid", "notFound", "forbidden"]).optional(),
    fiscal: z
      .enum([
        "saved",
        "invalid",
        "FISCAL_FIELD_ALREADY_SET",
        "notFound",
        "forbidden",
      ])
      .optional(),
    field: z
      .union([z.string(), z.array(z.string())])
      .optional()
      .transform((value) => list(value)),
    fiscalStep: z.literal("check").optional(),
    vatPercent: z.string().max(20).optional(),
    supplyModel: z.string().max(20).optional(),
  })
  .catch({ field: [] });

/** The checklist's lines: §2.8's conditions, the two fiscal reasons on one line as drawn. */
function checks(
  country: CountryDetailView,
  name: string,
): readonly { key: string; met: boolean; text: string }[] {
  const unmet = new Set<PreflightReason>(country.preflight.reasons);
  const noVat = unmet.has("vatRateMissing");
  const noSupply = unmet.has("supplyModelMissing");
  return [
    {
      key: "operations",
      met: !unmet.has("operationsIncomplete"),
      text: adminT("admin.countries.check.operations"),
    },
    {
      key: "fiscal",
      met: !noVat && !noSupply,
      text: adminT(
        noVat && noSupply
          ? "admin.countries.check.fiscalNeither"
          : noVat
            ? "admin.countries.check.fiscalNoVat"
            : noSupply
              ? "admin.countries.check.fiscalNoSupply"
              : "admin.countries.check.fiscal",
      ),
    },
    {
      key: "florist",
      met: !unmet.has("noRealFlorist"),
      text: adminT("admin.countries.check.florist", { country: name }),
    },
    {
      key: "products",
      met: !unmet.has("tooFewSaleableProducts"),
      text: adminT("admin.countries.check.products", {
        count: country.preflight.saleableProducts,
        floor: country.preflight.productFloor,
      }),
    },
    {
      key: "corridor",
      met: !unmet.has("corridorNotReviewed"),
      text: adminT("admin.countries.check.corridor"),
    },
    {
      key: "sanctions",
      met: !unmet.has("sanctioned"),
      text: adminT("admin.countries.check.sanctions", { country: name }),
    },
  ];
}

const CORE_TONES = { pass: "ok", warn: "warn", fail: "bad" } as const;

/**
 * The go-live check's "Core range in {country}" item (spec 004 §14 A-founder-2026-10-24a item 12,
 * AC-113): each core product's florist count here, the verdict as a chip and a sentence, and on a
 * failure the note that the typed code goes past it, recorded in the audit log.
 */
function CoreRangeCheck({
  coreRange,
  name,
}: {
  readonly coreRange: CountryDetailView["preflight"]["coreRange"];
  readonly name: string;
}): ReactElement {
  const zero = coreRange.products.filter((entry) => entry.florists === 0);
  const thin = coreRange.products.filter(
    (entry) => entry.florists < CORE_MIN_FLORISTS,
  );
  return (
    <div className="grid gap-[6px] text-[14px]">
      <p className="flex flex-wrap items-baseline gap-[8px]">
        <span className="font-bold">
          {adminT("admin.countries.coreRange.title", { country: name })}
        </span>
        <AdminChip tone={CORE_TONES[coreRange.verdict]}>
          {adminT(`admin.countries.coreRange.verdict.${coreRange.verdict}`)}
        </AdminChip>
      </p>
      {coreRange.products.length === 0 ? (
        <AdminQuiet>{adminT("admin.countries.coreRange.none")}</AdminQuiet>
      ) : (
        <p className="text-ink-2">
          {formatList(
            coreRange.products.map((entry) =>
              adminT("admin.countries.coreRange.item", {
                product: entry.name,
                count: entry.florists,
              }),
            ),
            "en",
          )}
        </p>
      )}
      <p>
        {coreRange.verdict === "fail"
          ? adminT("admin.countries.coreRange.fail", { count: zero.length })
          : coreRange.verdict === "warn"
            ? adminT("admin.countries.coreRange.warn", {
                count: thin.length,
                min: CORE_MIN_FLORISTS,
              })
            : adminT("admin.countries.coreRange.pass", {
                min: CORE_MIN_FLORISTS,
              })}
      </p>
      {coreRange.verdict === "fail" ? (
        <AdminNote>{adminT("admin.countries.coreRange.override")}</AdminNote>
      ) : null}
    </div>
  );
}

/** One status move's form: the country, the status the page showed, the status asked for. */
function FlipFields({
  country,
  to,
}: {
  readonly country: CountryDetailView;
  readonly to: "live" | "demo";
}): ReactElement {
  return (
    <>
      <input type="hidden" name="iso2" value={country.iso2} />
      <input type="hidden" name="from" value={country.status} />
      <input type="hidden" name="to" value={to} />
    </>
  );
}

function GoLiveDialog({
  country,
  name,
  mismatch,
}: {
  readonly country: CountryDetailView;
  readonly name: string;
  readonly mismatch: boolean;
}): ReactElement {
  const fieldId = "go-live-code";
  const error = mismatch
    ? adminT("admin.countries.result.mismatch", { iso2: country.iso2 })
    : undefined;
  return (
    <AdminActionDialog
      id="go-live"
      openLabel={adminT("admin.countries.goLive.button", { country: name })}
      openTone="primary"
      title={adminT("admin.countries.goLive.title", { country: name })}
      initiallyOpen={mismatch}
      closeLabel={adminT("admin.countries.goLive.cancel")}
    >
      <ul className="text-ink-2 grid list-disc gap-[4px] ps-[20px] text-[14px]">
        <li>
          {adminT("admin.countries.goLive.bodySearch", { country: name })}
        </li>
        <li>{adminT("admin.countries.goLive.bodyOffers")}</li>
        <li>{adminT("admin.countries.goLive.bodyPublish")}</li>
        <li>{adminT("admin.countries.goLive.bodyFirstLive")}</li>
      </ul>
      <form action={flipCountryStatusAction} className="grid gap-[14px]">
        <FlipFields country={country} to="live" />
        <AdminField
          id={fieldId}
          label={adminT("admin.countries.goLive.field", { iso2: country.iso2 })}
          error={error}
        >
          <input
            id={fieldId}
            name="confirmCode"
            type="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className={adminControlClass(error !== undefined)}
            {...adminFieldAria(fieldId, undefined, error)}
          />
        </AdminField>
        <div className="flex justify-end">
          <AdminButton tone="primary">
            {adminT("admin.countries.goLive.confirm")}
          </AdminButton>
        </div>
      </form>
    </AdminActionDialog>
  );
}

function BackToDemoDialog({
  country,
  name,
}: {
  readonly country: CountryDetailView;
  readonly name: string;
}): ReactElement {
  return (
    <AdminActionDialog
      id="back-to-demo"
      openLabel={adminT("admin.countries.backToDemo.button")}
      openTone="danger"
      title={adminT("admin.countries.backToDemo.title", { country: name })}
      closeLabel={adminT("admin.countries.backToDemo.cancel")}
    >
      <p className="text-ink-2 text-[14px]">
        {adminT("admin.countries.backToDemo.body")}
      </p>
      <form action={flipCountryStatusAction} className="flex justify-end">
        <FlipFields country={country} to="demo" />
        <AdminButton tone="dangerFill">
          {adminT("admin.countries.backToDemo.confirm")}
        </AdminButton>
      </form>
    </AdminActionDialog>
  );
}

/** The draft limited to the inputs the go-live form offers: the null ones (§14 A-orchestrator-2026-10-20a). */
function goLiveDraft(
  country: CountryDetailView,
  draft: FiscalDraft,
): FiscalDraft {
  const inputs = fiscalInputsFor(country);
  return {
    vatPercent: inputs.includes("vatRateBp") ? draft.vatPercent : "",
    supplyModel: inputs.includes("supplyModel") ? draft.supplyModel : undefined,
  };
}

/**
 * The accountant's answer: exactly the fiscal inputs whose stored value is null, the VAT rate in
 * percent. A GET to this page: the confirm step shows the values before anything is saved.
 */
function FiscalForm({
  country,
  draft,
  errors,
}: {
  readonly country: CountryDetailView;
  readonly draft: FiscalDraft;
  readonly errors: ReadonlySet<string>;
}): ReactElement | null {
  const inputs = fiscalInputsFor(country);
  if (inputs.length === 0) return null;
  const supplyError = errors.has("supplyModel")
    ? adminT("admin.countries.fiscal.errorSupply")
    : undefined;
  return (
    <form
      method="get"
      action={`/admin/countries/${country.iso2}`}
      className="border-rule grid gap-[12px] border-t pt-[14px]"
    >
      <AdminLabel>{adminT("admin.countries.fiscal.title")}</AdminLabel>
      <AdminQuiet>{adminT("admin.countries.fiscal.note")}</AdminQuiet>
      <input type="hidden" name="fiscalStep" value="check" />
      {inputs.includes("vatRateBp") ? (
        <VatPercentField
          id="fiscal-vat"
          value={draft.vatPercent}
          error={errors.has("vatRateBp")}
        />
      ) : null}
      {inputs.includes("supplyModel") ? (
        <fieldset
          className="grid gap-[6px]"
          {...adminFieldAria("fiscal-supply", undefined, supplyError)}
        >
          <legend className="text-ink-3 mb-[4px] text-[12px] font-bold tracking-[0.08em] uppercase">
            {adminT("admin.countries.fiscal.supply")}
          </legend>
          {supplyModels.map((model) => (
            <label
              key={model}
              className="flex min-h-[32px] items-center gap-[8px] text-[14px]"
            >
              <input
                type="radio"
                name="supplyModel"
                value={model}
                defaultChecked={draft.supplyModel === model}
              />
              {adminT(`admin.countries.supply.${model}`)}
            </label>
          ))}
          {supplyError === undefined ? null : (
            <p
              id="fiscal-supply-error"
              className="text-danger text-[13px] font-bold"
            >
              {supplyError}
            </p>
          )}
        </fieldset>
      ) : null}
      <div>
        <AdminButton>{adminT("admin.countries.fiscal.check")}</AdminButton>
      </div>
    </form>
  );
}

/**
 * The fiscal part of the go-live card: the confirm step when the checked draft would set a value,
 * else the form with each refused input named.
 */
function FiscalPart({
  country,
  name,
  query,
}: {
  readonly country: CountryDetailView;
  readonly name: string;
  readonly query: z.infer<typeof QuerySchema>;
}): ReactElement | null {
  const draft = goLiveDraft(country, {
    vatPercent: query.vatPercent ?? "",
    supplyModel: query.supplyModel,
  });
  const refused = new Set(query.fiscal === "invalid" ? query.field : []);
  if (query.fiscalStep !== "check") {
    return <FiscalForm country={country} draft={draft} errors={refused} />;
  }
  const checked = checkFiscalDraft(draft, country);
  if (!checked.ok) {
    return (
      <FiscalForm
        country={country}
        draft={draft}
        errors={new Set(checked.fields)}
      />
    );
  }
  if (Object.keys(checked.change).length === 0) {
    // Nothing typed: each offered input is missing.
    return (
      <FiscalForm
        country={country}
        draft={draft}
        errors={new Set(fiscalInputsFor(country))}
      />
    );
  }
  return (
    <div className="border-rule grid gap-[12px] border-t pt-[14px]">
      <AdminLabel>{fiscalConfirmTitle(name)}</AdminLabel>
      <FiscalConfirm
        country={country}
        change={checked.change}
        draft={draft}
        action={saveFiscalFieldsAction}
        backPath={`/admin/countries/${country.iso2}`}
        reasonRefused={refused.has("reason")}
      />
    </div>
  );
}

function Outcome({
  query,
  name,
  iso2,
}: {
  readonly query: z.infer<typeof QuerySchema>;
  readonly name: string;
  readonly iso2: string;
}): ReactNode {
  const parts: ReactNode[] = [];
  if (query.result === "live") {
    parts.push(
      <AdminToast key="live">
        {query.publish === "requested"
          ? adminT("admin.countries.result.live", { country: name })
          : adminT("admin.countries.result.liveNoPublish", { country: name })}
      </AdminToast>,
    );
  } else if (query.result === "demo" || query.result === "disabled") {
    parts.push(
      <AdminToast key="demo">
        {adminT("admin.countries.result.demo", { country: name })}
      </AdminToast>,
    );
  } else if (query.result === "conflict" || query.result === "preflight") {
    parts.push(
      <AdminRefusal key="refused">
        {adminT(`admin.countries.result.${query.result}`)}
      </AdminRefusal>,
    );
  } else if (query.result !== undefined && query.result !== "mismatch") {
    parts.push(
      <AdminRefusal key="refused">
        {adminT("admin.countries.result.refused")}
      </AdminRefusal>,
    );
  }
  if (query.publish === "notStarted" && query.code !== undefined) {
    parts.push(
      <AdminRefusal key="publish">
        {adminT("admin.countries.result.publishNotStarted", {
          code: query.code,
        })}
      </AdminRefusal>,
    );
  }
  if (query.fiscal === "saved") {
    parts.push(
      <AdminToast key="fiscal">
        {adminT("admin.countries.fiscal.saved")}
      </AdminToast>,
    );
  } else if (query.fiscal === "FISCAL_FIELD_ALREADY_SET") {
    parts.push(
      <AdminRefusal key="fiscal">
        {adminT("admin.countries.fiscal.alreadySet")}
      </AdminRefusal>,
    );
  }
  return parts.length === 0 ? null : (
    <div className="grid gap-[8px]" data-country={iso2}>
      {parts}
    </div>
  );
}

export default async function CountryPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ iso2: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const session = await requireAdminPage();
  const { iso2: raw } = await params;
  const query = QuerySchema.parse(await searchParams);
  const country = await countryDetail(
    { userId: session.userId, requestId: await adminRequestId() },
    raw.toUpperCase(),
  );
  if (country === undefined) notFound();

  const name = formatRegionName(country.iso2, "en");
  const n = (value: number): string => formatNumber(value, "en");
  const mayFlip = can(session.roles, "country.status");
  const ready = country.preflight.reasons.length === 0;
  const published = (value: boolean): string =>
    value
      ? adminT("admin.countries.published")
      : adminT("admin.countries.notPublished");
  const notSet = adminT("admin.countries.facts.notSet");

  const facts = (
    <AdminSection title={adminT("admin.countries.facts.title")}>
      <AdminCard>
        <AdminKeyValues
          items={[
            {
              key: "vat",
              label: adminT("admin.countries.facts.vatRate"),
              value:
                country.vatRateBp === null ? (
                  notSet
                ) : (
                  <>
                    {formatPercentBp(country.vatRateBp, "en")}{" "}
                    <AdminSecondLine>
                      <AdminCode>
                        {adminT("admin.countries.facts.vatRateCode", {
                          value: String(country.vatRateBp),
                        })}
                      </AdminCode>
                    </AdminSecondLine>
                  </>
                ),
            },
            {
              key: "zone",
              label: adminT("admin.countries.facts.zone"),
              value: country.ianaZone,
            },
            {
              key: "cutoff",
              label: adminT("admin.countries.facts.cutoff"),
              value: cutoffText(country.sameDayCutoffLocal, country.ianaZone),
            },
            {
              key: "days",
              label: adminT("admin.countries.facts.deliveryDays"),
              value:
                country.deliveryDays.length === 0
                  ? notSet
                  : daysText(country.deliveryDays),
            },
            {
              key: "sundays",
              label: adminT("admin.countries.facts.sundays"),
              value: adminT(`admin.countries.sunday.${country.sundayDelivery}`),
            },
            {
              key: "supply",
              label: adminT("admin.countries.facts.supplyModel"),
              value: (
                <>
                  {country.supplyModel === "principal" ||
                  country.supplyModel === "agent"
                    ? adminT(`admin.countries.supply.${country.supplyModel}`)
                    : notSet}
                  <AdminSecondLine>
                    {adminT("admin.countries.facts.supplyNote")}
                  </AdminSecondLine>
                </>
              ),
            },
            {
              key: "guide",
              label: adminT("admin.countries.facts.guide"),
              value: published(country.guidePublished),
            },
            {
              key: "countryPage",
              label: adminT("admin.countries.facts.countryPage"),
              value: published(countryPagePublished(country.iso2)),
            },
          ]}
        />
        <AdminTableLink href={`/admin/countries/${country.iso2}/edit`}>
          {adminT("admin.countries.edit.link")}
        </AdminTableLink>
      </AdminCard>
    </AdminSection>
  );

  const florists = (
    <AdminSection
      title={adminT("admin.countries.florists.title", { country: name })}
    >
      {country.florists.length === 0 ? (
        <AdminEmpty
          title={adminT("admin.countries.florists.empty", { country: name })}
        />
      ) : (
        <AdminTable
          columns={[
            {
              key: "florist",
              label: adminT("admin.countries.florists.colFlorist"),
            },
            {
              key: "status",
              label: adminT("admin.countries.florists.colStatus"),
            },
            {
              key: "products",
              label: adminT("admin.countries.florists.colProducts"),
              align: "end",
            },
          ]}
        >
          {country.florists.map((florist) => (
            <AdminRow key={florist.code} muted={florist.status === "demo"}>
              <AdminCell>
                {florist.legalName}
                <AdminSecondLine>{florist.cityLabel}</AdminSecondLine>
              </AdminCell>
              <AdminCell>
                <AdminChip
                  tone={
                    florist.status === "active"
                      ? "ok"
                      : florist.status === "demo"
                        ? "demo"
                        : "plain"
                  }
                >
                  {adminT(`admin.partners.status.${florist.status}`)}
                </AdminChip>
              </AdminCell>
              <AdminCell align="end">
                {florist.status === "demo"
                  ? adminT("admin.countries.florists.neverCounts")
                  : n(florist.products)}
              </AdminCell>
            </AdminRow>
          ))}
        </AdminTable>
      )}
    </AdminSection>
  );

  const products = (
    <AdminSection
      title={adminT("admin.countries.products.title", { country: name })}
    >
      <AdminCard>
        <AdminKeyValues
          items={[
            {
              key: "priced",
              label: adminT("admin.countries.products.priced"),
              value: n(country.pricedProducts),
              numeric: true,
            },
            {
              key: "saleable",
              label: adminT("admin.countries.products.saleable"),
              value: n(country.saleableProducts),
              numeric: true,
            },
          ]}
        />
      </AdminCard>
    </AdminSection>
  );

  const live = country.status === "live";
  const card = (
    <AdminCard
      title={
        live
          ? adminT("admin.countries.check.liveTitle")
          : adminT("admin.countries.check.title")
      }
    >
      <AdminQuiet>
        {live
          ? adminT("admin.countries.check.liveChecked", { country: name })
          : adminT("admin.countries.check.checked")}
      </AdminQuiet>
      <AdminChecklist
        checks={checks(country, name)}
        metLabel={adminT("admin.countries.check.met")}
        missingLabel={adminT("admin.countries.check.missing")}
      />
      <CoreRangeCheck coreRange={country.preflight.coreRange} name={name} />
      {live && country.preflight.reasons.includes("noRealFlorist") ? (
        <AdminNote>
          {adminT("admin.countries.liveNoFlorist", { country: name })}
        </AdminNote>
      ) : null}
      {country.status === "demo" ? (
        <AdminNote>
          {adminT("admin.countries.demoNote", { country: name })}
        </AdminNote>
      ) : null}
      {country.status === "disabled" ? (
        <AdminNote>
          {adminT("admin.countries.disabledNote", { country: name })}
        </AdminNote>
      ) : null}
      {!mayFlip ? (
        <AdminQuiet>{adminT("admin.countries.noPermission")}</AdminQuiet>
      ) : country.status === "demo" && ready ? (
        <>
          <GoLiveDialog
            country={country}
            name={name}
            mismatch={query.result === "mismatch"}
          />
          <AdminQuiet>
            {adminT("admin.countries.alsoNeeded", { country: name })}
          </AdminQuiet>
        </>
      ) : live ? (
        <>
          <BackToDemoDialog country={country} name={name} />
          <AdminQuiet>{adminT("admin.countries.noDisabled")}</AdminQuiet>
        </>
      ) : country.status === "disabled" ? (
        <BackToDemoDialog country={country} name={name} />
      ) : null}
      {mayFlip ? (
        <FiscalPart country={country} name={name} query={query} />
      ) : null}
    </AdminCard>
  );

  return (
    <AdminFrame
      session={session}
      current="countries"
      backupWarning={await catalogueBackupWarning()}
    >
      <div className="grid gap-[20px]">
        <AdminBackLink href="/admin/countries">
          {adminT("admin.countries.back")}
        </AdminBackLink>
        <AdminRecordHead
          title={name}
          sub={
            <>
              <CountryStatusChip status={country.status} />
              <AdminCode>{country.iso2}</AdminCode>
              <span>
                {country.firstLiveAt === null
                  ? adminT("admin.countries.firstLiveNotYet")
                  : adminT("admin.countries.firstLiveAt", {
                      date: formatDate(
                        country.firstLiveAt,
                        "en",
                        "dayMonthYearTime",
                        session.timeZone,
                      ),
                      timeZone: zoneCity(session.timeZone),
                    })}
              </span>
            </>
          }
        />
        <Outcome query={query} name={name} iso2={country.iso2} />
        <AdminRecordColumns
          main={
            <>
              {facts}
              {florists}
              {products}
            </>
          }
          aside={
            <div className="grid gap-[16px]">
              {card}
              <AdminCard title={adminT("admin.calendar.entry.title")}>
                <AdminQuiet>{adminT("admin.calendar.entry.body")}</AdminQuiet>
                <a
                  href={`/admin/countries/${country.iso2}/calendar`}
                  className="text-link text-[14px] font-bold underline underline-offset-[4px]"
                >
                  {adminT("admin.calendar.entry.link")}
                </a>
              </AdminCard>
              <OrderNumberCard
                title={adminT("admin.countries.order.title")}
                value={adminT("admin.countries.order.value", {
                  weight: country.sortWeight,
                })}
                mayEdit={can(session.roles, "catalogue.edit")}
                action={setSortWeightAction}
                hidden={
                  <input type="hidden" name="iso2" value={country.iso2} />
                }
                field={{
                  id: "sort-weight",
                  name: "sortWeight",
                  label: adminT("admin.countries.order.field"),
                  hint: adminT("admin.countries.order.hint"),
                  defaultValue: String(country.sortWeight),
                  min: -1000,
                  max: 1000,
                  save: adminT("admin.countries.order.save"),
                }}
                saved={
                  query.order === "saved"
                    ? adminT("admin.countries.order.saved")
                    : undefined
                }
                error={
                  query.order === undefined || query.order === "saved"
                    ? undefined
                    : adminT(`admin.countries.order.refused.${query.order}`)
                }
              />
            </div>
          }
        />
      </div>
    </AdminFrame>
  );
}
