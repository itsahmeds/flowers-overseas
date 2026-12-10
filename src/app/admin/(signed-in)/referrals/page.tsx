/**
 * @purpose GET /admin/referrals: switch readiness, amounts, programme settings, metrics per currency, the referral list (050 AC-2, AC-3, AC-37, AC-38, AC-48)
 * @spec 050
 *
 * `referrals.view` (admin only); other roles get 403, no session goes to sign-in (the signed-in
 * layout). SSR `no-store` and `noindex` from the admin document and headers. The range is a plain
 * GET form (`?from=&to=&currency=&mode=`, dates and codes only); the metrics and the list are
 * four SQL statements whatever the number of referrals, and no figure adds two currencies. The
 * page has no control that creates credit: its writes are the amounts, the programme, the switch
 * (spec 012's typed key), void a waiting referral and disable a code. Artboards
 * `admin-referrals-{desktop,mobile}.dc.html`.
 */
import type { ReactElement, ReactNode } from "react";
import { z } from "zod";

import { type CurrencyCode, isCurrencyCode } from "@/config/currencies";
import { MAX_CREDIT_SHARE_BP } from "@/config/referrals";
import { SearchParamsSchema } from "@/lib/boundary";
import {
  adminRequestId,
  adminT,
  bpToPercentText,
  listFlags,
  minorToAmountText,
  NO_SCOPE_ROW,
  requireAdminPage,
} from "@/modules/admin";
import {
  addDays,
  financeRunner,
  parseFinanceRange,
} from "@/modules/admin/finance";
import {
  formatDate,
  formatMoney,
  formatNumber,
  formatPercentFromBasisPoints,
  wallClockToInstant,
} from "@/modules/i18n";
import {
  NO_SETTING_ROW,
  type ReadinessGap,
  type ReferralCurrencyMetrics,
  type ReferralListItem,
  REFERRAL_LIST_LIMIT,
  referralList,
  referralMetrics,
  ReferralsRangeSchema,
  referralSettingsView,
  type ReferralSettingsView,
  referralSwitchReadiness,
  type SwitchReadiness,
} from "@/modules/referrals";
import { AdminActionDialog } from "@/modules/ui/admin/AdminActionDialog";
import { AdminPageTitle } from "@/modules/ui/admin/AdminChrome";
import { AdminConfirmSwitch } from "@/modules/ui/admin/AdminConfirmSwitch";
import {
  AdminButton,
  AdminRefusal,
  AdminToast,
} from "@/modules/ui/admin/AdminControls";
import {
  AdminCell,
  AdminChip,
  type AdminChipTone,
  AdminCode,
  AdminEmpty,
  AdminField,
  AdminFilterBar,
  AdminFilterDateRange,
  AdminFilterSelect,
  AdminFilterSubmit,
  AdminNote,
  AdminRow,
  AdminSecondLine,
  AdminTable,
  AdminTableLink,
  adminControlClass,
} from "@/modules/ui/admin/AdminData";
import {
  AdminCard,
  AdminChecklist,
  AdminSection,
} from "@/modules/ui/admin/AdminRecord";

import { AdminFrame } from "../frame";
import {
  disableReferralCodeAction,
  saveReferralProgrammeAction,
  saveReferralSettingsAction,
  toggleReferralsAction,
  voidReferralAction,
} from "./actions";

const GAPS: readonly ReadinessGap[] = [
  "settings_currency",
  "terms_unpublished",
  "tax_question_open",
];

const ResultSchema = z.object({
  result: z.string().optional(),
  field: z.string().optional(),
  reason: z.string().optional(),
  missing: z.string().optional(),
});

