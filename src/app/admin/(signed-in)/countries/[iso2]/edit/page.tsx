/**
 * @purpose GET /admin/countries/[iso2]/edit: change a country's delivery operations, switch its guide and correct its VAT rate or supply model, with a confirm step for a live country, the guide and the tax values
 * @spec 012b
 *
 * Spec 012b §2.9 "Country operations and corridor flags", §5.2, AC-24 (TASK-305), after
 * `docs/design/wireframes/admin-country-edit-desktop.dc.html` and `-mobile`. Admin layout,
 * English, SSR `no-store`; any admin role reads it, `country.edit` (admin, ops) edits.
 *
 * Query (GET, non-personal values only): the four delivery values (`ianaZone`,
 * `sameDayCutoffLocal`, `deliveryDays`, `sundayDelivery`) with `step=check` for a live country's
 * confirm step, or echoed after a refusal with `refused=operations&field=…`; `guide=off|on` for the
 * guide's confirm step; `saved=operations|guide`; `unchanged=1`; `refused=guide|forbidden`. The
 * page re-parses echoed values with `CountryOperationsSchema`, so each refused field shows the
 * schema's own message. The guide control is absent with its reason when spec 007's corridor
 * refinement, read here as the save reads it (`corridorIssues`), would refuse taking it down.
 *
 * The VAT rate and supply model (TASK-594, AC-24's `vat_rate_bp` and `supply_model`): for
 * `country.status` (admin) a card whose GET carries `fiscalStep=check&vatPercent=…&supplyModel=…`;
 * the confirm step shows the rate as a percentage with its basis points, then saves with a reason;
 * `refused=fiscal&field=…` echoes the draft after a refusal. Other roles read them in "Not changed
 * here".
 */
import { notFound } from "next/navigation";
import type { ReactElement, ReactNode } from "react";
import { z } from "zod";

import { isCountryIso2 } from "@/config/countries";
import {
  type CountryDetailView,
  adminRequestId,
  adminT,
  can,
  catalogueBackupWarning,
  corridorIssues,
  countryDetail,
  requireAdminPage,
} from "@/modules/admin";
import { formatRegionName } from "@/modules/i18n";
import { AdminRefusal, AdminToast } from "@/modules/ui/admin/AdminControls";
import {
  AdminSchemaMessage,
  AdminTableLink,
} from "@/modules/ui/admin/AdminData";
import {
  AdminBackLink,
  AdminBanner,
  AdminQuiet,
  AdminRecordHead,
} from "@/modules/ui/admin/AdminRecord";

import { AdminFrame } from "../../../frame";
import { CountryStatusChip } from "../../status";
import {
  OPERATION_FIELDS,
  type OperationsDraft,
  type RefusedField,
  changedFields,
  draftFrom,
  draftOfStored,
  parseDraft,
  refusedFieldsOf,
} from "./form";
import {
  type FiscalDraft,
  bpToPercentInput,
  checkFiscalDraft,
  fiscalDraftFrom,
} from "../fiscal";
import {
  DeliveryForm,
  type FieldErrors,
  FiscalCard,
  FiscalReview,
  FixedCard,
  GuideCard,
  GuideConfirm,
  OperationsConfirm,
  ReadOnlyFacts,
  errorLine,
} from "./view";

export const dynamic = "force-dynamic";

const QuerySchema = z.object({
  step: z.literal("check").optional().catch(undefined),
  fiscalStep: z.literal("check").optional().catch(undefined),
  guide: z.enum(["off", "on"]).optional().catch(undefined),
  saved: z.enum(["operations", "guide", "fiscal"]).optional().catch(undefined),
  unchanged: z.literal("1").optional().catch(undefined),
  refused: z
    .enum(["operations", "guide", "fiscal", "forbidden"])
    .optional()
    .catch(undefined),
});
type Query = z.infer<typeof QuerySchema>;

/** The raw query: each key once or repeated, strings only; the values are judged below. */
const SearchSchema = z.record(
  z.string(),
  z.union([z.string(), z.array(z.string())]).optional(),
);