const DONE = ["saved", "on", "off", "unchanged", "voided", "disabled"] as const;
const REFUSED = ["stale", "not_pending", "reason", "not_found"] as const;
const FIELDS = [
  "rewardMinor",
  "minOrderMinor",
  "currency",
  "programme",
] as const;
const TOGGLE_REFUSALS = [
  "invalid",
  "unregistered",
  "forbidden",
  "mismatch",
  "conflict",
  "not_seeded",
  "one_way",
] as const;
const END_REASONS = [
  "purchase_not_paid",
  "purchase_cancelled",
  "below_minimum",
  "chargeback",
  "self_referral_payment",
  "repeat_card",
  "referrer_cap",
  "referrer_erased",
  "admin",
] as const;
const SIGNALS = ["same_recipient"] as const;
const COLUMNS = [
  "code",
  "status",
  "endReason",
  "signals",
  "placed",
  "rewarded",
  "actions",
] as const;

/** `value` is one of `list` (a query value or a database text narrowed to a message key). */
function oneOf<T extends string>(
  list: readonly T[],
  value: string | null | undefined,
): value is T {
  return (list as readonly (string | null | undefined)[]).includes(value);
}

/** The outcome the last action redirected with, as one toast or one refusal. */
function Message({
  query,
}: {
  readonly query: z.infer<typeof ResultSchema>;
}): ReactElement | null {
  const { result, field, reason, missing } = query;
  if (result === undefined) return null;
  if (oneOf(DONE, result)) {
    return (
      <AdminToast>{adminT(`admin.referrals.result.${result}`)}</AdminToast>
    );
  }
  if (oneOf(REFUSED, result)) {
    return (
      <AdminRefusal>{adminT(`admin.referrals.refused.${result}`)}</AdminRefusal>
    );
  }
  if (result === "field" && field === "maxCreditShareBp") {
    return (
      <AdminRefusal>
        {adminT("admin.referrals.creditShareTooHigh", {
          max: formatPercentFromBasisPoints(MAX_CREDIT_SHARE_BP, "en"),
        })}
      </AdminRefusal>
    );
  }
  if (result === "field" && oneOf(FIELDS, field)) {
    return (
      <AdminRefusal>
        {adminT("admin.referrals.refused.field", {
          field: adminT(`admin.referrals.fieldError.${field}`),
        })}
      </AdminRefusal>
    );
  }
  if (result === "toggle" && reason === "not_ready") {
    const items = (missing ?? "")
      .split(",")
      .filter((gap) => oneOf(GAPS, gap))
      .map((gap) => adminT(`admin.referrals.switch.check.${gap}`));
    return (
      <AdminRefusal>
        {adminT("admin.referrals.refused.not_ready", {
          missing: items.join("; "),
        })}
      </AdminRefusal>
    );
  }
  if (result === "toggle" && oneOf(TOGGLE_REFUSALS, reason)) {
    return (
      <AdminRefusal>{adminT(`admin.flags.refused.${reason}`)}</AdminRefusal>
    );
  }
  return null;
}

/** The switch value and its optimistic lock, read through spec 012's flag view. */
interface SwitchValue {
  readonly enabled: boolean;
  readonly version: string;
}

function Switch({
  readiness,
  value,
}: {
  readonly readiness: SwitchReadiness;
  readonly value: SwitchValue;
}): ReactElement {
  const labelId = "referrals-switch-label";
  const control =
    !value.enabled && !readiness.ready ? (
      <AdminChip>{adminT("admin.referrals.switch.off")}</AdminChip>
    ) : (
      <AdminConfirmSwitch
        id="referrals-switch"
        checked={value.enabled}
        labelledBy={labelId}
        onLabel={adminT("admin.referrals.switch.on")}
        offLabel={adminT("admin.referrals.switch.off")}
        title={adminT(
          value.enabled
            ? "admin.referrals.switch.confirmTitleOff"
            : "admin.referrals.switch.confirmTitleOn",
        )}
        body={adminT(
          value.enabled
            ? "admin.referrals.switch.confirmBodyOff"
            : "admin.referrals.switch.confirmBodyOn",
        )}
        fieldName="confirmKey"
        fieldLabel={adminT("admin.referrals.switch.confirmField")}
        cancelLabel={adminT("admin.referrals.switch.cancel")}
        confirmLabel={adminT(
          value.enabled
            ? "admin.referrals.switch.turnOff"
            : "admin.referrals.switch.turnOn",
        )}
        action={toggleReferralsAction}
        hidden={{
          enabled: value.enabled ? "off" : "on",
          version: value.version,
        }}
      />
    );
  return (
    <AdminSection title={adminT("admin.referrals.switch.title")}>
      <AdminCard>
        <div className="grid gap-[14px]">
          <AdminChecklist
            checks={GAPS.map((gap) => ({
              key: gap,
              met: !readiness.missing.includes(gap),
              text: adminT(`admin.referrals.switch.check.${gap}`),
            }))}
            metLabel={adminT("admin.referrals.switch.met")}
            missingLabel={adminT("admin.referrals.switch.missing")}
          />
          <AdminNote>
            {adminT("admin.referrals.switch.delivered", {
              count: formatNumber(readiness.deliveredLiveOrders, "en"),
            })}
          </AdminNote>
          <div className="flex items-center justify-between gap-[12px]">
            <span id={labelId} className="font-bold">
              {adminT("admin.referrals.switch.label")}
            </span>
            {control}
          </div>
          <AdminSecondLine>
            {adminT("admin.referrals.switch.note")}
          </AdminSecondLine>
        </div>
      </AdminCard>
    </AdminSection>
  );
}

/** A money amount as the form's text ("5.00"), or empty where none is set. */
function amountText(
  amountMinor: number | null,
  currency: CurrencyCode,
): string {
  return amountMinor === null ? "" : minorToAmountText(amountMinor, currency);
}

function NumberField({
  id,
  name,
  label,
  value,
  hint,
}: {
  readonly id: string;
  readonly name: string;
  readonly label: string;
  readonly value: string;
  readonly hint?: string;
}): ReactElement {
  return (
    <AdminField id={id} label={label} hint={hint}>
      <input
        id={id}
        name={name}
        inputMode="decimal"
        required
        defaultValue={value}
        className={adminControlClass(false)}
        {...(hint === undefined ? {} : { "aria-describedby": `${id}-hint` })}
      />
    </AdminField>
  );
}