function paramsOf(
  record: Record<string, string | string[] | undefined>,
): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(record)) {
    for (const entry of [value ?? []].flat()) params.append(key, entry);
  }
  return params;
}

/** The refused fields with their plain line and the schema's message for this draft. */
function errorsOf(
  draft: OperationsDraft,
  fields: readonly RefusedField[],
): FieldErrors {
  const parsed = parseDraft(draft);
  const messages = parsed.ok ? {} : parsed.messages;
  const errors: FieldErrors = {};
  for (const field of OPERATION_FIELDS) {
    if (fields.includes(field)) {
      errors[field] = { line: errorLine(field), schema: messages[field] };
    }
  }
  return errors;
}

/** The saved, nothing-changed and refused lines above the cards. */
function Outcome({
  query,
  unchanged,
  fields,
  country,
  name,
}: {
  readonly query: Query;
  /** Nothing to save: the last save, or the checked values, changed nothing. */
  readonly unchanged: boolean;
  readonly fields: readonly RefusedField[];
  readonly country: CountryDetailView;
  readonly name: string;
}): ReactNode {
  if (query.saved !== undefined) {
    return (
      <AdminToast>
        {adminT("admin.countries.edit.saved", { country: name })}
      </AdminToast>
    );
  }
  if (unchanged) {
    return <AdminToast>{adminT("admin.countries.edit.unchanged")}</AdminToast>;
  }
  if (query.refused === "forbidden") {
    return (
      <AdminRefusal>{adminT("admin.countries.edit.forbidden")}</AdminRefusal>
    );
  }
  if (query.refused === "guide" && fields.includes("corridorPagePublished")) {
    const issues = isCountryIso2(country.iso2)
      ? corridorIssues(country.iso2, country.status, false)
      : [];
    return (
      <div className="grid gap-[4px]">
        <AdminRefusal>
          {adminT("admin.countries.edit.guide.refused", { country: name })}
        </AdminRefusal>
        {issues.map((issue) => (
          <AdminSchemaMessage key={issue.message}>
            {issue.message}
          </AdminSchemaMessage>
        ))}
      </div>
    );
  }
  return null;
}

/** Taking the guide down would break spec 007's corridor refinement as the save judges it. */
function guideBlocked(country: CountryDetailView): boolean {
  return (
    country.guidePublished &&
    isCountryIso2(country.iso2) &&
    corridorIssues(country.iso2, country.status, false).length > 0
  );
}