function Settings({
  view,
}: {
  readonly view: ReferralSettingsView;
}): ReactElement {
  const { programme } = view;
  return (
    <AdminSection title={adminT("admin.referrals.settings.title")}>
      <AdminCard>
        <div className="grid gap-[16px]">
          <AdminSecondLine>
            {adminT("admin.referrals.settings.lead")}
          </AdminSecondLine>
          {view.settings.flatMap((setting) => {
            const currency = setting.currency;
            if (!isCurrencyCode(currency)) return [];
            const id = `referrals-${currency}`;
            return [
              <form
                key={currency}
                action={saveReferralSettingsAction}
                className="border-rule grid items-end gap-[12px] border-b pb-[14px] md:grid-cols-[80px_1fr_1fr_auto]"
              >
                <input type="hidden" name="currency" value={currency} />
                <input
                  type="hidden"
                  name="updatedAt"
                  value={setting.updatedAt ?? NO_SETTING_ROW}
                />
                <p className="m-0 font-bold">
                  {currency}
                  {setting.rewardMinor === null ? (
                    <AdminSecondLine>
                      {adminT("admin.referrals.settings.notSet")}
                    </AdminSecondLine>
                  ) : null}
                </p>
                <NumberField
                  id={`${id}-reward`}
                  name="reward"
                  label={adminT("admin.referrals.settings.reward")}
                  value={amountText(setting.rewardMinor, currency)}
                />
                <NumberField
                  id={`${id}-minimum`}
                  name="minimum"
                  label={adminT("admin.referrals.settings.minimum")}
                  value={amountText(setting.minOrderMinor, currency)}
                />
                <AdminButton tone="ghost">
                  {adminT("admin.referrals.settings.save", { currency })}
                </AdminButton>
              </form>,
            ];
          })}
          <form
            action={saveReferralProgrammeAction}
            className="grid items-end gap-[12px] md:grid-cols-3"
          >
            <input type="hidden" name="updatedAt" value={programme.updatedAt} />
            <NumberField
              id="referrals-months"
              name="creditValidMonths"
              label={adminT("admin.referrals.programme.creditValidMonths")}
              value={String(programme.creditValidMonths)}
            />
            <NumberField
              id="referrals-cap"
              name="maxRewardsPerReferrer"
              label={adminT("admin.referrals.programme.maxRewardsPerReferrer")}
              value={String(programme.maxRewardsPerReferrer)}
            />
            <NumberField
              id="referrals-share"
              name="maxCreditShare"
              label={adminT("admin.referrals.programme.maxCreditShare")}
              value={bpToPercentText(programme.maxCreditShareBp)}
              hint={adminT("admin.referrals.programme.maxCreditShareHint")}
            />
            <NumberField
              id="referrals-cookie"
              name="cookieDays"
              label={adminT("admin.referrals.programme.cookieDays")}
              value={String(programme.cookieDays)}
            />
            <NumberField
              id="referrals-velocity"
              name="maxFriendUsesPerCodeDay"
              label={adminT(
                "admin.referrals.programme.maxFriendUsesPerCodeDay",
              )}
              value={String(programme.maxFriendUsesPerCodeDay)}
              hint={adminT("admin.referrals.programme.velocityHint")}
            />
            <AdminButton>
              {adminT("admin.referrals.programme.save")}
            </AdminButton>
          </form>
        </div>
      </AdminCard>
    </AdminSection>
  );
}

function Tile({
  label,
  value,
  line,
}: {
  readonly label: string;
  readonly value: string;
  readonly line: string;
}): ReactElement {
  return (
    <AdminCard>
      <p className="text-ink-2 m-0 text-[13px]">{label}</p>
      <p className="m-0 text-[24px] font-bold [font-variant-numeric:lining-nums_tabular-nums]">
        {value}
      </p>
      <AdminSecondLine>{line}</AdminSecondLine>
    </AdminCard>
  );
}

function CurrencyFigures({
  metrics,
  heading,
}: {
  readonly metrics: ReferralCurrencyMetrics;
  readonly heading: string;
}): ReactElement | null {
  const currency = metrics.currency;
  if (!isCurrencyCode(currency)) return null;
  const money = (amountMinor: number) =>
    formatMoney({ amountMinor, currency }, "en");
  const n = (value: number) => formatNumber(value, "en");
  const p = metrics.purchases;
  const total = p.pending + p.rewarded + p.void + p.revoked;
  return (
    <AdminSection title={heading}>
      <div
        className="grid gap-[12px] sm:grid-cols-2 lg:grid-cols-4"
        data-referral-metrics={currency}
      >
        <Tile
          label={adminT("admin.referrals.metrics.purchases")}
          value={n(total)}
          line={adminT("admin.referrals.metrics.purchasesLine", {
            rewarded: n(p.rewarded),
            pending: n(p.pending),
            void: n(p.void),
            revoked: n(p.revoked),
          })}
        />
        <Tile
          label={adminT("admin.referrals.metrics.revenueKept")}
          value={money(metrics.revenueKeptMinor)}
          line={adminT("admin.referrals.metrics.revenueKeptLine")}
        />
        <Tile
          label={adminT("admin.referrals.metrics.friendOffers")}
          value={money(metrics.friendReductionsMinor)}
          line={adminT("admin.referrals.metrics.friendOffersLine")}
        />
        <Tile
          label={adminT("admin.referrals.metrics.granted")}
          value={money(metrics.creditGrantedMinor)}
          line={adminT("admin.referrals.metrics.grantedLine", {
            count: metrics.grants,
          })}
        />
        <Tile
          label={adminT("admin.referrals.metrics.redeemed")}
          value={money(metrics.creditRedeemedMinor)}
          line={adminT("admin.referrals.metrics.redeemedLine", {
            count: metrics.redeemedOrders,
          })}
        />
        <Tile
          label={adminT("admin.referrals.metrics.expired")}
          value={money(metrics.creditExpiredMinor)}
          line={adminT("admin.referrals.metrics.expiredLine")}
        />
        <Tile
          label={adminT("admin.referrals.metrics.revoked")}
          value={money(metrics.creditRevokedMinor)}
          line={adminT("admin.referrals.metrics.revokedLine")}
        />
        <Tile
          label={adminT("admin.referrals.metrics.outstanding")}
          value={money(metrics.creditOutstandingMinor)}
          line={adminT("admin.referrals.metrics.outstandingLine")}
        />
      </div>
    </AdminSection>
  );
}

const STATUS_TONE: Readonly<Record<ReferralListItem["status"], AdminChipTone>> =
  { pending: "sky", rewarded: "ok", void: "plain", revoked: "warn" };

function RowActions({
  item,
}: {
  readonly item: ReferralListItem;
}): ReactElement {
  return (
    <div className="flex flex-wrap gap-[8px]">
      {item.status === "pending" ? (
        <AdminActionDialog
          id={`void-${item.id}`}
          inline
          openLabel={adminT("admin.referrals.void.open")}
          openTone="ghost"
          title={adminT("admin.referrals.void.title")}
        >
          <form action={voidReferralAction} className="grid gap-[12px]">
            <p className="m-0">{adminT("admin.referrals.void.body")}</p>
            <input type="hidden" name="referralId" value={item.id} />
            <input type="hidden" name="updatedAt" value={item.updatedAt} />
            <AdminField
              id={`void-${item.id}-reason`}
              label={adminT("admin.referrals.void.reason")}
              hint={adminT("admin.referrals.void.reasonHint")}
            >
              <textarea
                id={`void-${item.id}-reason`}
                name="reason"
                required
                minLength={10}
                maxLength={500}
                aria-describedby={`void-${item.id}-reason-hint`}
                className={adminControlClass(false)}
              />
            </AdminField>
            <AdminButton tone="danger">
              {adminT("admin.referrals.void.confirm")}
            </AdminButton>
          </form>
        </AdminActionDialog>
      ) : null}
      {item.codeActive ? (
        <AdminActionDialog
          id={`disable-${item.id}`}
          inline
          openLabel={adminT("admin.referrals.disable.open")}
          openTone="ghost"
          title={adminT("admin.referrals.disable.title")}
        >
          <form action={disableReferralCodeAction} className="grid gap-[12px]">
            <p className="m-0">
              {adminT("admin.referrals.disable.code", { code: item.code })}
            </p>
            <p className="m-0">{adminT("admin.referrals.disable.body")}</p>
            <input type="hidden" name="codeId" value={item.codeId} />
            <AdminField
              id={`disable-${item.id}-reason`}
              label={adminT("admin.referrals.disable.reason")}
            >
              <select
                id={`disable-${item.id}-reason`}
                name="reason"
                className={adminControlClass(false)}
              >
                {(["admin_abuse", "admin_other"] as const).map((reason) => (
                  <option key={reason} value={reason}>
                    {adminT(`admin.referrals.disable.reasonOption.${reason}`)}
                  </option>
                ))}
              </select>
            </AdminField>
            <AdminButton tone="danger">
              {adminT("admin.referrals.disable.confirm")}
            </AdminButton>
          </form>
        </AdminActionDialog>
      ) : (
        <AdminNote>{adminT("admin.referrals.list.codeDisabled")}</AdminNote>
      )}
    </div>
  );
}