export default async function CountryEditPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ iso2: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const session = await requireAdminPage();
  const { iso2: raw } = await params;
  const search = paramsOf(SearchSchema.parse(await searchParams));
  const query = QuerySchema.parse(Object.fromEntries(search));
  const country = await countryDetail(
    { userId: session.userId, requestId: await adminRequestId() },
    raw.toUpperCase(),
  );
  if (country === undefined) notFound();

  const name = formatRegionName(country.iso2, "en");
  const mayEdit = can(session.roles, "country.edit");
  const live = country.status === "live";
  const blocked = guideBlocked(country);
  const fields = refusedFieldsOf(search.getAll("field"));
  const echoed = search.has("ianaZone");
  const draft = echoed ? draftFrom(search) : draftOfStored(country);

  const reasonRefused = fields.includes("reason");
  const guideStep =
    mayEdit && query.guide !== undefined
      ? query.guide === "on"
        ? !country.guidePublished
        : country.guidePublished && !blocked
      : false;
  const checked =
    mayEdit && live && query.step === "check" && echoed
      ? parseDraft(draft)
      : undefined;
  const review =
    checked?.ok === true &&
    changedFields(country, checked.operations).length > 0
      ? checked.operations
      : undefined;
  // A refused save names its fields; a confirm step whose values do not parse shows every field
  // the schema refuses, as a save would.
  const operationErrors =
    checked !== undefined && !checked.ok
      ? errorsOf(
          draft,
          OPERATION_FIELDS.filter((f) => f in checked.messages),
        )
      : query.refused === "operations"
        ? errorsOf(draft, fields)
        : {};
  const operationsReasonRefused =
    query.refused === "operations" && reasonRefused;
  const refusedCount =
    Object.keys(operationErrors).length + (operationsReasonRefused ? 1 : 0);
  // The VAT rate and supply model (TASK-594): the stored values, or the draft a query echoes.
  const mayCorrect = can(session.roles, "country.status");
  const fiscalDraft: FiscalDraft = search.has("vatPercent")
    ? fiscalDraftFrom(search)
    : {
        vatPercent:
          country.vatRateBp === null ? "" : bpToPercentInput(country.vatRateBp),
        supplyModel: country.supplyModel ?? undefined,
      };
  const fiscalChecked =
    mayCorrect && query.fiscalStep === "check"
      ? checkFiscalDraft(fiscalDraft, country)
      : undefined;
  const fiscalReview =
    fiscalChecked?.ok === true && Object.keys(fiscalChecked.change).length > 0
      ? fiscalChecked.change
      : undefined;
  const fiscalErrors =
    fiscalChecked !== undefined && !fiscalChecked.ok
      ? fiscalChecked.fields
      : query.refused === "fiscal"
        ? search.getAll("field")
        : [];
  const notSetYet =
    mayEdit &&
    (country.sameDayCutoffLocal === null || country.deliveryDays.length === 0);

  let body: ReactNode;
  if (guideStep) {
    body = (
      <GuideConfirm
        country={country}
        name={name}
        publish={query.guide === "on"}
        reasonRefused={query.refused === "guide" && reasonRefused}
      />
    );
  } else if (fiscalReview !== undefined) {
    body = (
      <FiscalReview
        country={country}
        name={name}
        change={fiscalReview}
        draft={fiscalDraft}
        reasonRefused={
          query.refused === "fiscal" &&
          search.getAll("field").includes("reason")
        }
      />
    );
  } else if (review !== undefined) {
    body = (
      <OperationsConfirm
        country={country}
        name={name}
        next={review}
        reasonRefused={operationsReasonRefused}
      />
    );
  } else {
    body = (
      <div className="grid items-start gap-[16px] lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)] lg:gap-[24px]">
        {mayEdit ? (
          <DeliveryForm
            country={country}
            name={name}
            draft={draft}
            errors={operationErrors}
            refusedCount={refusedCount}
            reasonRefused={operationsReasonRefused}
          />
        ) : (
          <ReadOnlyFacts country={country} />
        )}
        <div className="grid min-w-0 content-start gap-[16px]">
          {mayEdit ? (
            <GuideCard country={country} name={name} blocked={blocked} />
          ) : null}
          {mayCorrect ? (
            <FiscalCard
              country={country}
              draft={fiscalDraft}
              errors={fiscalErrors}
            />
          ) : null}
          <FixedCard country={country} name={name} fiscal={!mayCorrect} />
        </div>
      </div>
    );
  }

  return (
    <AdminFrame
      session={session}
      current="countries"
      backupWarning={await catalogueBackupWarning()}
    >
      <div className="grid gap-[20px]">
        <AdminBackLink href={`/admin/countries/${country.iso2}`}>
          {name}
        </AdminBackLink>
        <AdminRecordHead
          title={adminT("admin.countries.edit.title")}
          sub={
            <>
              <CountryStatusChip status={country.status} />
              <span>{name}</span>
              <span>{country.iso2}</span>
            </>
          }
        />
        <p className="max-w-[76ch]">
          <AdminQuiet>
            {adminT("admin.countries.edit.intro", { country: name })}
          </AdminQuiet>{" "}
          <AdminTableLink href="/admin/audit">
            {adminT("admin.nav.audit")}
          </AdminTableLink>
        </p>
        <Outcome
          query={query}
          unchanged={
            query.unchanged !== undefined ||
            (checked?.ok === true && review === undefined) ||
            (fiscalChecked?.ok === true && fiscalReview === undefined)
          }
          fields={fields}
          country={country}
          name={name}
        />
        {notSetYet &&
        !guideStep &&
        review === undefined &&
        fiscalReview === undefined ? (
          <AdminBanner tone="warn">
            {adminT("admin.countries.edit.notSetYet", { country: name })}
          </AdminBanner>
        ) : null}
        {body}
      </div>
    </AdminFrame>
  );
}