function List({
  items,
  zone,
}: {
  readonly items: readonly ReferralListItem[];
  readonly zone: string;
}): ReactElement {
  const day = (date: Date | null) =>
    date === null ? "" : formatDate(date, "en", "dayMonthYear", zone);
  const columns = COLUMNS.map((key) => ({
    key,
    label: adminT(`admin.referrals.list.column.${key}`),
  }));
  return (
    <AdminSection title={adminT("admin.referrals.list.title")}>
      <AdminTable columns={columns}>
        {items.map((item) => (
          <AdminRow key={item.id}>
            <AdminCell top>
              <AdminCode>{item.code}</AdminCode>
              {item.orderId === null ? null : (
                <AdminSecondLine>
                  <AdminTableLink href={`/admin/orders/${item.orderId}`}>
                    {adminT("admin.referrals.list.order")}
                  </AdminTableLink>
                </AdminSecondLine>
              )}
            </AdminCell>
            <AdminCell top>
              <AdminChip tone={STATUS_TONE[item.status]}>
                {adminT(`admin.referrals.list.status.${item.status}`)}
              </AdminChip>
            </AdminCell>
            <AdminCell top>
              {oneOf(END_REASONS, item.endReason)
                ? adminT(`admin.referrals.list.endReason.${item.endReason}`)
                : ""}
            </AdminCell>
            <AdminCell top>
              {item.signals
                .filter((signal) => oneOf(SIGNALS, signal))
                .map((signal) =>
                  adminT(`admin.referrals.list.signal.${signal}`),
                )
                .join(", ")}
            </AdminCell>
            <AdminCell top>{day(item.createdAt)}</AdminCell>
            <AdminCell top>{day(item.rewardedAt)}</AdminCell>
            <AdminCell top>
              <RowActions item={item} />
            </AdminCell>
          </AdminRow>
        ))}
      </AdminTable>
      {items.length === REFERRAL_LIST_LIMIT ? (
        <AdminNote>
          {adminT("admin.referrals.list.limit", {
            count: formatNumber(REFERRAL_LIST_LIMIT, "en"),
          })}
        </AdminNote>
      ) : null}
      <AdminNote>{adminT("admin.referrals.list.footnote")}</AdminNote>
    </AdminSection>
  );
}

function one(value: string | string[] | undefined): string | undefined {
  const text = typeof value === "string" ? value : value?.[0];
  return text === undefined || text === "" ? undefined : text;
}

function Range({
  from,
  to,
  currency,
  currencies,
  mode,
  error,
}: {
  readonly from: string;
  readonly to: string;
  readonly currency: string | undefined;
  /** The currencies that have amounts: the ones a referral can be in. */
  readonly currencies: readonly string[];
  readonly mode: string;
  readonly error: ReactNode;
}): ReactElement {
  return (
    <div className="grid gap-[8px]">
      <AdminFilterBar label={adminT("admin.referrals.range.label")}>
        <AdminFilterDateRange
          idPrefix="referrals-range"
          label={adminT("admin.referrals.range.label")}
          fromLabel={adminT("admin.referrals.range.from")}
          toLabel={adminT("admin.referrals.range.to")}
          from={from}
          to={to}
        />
        <AdminFilterSelect
          id="referrals-currency"
          name="currency"
          label={adminT("admin.referrals.range.currency")}
          anyLabel={adminT("admin.referrals.range.anyCurrency")}
          options={currencies.map((code) => ({
            value: code,
            label: code,
          }))}
          value={currency}
        />
        <AdminFilterSelect
          id="referrals-mode"
          name="mode"
          label={adminT("admin.referrals.range.mode")}
          anyLabel={adminT("admin.referrals.range.live")}
          options={[
            { value: "test", label: adminT("admin.referrals.range.test") },
          ]}
          value={mode === "test" ? "test" : undefined}
        />
        <AdminFilterSubmit>
          {adminT("admin.referrals.range.apply")}
        </AdminFilterSubmit>
      </AdminFilterBar>
      {error}
    </div>
  );
}

export default async function AdminReferralsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const session = await requireAdminPage("referrals.view");
  const query = SearchParamsSchema.parse(await searchParams);
  const now = new Date();
  const zone = session.timeZone;
  const parsedDays = parseFinanceRange(query, zone, now);
  const currencyParam = one(query["currency"])?.toUpperCase();
  const currency =
    currencyParam !== undefined && isCurrencyCode(currencyParam)
      ? currencyParam
      : undefined;
  const days = parsedDays.ok ? parsedDays.range : undefined;
  const range =
    days === undefined
      ? undefined
      : ReferralsRangeSchema.safeParse({
          from: wallClockToInstant(`${days.from}T00:00`, zone),
          to: wallClockToInstant(`${addDays(days.to, 1)}T00:00`, zone),
          mode: days.mode,
          ...(currency === undefined ? {} : { currency }),
        }).data;
  const requestId = await adminRequestId();
  const data = await financeRunner(
    { userId: session.userId, requestId, action: "referrals.view" },
    async (executor) => ({
      readiness: await referralSwitchReadiness(executor),
      settings: await referralSettingsView(executor),
      metrics:
        range === undefined ? [] : await referralMetrics(executor, range, now),
      list: range === undefined ? [] : await referralList(executor, range),
    }),
  );
  const flags = await listFlags({ userId: session.userId, requestId });
  const flagValue = flags.registered.find(
    (flag) => flag.key === "referrals.enabled",
  )?.values[0];
  const value: SwitchValue = {
    enabled: flagValue?.enabled ?? false,
    version: flagValue?.version ?? NO_SCOPE_ROW,
  };
  const entered = parsedDays.ok ? parsedDays.range : parsedDays.entered;
  const rangeError = parsedDays.ok ? null : (
    <AdminRefusal>
      {Object.values(parsedDays.errors)
        .map((error) => adminT(`admin.referrals.range.error.${error}`))
        .join(" ")}
    </AdminRefusal>
  );
  const fromText = day(entered.from, zone);
  const toText = day(entered.to, zone);

  return (
    <AdminFrame session={session} current="referrals">
      <div className="grid gap-[16px] md:gap-[20px]">
        <header className="grid gap-[6px]">
          <AdminPageTitle>{adminT("admin.referrals.title")}</AdminPageTitle>
          <p className="text-ink-2 m-0 text-[14px]">
            {adminT("admin.referrals.lead")}
          </p>
        </header>
        <Message query={ResultSchema.parse(query)} />
        <Switch readiness={data.readiness} value={value} />
        <Settings view={data.settings} />
        <Range
          from={entered.from}
          to={entered.to}
          currency={currency}
          currencies={data.settings.settings
            .filter((setting) => setting.rewardMinor !== null)
            .map((setting) => setting.currency)}
          mode={parsedDays.ok ? parsedDays.range.mode : "live"}
          error={rangeError}
        />
        {range !== undefined && data.metrics.length === 0 ? (
          <AdminEmpty
            title={adminT("admin.referrals.empty.title", {
              from: fromText,
              to: toText,
            })}
          >
            {adminT("admin.referrals.empty.body")}
          </AdminEmpty>
        ) : null}
        {data.metrics.map((metrics) => (
          <CurrencyFigures
            key={metrics.currency}
            metrics={metrics}
            heading={adminT("admin.referrals.metrics.heading", {
              from: fromText,
              to: toText,
              currency: metrics.currency,
            })}
          />
        ))}
        {data.list.length === 0 ? null : <List items={data.list} zone={zone} />}
      </div>
    </AdminFrame>
  );
}

/** A calendar day (`YYYY-MM-DD`) as "1 Jan 2027"; the text as typed where it is not one. */
function day(value: string, zone: string): string {
  const instant = wallClockToInstant(`${value}T12:00`, zone);
  return instant === null
    ? value
    : formatDate(instant, "en", "dayMonthYear", zone);
}
