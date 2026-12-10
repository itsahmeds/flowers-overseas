/**
 * `/{locale}/checkout`, drawn (spec 010 §2 "The checkout", §5.3, §7, §8; AC-7, AC-8 render half,
 * AC-10 render half, AC-12, AC-14 page half, AC-19 render half, AC-32, AC-33; §14
 * A-founder-2026-10-22 item 5, AC-58, AC-59 and AC-60 render halves, AC-73; §14
 * A-founder-2026-10-25a item 1, the four steps, AC-105; TASK-204, TASK-206, TASK-418; artboards
 * `docs/design/wireframes/checkout-{desktop,mobile}.dc.html`, the four-step pass at their foot).
 *
 * Server components only. The page hands in the screen `checkoutScreen()` decided and the page's
 * one server action; every form is a `StepForm` posting to it, so every step works with
 * JavaScript off. A refused post comes back as a 303 to the same screen with its echo (the
 * `fo_checkout_echo` cookie, `modules/checkout/echo.ts`), which the page hands in here: the same
 * body with the posted values kept and each field's message (AC-14), the sample details filled
 * ("Use sample details", AC-33), or the cap notice (AC-27).
 *
 * The primitives take strings and `Money`; this file resolves every key and formats every value:
 * amounts through `formatMoney`, dates with weekday and month name through `formatDate` (AC-32),
 * names, addresses and the card inside `<bdi>` (the primitives isolate what they render). Nothing
 * here computes money: every amount is a line's quote, read off the screen model.
 */
import { getTranslations } from "next-intl/server";
import type { ReactElement, ReactNode } from "react";

import {
  CHECKOUT_LIMITS,
  CHECKOUT_STEPS,
  PLACE_KIND_LABEL_KEYS,
  PLACE_KINDS,
} from "@/config/checkout";
import {
  CHECKOUT_SAMPLES,
  type CheckoutSample,
} from "@/config/checkout-samples";
import { localeConfig, type LocaleCode } from "@/config/locales";
import { COMPANY, controllerName } from "@/config/company";
import {
  type CalendarDay as CalendarDayEntry,
  type CheckoutScreen,
  type DateVariant,
  type DiscountEcho,
  type DraftLine,
  bouquetRows,
  type ReductionsChangedEcho,
  type DiscountRefusal,
  type PlanReview,
  type ScreenLine,
  type StepScreen,
  callingCodeOf,
  internationalPhone,
  residenceCountryCodes,
  stepOneDate,
} from "@/modules/checkout";
import { infoPageExists, infoPagePath } from "@/modules/content";
import {
  countGraphemes,
  formatDate,
  formatCurrencyName,
  formatDateParts,
  formatMoney,
  formatNumber,
  formatPercentFromBasisPoints,
  formatRegionName,
  type Money,
  MoneySchema,
  sortBy,
} from "@/modules/i18n";
import {
  altFor,
  assetsForProduct,
  isDisplayable,
  MediaAsset,
  PAGE_FRAME,
} from "@/modules/ui";
import {
  checkoutButtonClass,
  codeSlot,
  DateTotalsScope,
  DateTotalsText,
  DateTotalsView,
  DemoBanner,
  DiscountCodeField,
  type DiscountFieldState,
  NOTICE_BLOCKING,
  withCodes,
  ErrorSummary,
  type ErrorSummaryItem,
  InlinePrivacyNotice,
  PriceChangedNotice,
  OrderSummaryMini,
  OrderSummaryPanel,
  type SummaryLine,
  type VatLine,
  PlaceOrderButton,
  RadioChipGroup,
  SelectField,
  StepForm,
  StepProgress,
  StickyTotalBar,
  SampleDetailsButton,
  SubmitButton,
  TextAreaWithCounter,
  TextField,
  COUNT_SLOT,
  CHECKOUT_FORM_FIELDS,
  CHECKOUT_FORM_IDS,
  type CheckoutAction,
  type CheckoutFormIntent,
  ReminderConsentCheckbox,
} from "@/modules/ui/checkout";
import { discountRefusalMessage } from "./discount-messages";
import { ExpressArea, type ExpressSources, PayArea } from "./PayStep";
import {
  DetailsAccountRow,
  SavedRecipientList,
  SaveRecipientBox,
  type SignOutAction,
} from "./AccountTouchpoints";

/** What a refused post is drawn again with. */
export interface CheckoutEcho {
  readonly values: Readonly<Record<string, string | readonly string[]>>;
  readonly errors: Readonly<
    Record<
      string,
      readonly {
        readonly key: string;
        readonly params?: Readonly<Record<string, unknown>> | undefined;
      }[]
    >
  >;
  /** Counts refused submits, so the error summary takes focus again on each (AC-14). */
  readonly attempt: number;
  /** Step 3's refusal where the buyer stands. */
  readonly refused?: "cap" | "unable" | undefined;
  /** Spec 047 (TASK-447): step 4's discount control after an apply, a remove or a placement. */
  readonly discount?: DiscountEcho | undefined;
  /** Spec 050 (AC-20; TASK-486): both totals after the offer or the credit changed at Pay. */
  readonly reductionsChanged?: ReductionsChangedEcho | undefined;
}

type Translate = (key: string, values?: Record<string, unknown>) => string;

async function translators(locale: LocaleCode): Promise<{
  readonly t: Translate;
  readonly all: Translate;
  readonly rich: Awaited<
    ReturnType<typeof getTranslations<"checkout">>
  >["rich"];
}> {
  const checkout = await getTranslations({ locale, namespace: "checkout" });
  const root = await getTranslations({ locale });
  const call = (fn: unknown) => fn as Translate;
  return {
    t: call(checkout),
    all: call(root),
    rich: checkout.rich,
  };
}

const ZONE = "UTC";

/** Spec 024 §5.3: a fully booked chip says so in words, in place of its price. */
const FULLY_BOOKED = "delivery.reason.fullyBooked";

/** An ISO date at noon UTC, so no zone moves it to another day. */
/** The calendar day seven days after `date` (spec 024 §5.3: the next-date scan's reach). */
function weekAfter(date: string): string {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 7);
  return next.toISOString().slice(0, 10);
}

function day(date: string): Date {
  return new Date(`${date}T12:00:00Z`);
}

const STEP_INDEX = { recipient: 0, card: 1, details: 2, review: 3 } as const;
const STEP_NAMES = {
  recipient: "progress.recipient",
  card: "progress.card",
  details: "progress.details",
  review: "progress.review",
} as const;
const STEP_TITLES = {
  recipient: "step.recipient",
  card: "step.card",
  details: "step.details",
  review: "step.review",
} as const;
/** Each step's continue label: step 1 to "Your card", step 2 to "Your details", step 3 to check. */
const CONTINUE_LABELS = {
  recipient: "action.toYourCard",
  card: "action.toCard",
  details: "action.toReview",
} as const;

/** The form card's heading: Fraunces with its one italic phrase (`.form-letter h1`). */
const TITLE =
  "display text-ink m-0 text-(length:--text-2xl-fluid) leading-[1.08]";

/** The `<em>` of a rich title. */
function emphasis(chunks: ReactNode): ReactElement {
  return <em>{chunks}</em>;
}

/**
 * The line's photograph for the summary (the listing card's rule, spec 006 AC-18): the first
 * displayable asset with alt text in this locale, or nothing (the panel draws its placeholder).
 */
function linePhoto(line: ScreenLine, locale: LocaleCode): ReactElement | null {
  for (const asset of assetsForProduct(line.sku)) {
    if (
      altFor(asset.id, locale) !== undefined &&
      isDisplayable(asset.id, locale)
    ) {
      return (
        <MediaAsset
          assetId={asset.id}
          locale={locale}
          productName={line.productName}
          ratio="card"
          slot="thumb"
        />
      );
    }
  }
  return null;
}

function fieldId(name: string): string {
  return `co-${name}`;
}

function hidden(name: string, value: string): ReactElement {
  return <input name={name} type="hidden" value={value} />;
}

/** The routing fields of a form (`form-fields.ts`). */
function routing(
  intent: CheckoutFormIntent,
  screen: Pick<StepScreen, "locale" | "step" | "line">,
): ReactElement {
  return (
    <>
      {hidden(CHECKOUT_FORM_FIELDS.intent, intent)}
      {hidden(CHECKOUT_FORM_FIELDS.locale, screen.locale)}
      {hidden(CHECKOUT_FORM_FIELDS.step, screen.step)}
      {hidden(CHECKOUT_FORM_FIELDS.line, String(screen.line))}
    </>
  );
}

function valueOf(
  echo: CheckoutEcho | undefined,
  name: string,
  saved: string | undefined,
): string {
  const posted = echo?.values[name];
  if (typeof posted === "string") return posted;
  return saved ?? "";
}

/**
 * The date step 1 shows checked: a refused post's, else the line's own while it is selectable,
 * else, with no date from the product page, the earliest deliverable one (TASK-552).
 */
function checkedDate(
  screen: StepScreen,
  line: ScreenLine,
  echo: CheckoutEcho | undefined,
): string {
  return valueOf(
    echo,
    "deliveryDate",
    stepOneDate(screen.calendar, line.deliveryDate) ?? undefined,
  );
}

function errorOf(
  echo: CheckoutEcho | undefined,
  all: Translate,
  name: string,
): string | undefined {
  const issue = echo?.errors[name]?.[0];
  if (issue === undefined) return undefined;
  return all(issue.key, { ...issue.params });
}

function tierText(all: Translate, line: ScreenLine): string {
  if (line.tier === null) return "";
  return line.tier.stems === null
    ? all(line.tier.labelKey)
    : all(line.tier.labelKey, { count: line.tier.stems });
}

function countryName(all: Translate, iso: string): string {
  return all(`destinations.${iso.toLowerCase()}.name`);
}

/** The country inside its preposition ("w Polsce"), the calendar reasons' `{inCountry}` (AC-56). */
function countryIn(all: Translate, iso: string): string {
  return all(`destinations.${iso.toLowerCase()}.in`);
}

/** The buyer's country of residence the locale suggests (§2 step 3): its region, if it has one. */
function residenceDefault(locale: LocaleCode): string {
  const region = /-([A-Z]{2})$/u.exec(localeConfig(locale).bcp47)?.[1];
  return region ?? "";
}

/* -------------------------------------------------------------------------- */
/* Step 1                                                                       */
/* -------------------------------------------------------------------------- */

/** Reasons a day tile's note can state without a time or a city (the rest stay unstated). */
const NOTED_REASONS = new Set([
  "delivery.reason.publicHoliday",
  "delivery.reason.sundayClosed",
  "delivery.reason.notDeliveryDay",
]);

/** The legend and day tiles of step 1 (`.s10-cal`, `.s10-day`; AC-19 render half, AC-32). */
function CalendarTiles({
  screen,
  line,
  selected,
  error,
  t,
  all,
}: {
  readonly screen: StepScreen;
  readonly line: ScreenLine;
  readonly selected: string;
  readonly error: string | undefined;
  readonly t: Translate;
  readonly all: Translate;
}): ReactElement {
  const locale = screen.locale;
  const inCountry = countryIn(all, line.countryIso);
  const errorId = `${fieldId("deliveryDate")}-error`;
  const notes = screen.calendar.filter(
    (entry) =>
      !entry.selectable &&
      entry.reasonKey !== null &&
      NOTED_REASONS.has(entry.reasonKey),
  );
  // Spec 024 §5.3: an open peak date's earlier order-by, a fixed local time, never a countdown.
  const orderByOf = (orderBy: NonNullable<CalendarDayEntry["orderBy"]>) =>
    all("delivery.peak.orderBy", {
      date: formatDate(day(orderBy.date), locale, "deliveryDate", ZONE),
      time: orderBy.localTime,
      city: orderBy.city,
    });
  const peaks = screen.calendar.filter(
    (entry) => entry.selectable && entry.orderBy !== undefined,
  );
  return (
    <fieldset
      className="m-0 grid min-w-0 border-0 p-0"
      id={fieldId("deliveryDate")}
      {...(error === undefined
        ? {}
        : { "aria-describedby": errorId, "aria-invalid": true })}
    >
      <legend className="text-ink mb-[10px] p-0 text-sm font-bold">
        {screen.mode === "live" ? t("date.legend") : t("demo.dateHeading")}
      </legend>
      {error === undefined ? null : (
        <p className="text-danger m-0 mb-[8px] text-sm font-bold" id={errorId}>
          {error}
        </p>
      )}
      <div
        className="grid grid-cols-7 gap-[8px] max-md:-mx-[18px] max-md:auto-cols-[74px] max-md:grid-flow-col max-md:grid-cols-none max-md:overflow-x-auto max-md:px-[18px] max-md:pb-[4px]"
        data-fo-calendar=""
      >
        {screen.calendar.map((entry) => {
          const parts = formatDateParts(
            day(entry.date),
            locale,
            ZONE,
            "deliveryDate",
          );
          const price =
            entry.surcharge === null
              ? t("summary.included")
              : formatMoney(entry.surcharge, locale, { signDisplay: "always" });
          const full = entry.reasonKey === FULLY_BOOKED;
          return (
            <label
              className={`group rounded-field text-ink-2 relative grid min-h-[76px] justify-items-center gap-[2px] px-[4px] pt-[8px] pb-[9px] text-center text-xs ${
                entry.selectable
                  ? "bg-card has-checked:bg-selected has-checked:text-on-selected cursor-pointer shadow-[inset_0_0_0_1.5px_var(--color-rule)] has-checked:shadow-none has-focus-visible:outline-[2.5px] has-focus-visible:outline-offset-[3px] has-focus-visible:outline-solid"
                  : "bg-paper-2 text-ink-3 shadow-[inset_0_0_0_1px_var(--color-rule)]"
              }`}
              data-fo-day={entry.date}
              key={entry.date}
            >
              <input
                className="absolute size-px opacity-0"
                defaultChecked={entry.date === selected}
                disabled={!entry.selectable}
                name="deliveryDate"
                required
                type="radio"
                value={entry.date}
              />
              <span className="sr-only">
                {formatDate(day(entry.date), locale, "calendarDate", ZONE)}
                {entry.selectable ? `, ${price}` : ""}
                {full ? `, ${all(FULLY_BOOKED)}` : ""}
                {entry.selectable && entry.orderBy !== undefined
                  ? `, ${orderByOf(entry.orderBy)}`
                  : ""}
              </span>
              <span aria-hidden="true">{parts.weekday}</span>
              <b
                aria-hidden="true"
                className={`font-display text-[20px] leading-[1.15] font-(--font-weight-display) ${
                  entry.selectable
                    ? "text-ink group-has-checked:text-on-selected"
                    : full
                      ? "text-ink-3"
                      : "text-ink-3 line-through"
                }`}
              >
                {parts.day}
              </b>
              <i
                aria-hidden="true"
                data-fo-day-state={full ? "full" : undefined}
                className={`text-[12px] not-italic ${
                  full
                    ? "text-ink-2 font-bold"
                    : !entry.selectable
                      ? "invisible"
                      : entry.surcharge === null
                        ? "text-included group-has-checked:text-on-selected font-bold"
                        : "text-ink-2 group-has-checked:text-on-selected font-bold"
                }`}
              >
                {full ? (
                  all(FULLY_BOOKED)
                ) : entry.selectable ? (
                  <bdi>{price}</bdi>
                ) : (
                  t("summary.included")
                )}
              </i>
            </label>
          );
        })}
      </div>
      {peaks.map((entry) =>
        entry.orderBy === undefined ? null : (
          <p
            className="text-ink-2 m-0 mt-[8px] text-sm leading-(--line-height-tight)"
            data-fo-order-by=""
            key={`peak-${entry.date}`}
          >
            {formatDate(day(entry.date), locale, "deliveryDate", ZONE)}
            {": "}
            <bdi>{orderByOf(entry.orderBy)}</bdi>
          </p>
        ),
      )}
      {notes.map((entry) => (
        <p
          className="text-ink-2 m-0 mt-[8px] text-sm leading-(--line-height-tight)"
          key={entry.date}
        >
          {t("date.offNote", {
            date: formatDate(day(entry.date), locale, "deliveryDate", ZONE),
            reason: all(entry.reasonKey ?? "", { inCountry }),
          })}
        </p>
      ))}
    </fieldset>
  );
}

/** Address fields, with postcode and town side by side from `md` (`.f2`). */
function pairedFields<T extends { readonly field: string }>(
  fields: readonly T[],
): (T | readonly [T, T])[] {
  const out: (T | readonly [T, T])[] = [];
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    const next = fields[index + 1];
    if (field === undefined) continue;
    if (field.field === "postcode" && next?.field === "city") {
      out.push([field, next] as const);
      index += 1;
    } else out.push(field);
  }
  return out;
}

async function RecipientFields({
  screen,
  line,
  echo,
}: {
  readonly screen: StepScreen;
  readonly line: ScreenLine;
  readonly echo: CheckoutEcho | undefined;
}): Promise<ReactElement> {
  const { t, all } = await translators(screen.locale);
  const locale = screen.locale;
  const saved = line.recipient;
  const optional = t("field.optional");
  const country = countryName(all, line.countryIso);
  const date = checkedDate(screen, line, echo);
  // "A home" is preselected (the artboard's state): most flowers go to a home, and the choice
  // stays one tap away.
  const placeKind = valueOf(echo, "placeKind", saved?.placeKind ?? "home");
  const fields = screen.address?.fields ?? [];
  const example = screen.address?.example;
  const callingCode = callingCodeOf(line.countryIso);
  const placeholderOf = (name: string): string | undefined =>
    name === "fullName"
      ? t("field.namePlaceholder")
      : name === "street"
        ? example?.street
        : name === "postcode"
          ? example?.postcode
          : name === "phone" && callingCode !== null
            ? `+${callingCode}`
            : undefined;
  const fieldOf = (field: (typeof fields)[number]): ReactElement => {
    const name = field.field;
    const savedValue =
      name === "fullName"
        ? saved?.fullName
        : name === "phone"
          ? saved?.phone.national
          : saved?.address[name];
    const error = errorOf(echo, all, name);
    const warning =
      name === "phone" &&
      error === undefined &&
      echo === undefined &&
      saved?.phone.nonLocal === true
        ? t("recipient.phoneNonLocal", { country })
        : undefined;
    const placeholder = placeholderOf(name);
    return (
      <TextField
        autoComplete={field.autocomplete ?? "off"}
        bidiIsolate={name !== "phone" && name !== "postcode"}
        clientMessages={{ required: t("error.required") }}
        defaultValue={valueOf(echo, name, savedValue)}
        id={fieldId(name)}
        inputMode={field.inputMode}
        key={name}
        label={all(field.labelKey)}
        name={name}
        required={field.required}
        type={name === "phone" ? "tel" : "text"}
        {...(placeholder === undefined ? {} : { placeholder })}
        {...(field.required ? {} : { optionalLabel: optional })}
        {...(name === "phone" ? { hint: t("recipient.phoneReason") } : {})}
        {...(error === undefined ? {} : { error })}
        {...(warning === undefined ? {} : { warning })}
      />
    );
  };
  return (
    <>
      <div className="grid gap-[14px]">
        {pairedFields(fields).map((entry) =>
          "field" in entry ? (
            fieldOf(entry)
          ) : (
            <div
              className="grid items-start gap-[12px] md:grid-cols-2 md:gap-x-[16px] md:gap-y-[14px]"
              key={`${entry[0].field}-${entry[1].field}`}
            >
              {fieldOf(entry[0])}
              {fieldOf(entry[1])}
            </div>
          ),
        )}
        <RadioChipGroup
          id={fieldId("placeKind")}
          legend={t("placeKind.legend")}
          name="placeKind"
          options={PLACE_KINDS.map((kind) => ({
            value: kind,
            label: all(PLACE_KIND_LABEL_KEYS[kind]),
          }))}
          required
          {...(placeKind === "" ? {} : { defaultValue: placeKind })}
          {...(errorOf(echo, all, "placeKind") === undefined
            ? {}
            : { error: errorOf(echo, all, "placeKind") })}
        />
        <TextField
          defaultValue={valueOf(echo, "deliveryNote", saved?.deliveryNote)}
          hint={t("recipient.deliveryNoteHint", {
            max: formatNumber(CHECKOUT_LIMITS.deliveryNote, locale),
          })}
          id={fieldId("deliveryNote")}
          label={t("recipient.deliveryNote")}
          name="deliveryNote"
          optionalLabel={optional}
          {...(errorOf(echo, all, "deliveryNote") === undefined
            ? {}
            : { error: errorOf(echo, all, "deliveryNote") })}
        />
      </div>
      <CalendarTiles
        all={all}
        error={errorOf(echo, all, "deliveryDate")}
        line={line}
        screen={screen}
        selected={date}
        t={t}
      />
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Step 2                                                                       */
/* -------------------------------------------------------------------------- */

/** Step 2, "Your card", for one line: the card, the sign-off and the add-ons; no buyer field. */
async function CardFields({
  screen,
  line,
  echo,
}: {
  readonly screen: StepScreen;
  readonly line: ScreenLine;
  readonly echo: CheckoutEcho | undefined;
}): Promise<ReactElement> {
  const { t, all } = await translators(screen.locale);
  const locale = screen.locale;
  const optional = t("field.optional");
  const card = valueOf(echo, "cardMessage", line.card?.cardMessage);
  const signAs = valueOf(echo, "signAs", line.card?.signAs);
  const count = countGraphemes(card, locale);
  const error = (name: string): { error?: string } => {
    const message = errorOf(echo, all, name);
    return message === undefined ? {} : { error: message };
  };
  return (
    <>
      <TextAreaWithCounter
        count={count}
        counterTemplate={t("card.counter", {
          count: COUNT_SLOT,
          max: formatNumber(CHECKOUT_LIMITS.cardMessage, locale),
        })}
        defaultValue={card}
        formattedCount={formatNumber(count, locale)}
        hint={t("card.blank")}
        id={fieldId("cardMessage")}
        label={t("card.label")}
        max={CHECKOUT_LIMITS.cardMessage}
        name="cardMessage"
        optionalLabel={optional}
        preview={{
          label: t("card.previewLabel"),
          printed: t("card.preview"),
          signatureFieldId: fieldId("signAs"),
          ...(signAs === "" ? {} : { signature: signAs }),
        }}
        {...error("cardMessage")}
      />
      <TextField
        defaultValue={signAs}
        hint={t("card.signAsHint", {
          max: formatNumber(CHECKOUT_LIMITS.signAs, locale),
        })}
        id={fieldId("signAs")}
        label={t("card.signAs")}
        maxLength={CHECKOUT_LIMITS.signAs}
        name="signAs"
        bidiIsolate
        {...error("signAs")}
      />
      {/* The add-ons the line keeps go with the save; "Add" and "Remove" are the side form's. */}
      {line.addonKeys.map((key) => (
        <input key={key} name="addonKeys" type="hidden" value={key} />
      ))}
      {screen.addons.length === 0 ? null : (
        <fieldset
          className="m-0 grid gap-[10px] border-0 p-0"
          data-fo-checkout-addons=""
        >
          <legend className="text-ink mb-[8px] p-0 text-sm font-bold">
            {t("addons.legend")}
          </legend>
          <ul className="border-rule m-0 grid list-none border-t p-0">
            {screen.addons.map((addon) => {
              const name = all(addon.nameKey);
              const price = formatMoney(addon.price, locale);
              const chosen = line.addonKeys.includes(addon.key);
              return (
                <li
                  className="border-rule text-ui flex min-h-[60px] flex-wrap items-center gap-x-[16px] gap-y-[8px] border-b py-[8px]"
                  data-fo-addon={addon.key}
                  key={addon.key}
                >
                  {/* AC-37: one row while the name keeps 8 rem; at a 195 px viewport the price and
                      the button wrap under it instead of widening the page. */}
                  <span className="min-w-[min(8rem,100%)] flex-1">
                    {name}
                    <small className="text-ink-3 block text-xs">
                      {addon.allergenNoteRequired
                        ? all("catalog.addon.allergen")
                        : all(addon.descriptionKey)}
                    </small>
                  </span>
                  <bdi className="num">{price}</bdi>
                  <button
                    aria-label={
                      chosen
                        ? t("addons.removeLabel", { name })
                        : t("addons.addLabel", { name, price })
                    }
                    aria-pressed={chosen}
                    className={`inline-grid min-h-[var(--target-min)] min-w-[76px] cursor-pointer place-items-center rounded-full border-0 px-[14px] text-sm font-bold ${
                      chosen
                        ? "bg-selected text-on-selected"
                        : "text-ink bg-transparent shadow-[inset_0_0_0_1.5px_var(--color-ink)]"
                    }`}
                    // The step's own form (TASK-504): the press carries what the buyer has typed on
                    // this step, which the action draws again after the add-on is saved.
                    form={CHECKOUT_FORM_IDS.step}
                    name={chosen ? "removeAddon" : "addAddon"}
                    type="submit"
                    value={addon.key}
                  >
                    {chosen ? t("addons.remove") : t("addons.add")}
                  </button>
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Step 3                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Step 3, "Your details", once per order: email, name and phone, country of residence (AC-12,
 * AC-105). The board's `.co-you.co-flat`: the legend is for assistive technology only, since the
 * step's heading already says it; email full width, name and phone side by side from `md`.
 */
async function BuyerFields({
  screen,
  echo,
}: {
  readonly screen: StepScreen;
  readonly echo: CheckoutEcho | undefined;
}): Promise<ReactElement> {
  const { t, all } = await translators(screen.locale);
  const locale = screen.locale;
  const optional = t("field.optional");
  const buyer = screen.buyer;
  // Spec 010 §14 A-founder-2026-10-22b item 4 (AC-81): a signed-in buyer's email is the account's,
  // drawn as text above this form; name, phone and country are prefilled from the profile until
  // step 3 is saved, and stay editable.
  const signedIn = screen.account?.details?.kind === "signedIn";
  const prefill = screen.account?.prefill ?? null;
  const residence = valueOf(
    echo,
    "residenceCountry",
    buyer?.residenceCountry ??
      (prefill === null || prefill.residenceCountry === ""
        ? residenceDefault(locale)
        : prefill.residenceCountry),
  );
  const countries = residenceCountryCodes().map((code) => ({
    value: code,
    label: formatRegionName(code, locale),
  }));
  const sorted = sortBy(countries, locale, (entry) => entry.label);
  const error = (name: string): { error?: string } => {
    const message = errorOf(echo, all, name);
    return message === undefined ? {} : { error: message };
  };
  return (
    <fieldset
      className="m-0 grid min-w-0 gap-[14px] border-0 p-0"
      data-fo-checkout-buyer=""
    >
      <legend className="sr-only">{t("buyer.legend")}</legend>
      {signedIn ? null : (
        <TextField
          autoComplete="email"
          clientMessages={{
            required: t("error.required"),
            format: t("error.emailInvalid"),
          }}
          defaultValue={valueOf(echo, "email", buyer?.email)}
          id={fieldId("email")}
          inputMode="email"
          label={t("buyer.email")}
          name="email"
          required
          type="email"
          {...error("email")}
        />
      )}
      {screen.basketReminder === undefined ||
      screen.basketReminder === null ? null : (
        <ReminderConsentCheckbox
          checked={
            echo === undefined
              ? screen.basketReminder.checked
              : echo.values["basketReminder"] === "on"
          }
          hint={t("basketReminder.hint")}
          id={fieldId("basketReminder")}
          label={t("basketReminder.label")}
        />
      )}
      <div className="grid items-start gap-[12px] md:grid-cols-2 md:gap-x-[16px] md:gap-y-[14px]">
        <TextField
          autoComplete="name"
          bidiIsolate
          clientMessages={{ required: t("error.required") }}
          defaultValue={valueOf(
            echo,
            "buyerName",
            buyer?.buyerName ?? prefill?.buyerName,
          )}
          id={fieldId("buyerName")}
          label={t("buyer.fullName")}
          name="buyerName"
          required
          {...error("buyerName")}
        />
        <TextField
          autoComplete="tel"
          defaultValue={valueOf(
            echo,
            "buyerPhone",
            buyer?.buyerPhone ?? prefill?.buyerPhone ?? "",
          )}
          id={fieldId("buyerPhone")}
          inputMode="tel"
          label={t("buyer.phone")}
          name="buyerPhone"
          optionalLabel={optional}
          type="tel"
          {...error("buyerPhone")}
        />
      </div>
      <SelectField
        autoComplete="country"
        id={fieldId("residenceCountry")}
        label={t("buyer.country")}
        name="residenceCountry"
        options={
          residence === ""
            ? [{ value: "", label: t("buyer.country") }, ...sorted]
            : sorted
        }
        required
        defaultValue={residence}
        {...error("residenceCountry")}
      />
    </fieldset>
  );
}

/* -------------------------------------------------------------------------- */
/* Step 4                                                                       */
/* -------------------------------------------------------------------------- */

async function ReviewList({
  screen,
}: {
  readonly screen: StepScreen;
}): Promise<ReactElement> {
  const { t, all } = await translators(screen.locale);
  const locale = screen.locale;
  const many = screen.lines.length > 1;
  const change = (step: "recipient" | "card", line: number): string =>
    line === 1 ? `?step=${step}` : `?step=${step}&line=${String(line)}`;
  // The board's `.s10-sum`: caps term, value, a quiet "Change"; on a phone the term sits above.
  const row =
    "text-ui grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-[12px] gap-y-[2px] border-rule border-b border-solid py-[11px] md:grid-cols-[150px_minmax(0,1fr)_auto] md:gap-x-[16px]";
  const term =
    "text-ink-3 col-span-full text-xs font-bold tracking-[0.1em] uppercase md:col-span-1";
  const link =
    "text-link hover:text-link-strong inline-flex min-h-(--target-min) items-center text-sm underline underline-offset-4 -my-[12px]";
  return (
    <div className="grid gap-[24px]" data-fo-review="">
      {screen.lines.map((line) => {
        const recipient = line.recipient;
        const address = recipient
          ? [
              ...Object.entries(recipient.address)
                .filter(([key]) => key !== "postcode" && key !== "city")
                .map(([, value]) => value),
              [recipient.address["postcode"], recipient.address["city"]]
                .filter(Boolean)
                .join(" "),
            ]
              .filter((part) => part !== "")
              .join(", ")
          : "";
        const addons =
          line.totals?.lines.flatMap((entry) =>
            entry.kind === "addon" ? [entry] : [],
          ) ?? [];
        return (
          <section
            aria-labelledby={`co-review-${String(line.position)}`}
            data-fo-review-line={line.position}
            key={line.position}
          >
            <h2
              className={many ? "text-ui m-0 mb-[4px] font-bold" : "sr-only"}
              id={`co-review-${String(line.position)}`}
            >
              {t("step.deliveryOf", {
                n: formatNumber(line.position, locale),
                total: formatNumber(screen.lines.length, locale),
              })}
            </h2>
            <dl className="border-rule m-0 border-t border-solid">
              <div className={row}>
                <dt className={term}>{t("review.bouquet")}</dt>
                <dd className="m-0">
                  <bdi>{line.productName}</bdi> · {tierText(all, line)}
                </dd>
                <dd className="m-0" />
              </div>
              <div className={row}>
                <dt className={term}>{t("review.date")}</dt>
                <dd className="m-0">
                  {line.deliveryDate === null
                    ? ""
                    : formatDate(
                        day(line.deliveryDate),
                        locale,
                        "calendarDate",
                        ZONE,
                      )}
                </dd>
                <dd className="m-0">
                  <a className={link} href={change("recipient", line.position)}>
                    {t("review.change")}
                  </a>
                </dd>
              </div>
              <div className={row}>
                <dt className={term}>{t("review.recipient")}</dt>
                <dd className="m-0 grid [overflow-wrap:anywhere]">
                  <bdi>{recipient?.fullName ?? ""}</bdi>
                  <bdi>{address}</bdi>
                  <span>
                    <bdi>
                      {recipient === null
                        ? ""
                        : internationalPhone(recipient.phone.e164)}
                    </bdi>
                    {recipient === null
                      ? ""
                      : ` · ${all(PLACE_KIND_LABEL_KEYS[recipient.placeKind])}`}
                  </span>
                </dd>
                <dd className="m-0">
                  <a className={link} href={change("recipient", line.position)}>
                    {t("review.change")}
                  </a>
                </dd>
              </div>
              <div className={row}>
                <dt className={term}>{t("review.card")}</dt>
                <dd className="m-0">
                  {line.card === null || line.card.cardMessage === "" ? (
                    t("review.noCard")
                  ) : (
                    <>
                      <bdi
                        className="[overflow-wrap:anywhere] whitespace-pre-line"
                        dir="auto"
                      >
                        {line.card.cardMessage}
                      </bdi>
                      {line.card.signAs === "" ? null : (
                        <>
                          {" "}
                          <bdi>{line.card.signAs}</bdi>
                        </>
                      )}
                    </>
                  )}
                </dd>
                <dd className="m-0">
                  <a className={link} href={change("card", line.position)}>
                    {t("review.change")}
                  </a>
                </dd>
              </div>
              <div className={row}>
                <dt className={term}>{t("review.addons")}</dt>
                <dd className="m-0">
                  {addons.length === 0
                    ? t("review.none")
                    : addons
                        .map(
                          (entry) =>
                            `${all(`catalog.addon.${entry.addonKey}.name`)} ${formatMoney(entry.amount, locale)}`,
                        )
                        .join(" · ")}
                </dd>
                <dd className="m-0">
                  <a className={link} href={change("card", line.position)}>
                    {t("review.change")}
                  </a>
                </dd>
              </div>
              {many && line.amount !== null ? (
                <div className={row}>
                  <dt className={term}>{t("review.amount")}</dt>
                  <dd className="num m-0 font-bold">
                    {formatMoney(line.amount, locale)}
                  </dd>
                  <dd className="m-0" />
                </div>
              ) : null}
            </dl>
          </section>
        );
      })}
    </div>
  );
}

/**
 * Step 4 for a monthly-flowers draft (spec 049 AC-7; artboard `checkout-plan-*`): the plan row,
 * the first date, the recipient and the card (printed on every delivery), then every delivery
 * date with its price, the one total, VAT by rate and "Paid once. No automatic renewal.". No
 * add-on row: a plan has none.
 */
async function PlanReviewList({
  screen,
  plan,
}: {
  readonly screen: StepScreen;
  readonly plan: PlanReview;
}): Promise<ReactElement> {
  const { t, all } = await translators(screen.locale);
  const locale = screen.locale;
  const line = screen.lines[0];
  const money = (amountMinor: number): string =>
    formatMoney(
      MoneySchema.parse({ amountMinor, currency: plan.price.currency }),
      locale,
    );
  const row =
    "text-ui grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-[12px] gap-y-[2px] border-rule border-b border-solid py-[11px] md:grid-cols-[150px_minmax(0,1fr)_auto] md:gap-x-[16px]";
  const term =
    "text-ink-3 col-span-full text-xs font-bold tracking-[0.1em] uppercase md:col-span-1";
  const link =
    "text-link hover:text-link-strong inline-flex min-h-(--target-min) items-center text-sm underline underline-offset-4 -my-[12px]";
  const recipient = line?.recipient ?? null;
  const first = plan.dates[0];
  return (
    <div className="grid gap-[24px]" data-fo-review="" data-fo-plan-review="">
      <dl className="border-rule m-0 border-t border-solid">
        <div className={row}>
          <dt className={term}>{t("plan.label")}</dt>
          <dd className="m-0">
            {t("plan.row", {
              size: line === undefined ? "" : tierText(all, line),
              n: plan.deliveries,
            })}
          </dd>
          <dd className="m-0" />
        </div>
        <div className={row}>
          <dt className={term}>{t("review.date")}</dt>
          <dd className="m-0">
            {first === undefined
              ? ""
              : t("plan.firstDate", {
                  date: formatDate(day(first), locale, "calendarDate", ZONE),
                })}
          </dd>
          <dd className="m-0">
            <a className={link} href="?step=recipient">
              {t("review.change")}
            </a>
          </dd>
        </div>
        <div className={row}>
          <dt className={term}>{t("review.recipient")}</dt>
          <dd className="m-0 grid [overflow-wrap:anywhere]">
            <bdi>{recipient?.fullName ?? ""}</bdi>
            <bdi>
              {recipient === null
                ? ""
                : [
                    ...Object.entries(recipient.address)
                      .filter(([key]) => key !== "postcode" && key !== "city")
                      .map(([, value]) => value),
                    [recipient.address["postcode"], recipient.address["city"]]
                      .filter(Boolean)
                      .join(" "),
                  ]
                    .filter((part) => part !== "")
                    .join(", ")}
            </bdi>
            <span>
              <bdi>
                {recipient === null
                  ? ""
                  : internationalPhone(recipient.phone.e164)}
              </bdi>
              {recipient === null
                ? ""
                : ` · ${all(PLACE_KIND_LABEL_KEYS[recipient.placeKind])}`}
            </span>
          </dd>
          <dd className="m-0">
            <a className={link} href="?step=recipient">
              {t("review.change")}
            </a>
          </dd>
        </div>
        <div className={row}>
          <dt className={term}>{t("review.card")}</dt>
          <dd className="m-0">
            {line?.card == null || line.card.cardMessage === "" ? (
              t("review.noCard")
            ) : (
              <>
                <bdi
                  className="[overflow-wrap:anywhere] whitespace-pre-line"
                  dir="auto"
                >
                  {line.card.cardMessage}
                </bdi>
                {line.card.signAs === "" ? null : (
                  <>
                    {" "}
                    <bdi>{line.card.signAs}</bdi>
                  </>
                )}
              </>
            )}
          </dd>
          <dd className="m-0">
            <a className={link} href="?step=card">
              {t("review.change")}
            </a>
          </dd>
        </div>
      </dl>
      <section aria-labelledby="co-plan-dates" data-fo-plan-schedule="">
        <h2 className="text-ui m-0 mb-[8px] font-bold" id="co-plan-dates">
          {all("plan.schedule.heading", { n: plan.deliveries })}
        </h2>
        <ol className="border-rule m-0 list-none border-t border-solid p-0">
          {plan.dates.map((date) => (
            <li
              className="text-ui border-rule flex justify-between gap-[12px] border-b border-solid py-[9px]"
              key={date}
            >
              <span>{formatDate(day(date), locale, "calendarDate", ZONE)}</span>
              <span className="num">{money(plan.price.perDeliveryMinor)}</span>
            </li>
          ))}
        </ol>
        <dl className="m-0 grid gap-[4px] pt-[12px]">
          <div className="text-ui flex justify-between gap-[12px] font-bold">
            <dt>
              {t("plan.perDelivery", {
                n: plan.deliveries,
                amount: money(plan.price.perDeliveryMinor),
              })}
            </dt>
            <dd className="num m-0" data-fo-plan-total="">
              {money(plan.price.totalMinor)}
            </dd>
          </div>
          {plan.price.vatPerDelivery.map((split) => (
            <div
              className="text-ink-2 flex justify-between gap-[12px] text-sm"
              key={split.rateBp}
            >
              <dt>
                {t("summary.vatOf", {
                  rate: formatPercentFromBasisPoints(split.rateBp, locale),
                })}
              </dt>
              <dd className="num m-0">
                {money(split.vatMinor * plan.deliveries)}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-ink-2 m-0 pt-[8px] text-sm">
          {all("plan.price.included")}
        </p>
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* The step form's body                                                         */
/* -------------------------------------------------------------------------- */

/** The step form's content, with a refused post's echo when there is one. */
export async function CheckoutStepBody({
  screen,
  echo,
  titled = true,
}: {
  readonly screen: StepScreen;
  readonly echo?: CheckoutEcho;
  /** `false` when the letter around the form carries the title (step 3 with express). */
  readonly titled?: boolean;
}): Promise<ReactElement> {
  const { t, all, rich } = await translators(screen.locale);
  const locale = screen.locale;
  const line =
    screen.lines.find((candidate) => candidate.position === screen.line) ??
    screen.lines[0];
  if (line === undefined) return <></>;
  const many = screen.lines.length > 1;
  const errorItems: ErrorSummaryItem[] = Object.entries(echo?.errors ?? {})
    .filter(([, issues]) => issues.length > 0)
    .map(([name, issues]) => {
      const issue = issues[0];
      const label =
        name === "deliveryDate"
          ? t("date.legend")
          : name === "placeKind"
            ? t("placeKind.legend")
            : name === "deliveryNote"
              ? t("recipient.deliveryNote")
              : name === "cardMessage"
                ? t("card.label")
                : name === "signAs"
                  ? t("card.signAs")
                  : name === "email"
                    ? t("buyer.email")
                    : name === "buyerName"
                      ? t("buyer.fullName")
                      : name === "buyerPhone"
                        ? t("buyer.phone")
                        : name === "residenceCountry"
                          ? t("buyer.country")
                          : (() => {
                              const field = screen.address?.fields.find(
                                (candidate) => candidate.field === name,
                              );
                              return field === undefined
                                ? ""
                                : all(field.labelKey);
                            })();
      return {
        fieldId: fieldId(name),
        text: t("error.summaryItem", {
          field: label,
          message:
            issue === undefined ? "" : all(issue.key, { ...issue.params }),
        }),
      };
    });
  if (screen.step === "review") return <></>;
  const intent: CheckoutFormIntent = screen.step;
  // Item 6: a form filled by "Use" says so, so its save box stays absent (AC-84).
  const fromSaved =
    echo === undefined
      ? line.recipient?.fromSaved === true
      : echo.values["fromSaved"] === "on";
  const continueLabel = t(CONTINUE_LABELS[screen.step]);
  const perLine = screen.step !== "details";
  const privacy = rich("privacy.demoNotice", {
    period: process.env["APP_ENV"] === "production" ? "hours24" : "days7",
    controllerLine: all("company.controller", {
      name: controllerName(COMPANY),
      phone: COMPANY.contact.phoneDisplay,
    }),
    b: (chunks: ReactNode) => <b>{chunks}</b>,
  });

  return (
    <div
      className={`grid gap-[18px] ${screen.step === "recipient" ? "group/co-recipient" : ""}`}
    >
      {titled ? (
        <h1 className={TITLE}>
          {rich(STEP_TITLES[screen.step], { em: emphasis })}
        </h1>
      ) : null}
      {routing(intent, screen)}
      {perLine ? hidden("line", String(line.position)) : null}
      {/* The form's default button, first in tree order, so Enter in a field continues rather
          than pressing "Use sample details" (HTML implicit submission). */}
      <button
        aria-hidden="true"
        className="sr-only"
        tabIndex={-1}
        type="submit"
      >
        {continueLabel}
      </button>
      {errorItems.length === 0 ? null : (
        <ErrorSummary
          attempt={echo?.attempt ?? 0}
          id="co-errors"
          items={errorItems}
          title={t("error.summaryTitle")}
        />
      )}
      {many && perLine ? (
        <p className="text-ink-muted m-0 text-sm" data-fo-delivery-of="">
          {t("step.deliveryOf", {
            n: formatNumber(line.position, locale),
            total: formatNumber(screen.lines.length, locale),
          })}
          {" · "}
          <bdi>{line.productName}</bdi>
        </p>
      ) : null}
      {screen.step === "recipient" && screen.mode === "demo" ? (
        <InlinePrivacyNotice
          action={<SampleDetailsButton label={t("demo.useSample")} />}
          message={privacy}
        />
      ) : null}
      {screen.step === "recipient" ? (
        <>
          {await SavedRecipientList({ screen })}
          {fromSaved ? hidden("fromSaved", "on") : null}
          <RecipientFields echo={echo} line={line} screen={screen} />
          {await SaveRecipientBox({
            screen,
            checked:
              echo === undefined
                ? line.recipient?.saveForNextTime === true
                : echo.values["saveForNextTime"] === "on",
            fromSaved,
          })}
        </>
      ) : screen.step === "card" ? (
        <CardFields echo={echo} line={line} screen={screen} />
      ) : (
        <BuyerFields echo={echo} screen={screen} />
      )}
      {/* On a phone the sticky bar carries Continue on steps 1 and 2; step 3's mobile board draws
          it in the form as well. */}
      <SubmitButton
        className={`justify-self-start after:content-['_→'] ${perLine ? "max-lg:hidden" : "max-lg:w-full max-lg:justify-self-stretch"}`}
      >
        {continueLabel}
      </SubmitButton>
    </div>
  );
}

/** The sample details for the line's destination (`checkout-samples.ts`, AC-33). */
export function sampleValues(screen: StepScreen): Record<string, string> {
  const line = screen.lines.find(
    (candidate) => candidate.position === screen.line,
  );
  const sample =
    line === undefined
      ? undefined
      : (
          CHECKOUT_SAMPLES as unknown as Readonly<
            Record<string, CheckoutSample>
          >
        )[line.countryIso];
  if (sample === undefined) return {};
  const firstDate = screen.calendar.find((entry) => entry.selectable)?.date;
  if (screen.step === "card" || screen.step === "review") return {};
  return screen.step === "recipient"
    ? {
        ...Object.fromEntries(
          Object.entries(sample.recipient.fields).filter(
            (entry): entry is [string, string] => typeof entry[1] === "string",
          ),
        ),
        placeKind: sample.recipient.placeKind,
        deliveryNote: sample.recipient.deliveryNote,
        ...(firstDate === undefined ? {} : { deliveryDate: firstDate }),
      }
    : {
        email: sample.buyer.email,
        buyerName: sample.buyer.buyerName,
        buyerPhone: sample.buyer.buyerPhone,
        residenceCountry: sample.buyer.residenceCountry,
      };
}

/* -------------------------------------------------------------------------- */
/* The place area (step 3)                                                      */
/* -------------------------------------------------------------------------- */

/** Step 3's place control, or the refusal in its place (AC-27, AC-28, AC-33). */
export async function PlaceArea({
  screen,
  refused,
}: {
  readonly screen: StepScreen;
  readonly refused?: "cap" | "unable";
}): Promise<ReactElement> {
  const { t } = await translators(screen.locale);
  const total = screen.total;
  return (
    <div className="grid gap-[10px]">
      {routing("place", screen)}
      {total === null ? null : (
        <>
          {hidden("seenTotalMinor", String(total.amountMinor))}
          {hidden("seenCurrency", total.currency)}
        </>
      )}
      {refused === undefined ? null : (
        <p
          className="bg-blush text-ink rounded-field m-0 px-[14px] py-[12px] text-sm"
          data-fo-place-refused={refused}
          role="alert"
        >
          {refused === "cap" ? t("demo.cap") : t("error.unable")}
        </p>
      )}
      {refused === "cap" ? null : (
        // On a phone the sticky bar carries the place button (the mobile step 3 board).
        <div className="max-lg:hidden">
          <PlaceOrderButton
            label={t("demo.place")}
            pendingLabel={t("demo.placing")}
          />
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* The page                                                                     */
/* -------------------------------------------------------------------------- */

function summaryFor(
  screen: StepScreen,
  all: Translate,
  t: Translate,
): { lines: SummaryLine[]; vat: VatLine[] } {
  const locale = screen.locale;
  const plan = screen.plan ?? null;
  if (plan !== null) {
    // Spec 049 (AC-7): one line for the whole plan, "{n} x {amount}", at the plan's total.
    const money = (amountMinor: number) =>
      MoneySchema.parse({ amountMinor, currency: plan.price.currency });
    return {
      lines: [
        {
          id: "plan",
          label: t("plan.perDelivery", {
            n: plan.deliveries,
            amount: formatMoney(money(plan.price.perDeliveryMinor), locale),
          }),
          amount: { kind: "money", money: money(plan.price.totalMinor) },
        },
        {
          id: "delivery",
          label: t("summary.delivery"),
          amount: { kind: "included" },
        },
      ],
      vat: plan.price.vatPerDelivery.map((split) => ({
        id: `vat-${String(split.rateBp)}`,
        label: t("summary.vatOf", {
          rate: formatPercentFromBasisPoints(split.rateBp, locale),
        }),
        money: money(split.vatMinor * plan.deliveries),
      })),
    };
  }
  if (screen.lines.length === 1) {
    const line = screen.lines[0];
    const product = line?.totals?.lines.find(
      (entry) => entry.kind === "product",
    );
    const rate =
      product === undefined
        ? ""
        : formatPercentFromBasisPoints(product.vatRateBp, locale);
    return {
      lines: [
        ...(line?.totals?.lines ?? []).flatMap((entry, index): SummaryLine[] =>
          entry.kind === "product"
            ? bouquetSummaryLines(
                entry,
                index,
                tierText(all, line as ScreenLine),
                all,
              )
            : [
                {
                  id: `l${String(index)}`,
                  label: all(`catalog.addon.${entry.addonKey}.name`),
                  amount: { kind: "money", money: entry.amount },
                },
              ],
        ),
        {
          id: "delivery",
          label: t("summary.delivery"),
          amount: { kind: "included" },
        },
        ...(screen.step === "review"
          ? []
          : [
              {
                id: "vat",
                label: t("summary.vat", { rate }),
                amount: { kind: "included" } as const,
              },
            ]),
      ],
      vat: vatLines(screen, t),
    };
  }
  return {
    lines: [
      ...screen.lines.map((line): SummaryLine => ({
        id: `d${String(line.position)}`,
        label: `${t("step.deliveryOf", {
          n: formatNumber(line.position, locale),
          total: formatNumber(screen.lines.length, locale),
        })} · ${line.productName}`,
        amount:
          line.amount === null
            ? { kind: "included" }
            : { kind: "money", money: line.amount },
      })),
      {
        id: "delivery",
        label: t("summary.delivery"),
        amount: { kind: "included" },
      },
    ],
    vat: vatLines(screen, t),
  };
}

/**
 * The bouquet row, and the date's fee as its own row when the date adds one (spec 024 AC-8, spec
 * 010 AC-16; TASK-540): the two amounts sum to the signed bouquet amount exactly.
 */
function bouquetSummaryLines(
  entry: Extract<DraftLine, { kind: "product" }>,
  index: number,
  label: string,
  all: Translate,
): SummaryLine[] {
  const { bouquet, fee } = bouquetRows(entry);
  const id = `l${String(index)}`;
  return [
    { id, label, amount: { kind: "money", money: bouquet } },
    ...(fee === null
      ? []
      : [
          {
            id: `${id}-surcharge`,
            label: all(fee.labelKey),
            amount: { kind: "money", money: fee.amount } as const,
          },
        ]),
  ];
}

/** The VAT inside the total, by rate, summed over every delivery (§14 A-founder-2026-10-22 item 5). */
function vatLines(screen: StepScreen, t: Translate): VatLine[] {
  const byRate = new Map<number, { vatMinor: number; currency: string }>();
  // Spec 047 (AC-8), spec 050 (AC-19): with a code or a referral reduction applied, the VAT of
  // what is paid, rate by rate.
  const paidVat = screen.reductions?.vat ?? screen.discount?.vat ?? null;
  for (const split of paidVat ?? []) {
    byRate.set(split.rateBp, {
      vatMinor: split.vatMinor,
      currency: screen.total?.currency ?? "",
    });
  }
  for (const line of paidVat === null ? screen.lines : []) {
    for (const split of line.totals?.vat ?? []) {
      const entry = byRate.get(split.rateBp);
      byRate.set(split.rateBp, {
        vatMinor: (entry?.vatMinor ?? 0) + split.vatMinor,
        currency: line.totals?.total.currency ?? "",
      });
    }
  }
  return [...byRate.entries()]
    .sort(([left], [right]) => right - left)
    .map(([rateBp, entry]) => ({
      id: `vat-${String(rateBp)}`,
      label: t("summary.vatOf", {
        rate: formatPercentFromBasisPoints(rateBp, screen.locale),
      }),
      money: MoneySchema.parse({
        amountMinor: entry.vatMinor,
        currency: entry.currency,
      }),
    }));
}

/* -------------------------------------------------------------------------- */
/* The discount code (spec 047, TASK-447)                                       */
/* -------------------------------------------------------------------------- */

/** A refusal's message in the page's locale (§7; `discountRefusalMessage`). */
function refusalMessage(
  refusal: DiscountRefusal,
  locale: LocaleCode,
  t: Translate,
  all: Translate,
): string {
  const message = discountRefusalMessage(refusal, locale, (iso) =>
    countryName(all, iso),
  );
  return all(message.key, message.values);
}

/**
 * The code control, its line and its notice, or nothing when the flag is off: on step 4, and on
 * step 3 when the screen carries it there (above the express panel; spec 047 §13 Q15 Option B,
 * TASK-448). The control posts its step, so the answer comes back to the same step.
 */
function discountPieces(
  screen: StepScreen,
  echo: CheckoutEcho | undefined,
  action: CheckoutAction,
  t: Translate,
  all: Translate,
): {
  readonly line?: { readonly label: ReactNode; readonly amount: Money };
  readonly control?: ReactNode;
} {
  const locale = screen.locale;
  const applied = screen.discount;
  const line =
    applied === null
      ? undefined
      : {
          label: withCodes(t("discount.line", { code: codeSlot("code") }), {
            code: applied.code,
          }),
          amount: applied.amount,
        };
  if (
    (screen.step !== "review" && screen.step !== "details") ||
    screen.discountControl === null
  ) {
    return line === undefined ? {} : { line };
  }
  const notice = echo?.discount;
  let state: DiscountFieldState;
  if (applied !== null) {
    state = {
      kind: "applied",
      message:
        notice?.kind === "replaced" && notice.code === applied.code
          ? withCodes(
              t("discount.replaced", {
                old: codeSlot("old"),
                new: codeSlot("new"),
              }),
              { old: notice.previous, new: notice.code },
            )
          : withCodes(
              t("discount.applied", {
                code: codeSlot("code"),
                amount: formatMoney(applied.amount, locale),
              }),
              { code: applied.code },
            ),
    };
  } else if (screen.discountControl.lockedMinutes !== null) {
    state = {
      kind: "locked",
      value: notice?.kind === "refused" ? notice.value : "",
      message: refusalMessage(
        { reason: "locked", minutes: screen.discountControl.lockedMinutes },
        locale,
        t,
        all,
      ),
    };
  } else if (notice?.kind === "refused") {
    state = {
      kind: "refused",
      value: notice.value,
      message: refusalMessage(notice.refusal, locale, t, all),
    };
  } else if (screen.discountLost !== null && notice?.kind !== "changed") {
    state = {
      kind: "refused",
      value: screen.discountLost.code ?? "",
      message: refusalMessage(screen.discountLost.refusal, locale, t, all),
    };
  } else {
    state = { kind: "closed" };
  }
  const control = (
    <>
      {notice?.kind === "changed" ? (
        <div
          className={`${NOTICE_BLOCKING} mt-[12px]`}
          data-fo-discount-changed=""
          role="alert"
        >
          <p className="m-0">
            {withCodes(
              t("discount.changedAtPlacement", {
                code: codeSlot("code"),
                old: formatMoney(MoneySchema.parse(notice.old), locale),
                new: formatMoney(MoneySchema.parse(notice.new), locale),
              }),
              { code: notice.code },
            )}
          </p>
        </div>
      ) : null}
      <DiscountCodeField
        action={action}
        applyFields={routing("discount", screen)}
        labels={{
          open: t("discount.open"),
          label: t("discount.label"),
          apply: t("discount.apply"),
          remove: t("discount.remove"),
        }}
        removeFields={routing("discountRemove", screen)}
        state={state}
      />
    </>
  );
  return line === undefined ? { control } : { line, control };
}

/* -------------------------------------------------------------------------- */
/* The friend's offer and store credit (spec 050, TASK-486)                     */
/* -------------------------------------------------------------------------- */

/** `.gr-calm`: a quiet note under the lines. */
const REFERRAL_NOTE =
  "rounded-field bg-paper-2 text-ink mt-[12px] px-[14px] py-[12px] text-sm leading-(--line-height-tight) shadow-[inset_0_0_0_1px_var(--color-rule)]";
/** `.gr-rm`: a text button, at least 44 px tall. */
const REFERRAL_BUTTON =
  "text-link inline-flex min-h-(--target-min) cursor-pointer items-center border-0 bg-transparent p-0 text-sm underline underline-offset-[4px] [font:inherit]";

/** Why the friend's offer gives the first-order sentence (§5.3: the same words for all three). */
const FIRST_ORDER_ONLY = new Set([
  "not_first_order",
  "is_referrer",
  "code_velocity",
]);

/**
 * Spec 050 §5.3 "Step 3" read as step 4 (§14 item 2; AC-13, AC-23, AC-30, AC-32; `checkout-*`):
 * the reduction lines wherever the summary shows the total, and on step 4 the one note the
 * offer's state gives and the credit's control. Amounts are transaction money: minor digits kept.
 */
export function referralPieces(
  screen: StepScreen,
  action: CheckoutAction,
  t: Translate,
): {
  readonly lines: readonly { id: string; label: string; amount: Money }[];
  readonly notes: ReactNode;
} {
  const quote = screen.reductions?.quote ?? null;
  const currency = screen.total?.currency;
  if (quote === null || currency === undefined)
    return { lines: [], notes: null };
  const money = (amountMinor: number): Money =>
    MoneySchema.parse({ amountMinor, currency });
  const { friend, credit } = quote;
  const lines = [
    ...(friend?.kind === "applied"
      ? [
          {
            id: "friend",
            label: t("reduction.friendOffer"),
            amount: money(friend.amountMinor),
          },
        ]
      : []),
    ...(credit?.kind === "applied"
      ? [
          {
            id: "credit",
            label: t("reduction.storeCredit"),
            amount: money(credit.amountMinor),
          },
        ]
      : []),
  ];
  if (screen.step !== "review") return { lines, notes: null };
  const locale = screen.locale;
  const note = (text: string, id: string): ReactElement => (
    <div className={REFERRAL_NOTE} data-fo-referral-note={id}>
      <p className="m-0">{text}</p>
    </div>
  );
  const friendNote =
    friend?.kind === "one_offer"
      ? note(t("referral.oneOffer"), "oneOffer")
      : friend?.kind === "ineligible" && FIRST_ORDER_ONLY.has(friend.reason)
        ? note(t("referral.firstOrderOnly"), "firstOrderOnly")
        : friend?.kind === "ineligible" &&
            friend.reason === "below_minimum" &&
            friend.shortMinor !== undefined
          ? note(
              t("referral.addMore", {
                difference: formatMoney(money(friend.shortMinor), locale),
                amount: formatMoney(money(friend.amountMinor), locale),
              }),
              "addMore",
            )
          : null;
  const creditControl =
    credit?.kind === "applied" || credit?.kind === "kept" ? (
      <div
        className="-mt-[4px] flex justify-end"
        data-fo-credit-control={credit.kind}
      >
        <form action={action} className="contents">
          {routing("keepCredit", screen)}
          {credit.kind === "applied" ? hidden("keep", "on") : null}
          <button className={REFERRAL_BUTTON} type="submit">
            {t(credit.kind === "applied" ? "credit.keep" : "credit.use")}
          </button>
        </form>
      </div>
    ) : credit?.kind === "other_currency" ? (
      note(
        t("credit.otherCurrency", {
          currency: formatCurrencyName(credit.currency, locale),
        }),
        "otherCurrency",
      )
    ) : null;
  return {
    lines,
    notes: (
      <>
        {creditControl}
        {friendNote}
      </>
    ),
  };
}

/** The screen with step 1's money for one date fee (TASK-553). */
function withDateVariant(screen: StepScreen, variant: DateVariant): StepScreen {
  return {
    ...screen,
    lines: variant.lines,
    total: variant.total,
    discount: variant.discount,
    reductions: variant.reductions,
  };
}

/**
 * Step 1's money for the date it shows checked (spec 010 AC-16, spec 024 AC-8; TASK-553): the
 * screen with that date's variant, the variant's key, and whether another date's fee would
 * change the summary, which then follows the radios; and the checked date itself, which the
 * summary's date line names (TASK-554), `null` off step 1 or with no date checked.
 */
function checkedDateMoney(
  screen: StepScreen,
  echo: CheckoutEcho | undefined,
): {
  screen: StepScreen;
  key: string | null;
  follows: boolean;
  date: string | null;
} {
  const totals = screen.dateTotals ?? null;
  const line =
    screen.lines.find((candidate) => candidate.position === screen.line) ??
    screen.lines[0];
  if (screen.step !== "recipient" || line === undefined) {
    return { screen, key: null, follows: false, date: null };
  }
  const checked = checkedDate(screen, line, echo);
  const date = checked === "" ? null : checked;
  if (totals === null) return { screen, key: null, follows: false, date };
  const key = totals.byDate[checked] ?? null;
  const variant = totals.variants.find((entry) => entry.key === key);
  return {
    screen: variant === undefined ? screen : withDateVariant(screen, variant),
    key,
    follows: totals.variants.some((entry) => entry.key !== key),
    date,
  };
}

/** A step of the checkout: banner, progress, the step's form, the summary, the phone's bar. */
export async function CheckoutStepPage({
  screen: given,
  action,
  echo,
  signOut,
  expressSources,
}: {
  readonly screen: StepScreen;
  readonly action: CheckoutAction;
  /** A refused post's echo, already matched to this screen by the page. */
  readonly echo?: CheckoutEcho;
  /** Spec 010 §14 A-founder-2026-10-22b item 5 (TASK-419): "Not you? Sign out". */
  readonly signOut?: SignOutAction;
  /** The fixture's express sources (`ExpressArea`'s `sources`; TASK-424); never the checkout's. */
  readonly expressSources?: ExpressSources;
}): Promise<ReactElement> {
  // TASK-553: step 1's money is the checked date's, before step 1 is saved.
  const dated = checkedDateMoney(given, echo);
  const screen = dated.screen;
  const { t, all, rich } = await translators(screen.locale);
  const locale = screen.locale;
  const current = STEP_INDEX[screen.step];
  const reachable = STEP_INDEX[screen.reachable.step];
  const line =
    screen.lines.find((candidate) => candidate.position === screen.line) ??
    screen.lines[0];
  const steps = CHECKOUT_STEPS.map((id, index) => ({
    id,
    name: t(STEP_NAMES[id]),
    ...(index < current && index <= reachable ? { href: `?step=${id}` } : {}),
  }));
  const discount = discountPieces(screen, echo, action, t, all);
  // Spec 050 (AC-20; TASK-486): the friend's offer or the credit changed between step 4 and Pay.
  const reductionsChanged =
    echo?.reductionsChanged === undefined ? null : (
      <div
        className={`${NOTICE_BLOCKING} mt-[12px]`}
        data-fo-reductions-changed=""
        role="alert"
      >
        <p className="m-0">
          {t("referral.changed", {
            old: formatMoney(
              MoneySchema.parse(echo.reductionsChanged.old),
              locale,
            ),
            new: formatMoney(
              MoneySchema.parse(echo.reductionsChanged.new),
              locale,
            ),
          })}
        </p>
      </div>
    );
  // Spec 013 (TASK-262): step 3 pays through the registered Stripe step in `test` and `live`.
  const paying = screen.mode === "test" || screen.mode === "live";
  // Spec 013 §14 A-founder-2026-10-25a (TASK-422): step 3's express panel, or `null`.
  const express =
    screen.step === "details"
      ? await ExpressArea({
          screen,
          ...(discount.control === undefined
            ? {}
            : { codeControl: discount.control }),
          confirmPrice: {
            action,
            fields: (
              <>
                {routing("selection", screen)}
                {hidden("intent", "confirmPrice")}
                {hidden("returnStep", screen.step)}
                {hidden("line", String(screen.line))}
              </>
            ),
          },
          ...(expressSources === undefined ? {} : { sources: expressSources }),
        })
      : null;
  // Spec 010 AC-80, AC-81, AC-106, AC-107 (TASK-419, TASK-420): step 3's account row, under the
  // express divider and above the details form.
  const accountRow = await DetailsAccountRow({ screen, signOut });
  const gone =
    line?.availability.status === "date_gone" ? line.availability : null;
  const goneDay =
    gone === null || line?.deliveryDate == null
      ? undefined
      : screen.calendar.find((entry) => entry.date === line.deliveryDate);
  // A plan's first date carries its own reason (spec 049 AC-6), on every step.
  const reasonKey =
    gone?.reasonKey ??
    (goneDay?.reasonKey !== null &&
    goneDay?.reasonKey !== undefined &&
    goneDay.reasonKey !== "delivery.reason.pastCutoff"
      ? goneDay.reasonKey
      : "delivery.reason.beforeEarliest");
  // Spec 024 §5.3 (AC-20): the date filled up before placement. Step 1 says so and names the
  // next date within 7 days; it is shown, never selected for the buyer.
  const fullyBooked =
    gone !== null && goneDay?.reasonKey === FULLY_BOOKED ? gone : null;
  const capacityNext =
    fullyBooked?.next != null &&
    line?.deliveryDate != null &&
    fullyBooked.next <= weekAfter(line.deliveryDate)
      ? fullyBooked.next
      : null;
  const others = screen.lines.length - 1;
  const formFrame =
    "bg-card shadow-letter rounded-letter grid gap-[18px] px-[34px] pt-[30px] pb-[32px] max-md:gap-[14px] max-md:px-[18px] max-md:pt-[22px] max-md:pb-[24px]";

  const photo = line === undefined ? null : linePhoto(line, locale);
  const guaranteeHref = infoPageExists("guarantee", locale)
    ? infoPagePath("guarantee", locale)
    : null;
  const promise = (
    <>
      {all("nav.utility.guarantee")}
      {guaranteeHref === null ? null : (
        <>
          {" · "}
          <a
            className="text-link hover:text-link-strong underline underline-offset-4"
            href={guaranteeHref}
          >
            {t("summary.guaranteeLink")}
          </a>
        </>
      )}
    </>
  );

  // TASK-553: the summary's money, drawn for one screen; on step 1 once per date fee.
  const moneyParts = (
    view: StepScreen,
  ): Record<"mini" | "panel" | "sticky", ReactNode> => {
    const line =
      view.lines.find((candidate) => candidate.position === view.line) ??
      view.lines[0];
    const total = view.total;
    const summary = summaryFor(view, all, t);
    const discount = discountPieces(view, echo, action, t, all);
    const referral = referralPieces(view, action, t);
    // "Thu 8 Oct · Warszawa": the date the summary names, and the place.
    const dateLine = (date: string): string =>
      [
        formatDate(day(date), locale, "deliveryDate", ZONE),
        line?.recipient?.address["city"],
      ]
        .filter((part) => part !== undefined && part !== "")
        .join(" · ");
    // TASK-554: step 1 names the checked date, and follows the radios; other steps the saved one.
    const shownDate = dated.date ?? line?.deliveryDate ?? null;
    return {
      mini: (
        <>
          {total === null || line === undefined ? null : (
            <OrderSummaryMini
              label={t("summary.mini", { product: line.productName })}
              locale={locale}
              total={total}
            />
          )}
        </>
      ),
      panel: (
        <>
          {total === null || line === undefined ? null : (
            <OrderSummaryPanel
              id="co-summary"
              includedLabel={t("summary.included")}
              item={{
                name: line.productName,
                details: [
                  tierText(all, line),
                  ...(shownDate === null
                    ? []
                    : screen.step === "recipient"
                      ? [
                          <DateTotalsText
                            fallback={dateLine(shownDate)}
                            key="date"
                            texts={Object.fromEntries(
                              view.calendar
                                .filter((entry) => entry.selectable)
                                .map((entry) => [
                                  entry.date,
                                  dateLine(entry.date),
                                ]),
                            )}
                          />,
                        ]
                      : [dateLine(shownDate)]),
                ],
                ...(photo === null ? {} : { image: photo }),
              }}
              lineLabels={screen.step === "review" ? "plain" : "caps"}
              // On a phone steps 1 and 2 show only the mini summary; step 3 continues the review
              // card with the lines and the total, no title or photo (the mobile boards).
              className={
                screen.step === "review"
                  ? "max-lg:shadow-letter max-lg:z-1 max-lg:-mt-[28px] max-lg:rounded-t-none max-lg:bg-none max-lg:px-[18px] max-lg:pt-0"
                  : "max-lg:hidden"
              }
              {...(screen.step === "review"
                ? { headClassName: "max-lg:hidden" }
                : {})}
              // Step 3's panel ends with the place control (the board draws no promise line).
              {...(screen.step === "review" ? {} : { footer: promise })}
              lines={summary.lines}
              {...(discount.line === undefined
                ? {}
                : { discountLine: discount.line })}
              {...(discount.control === undefined &&
              referral.notes === null &&
              reductionsChanged === null
                ? {}
                : {
                    discountControl: (
                      <>
                        {reductionsChanged}
                        {referral.notes}
                        {discount.control}
                      </>
                    ),
                  })}
              reductionLines={referral.lines}
              locale={locale}
              title={t("summary.title")}
              total={total}
              totalLabel={t("summary.total")}
              // Steps 2 and 3 echo the card (one delivery's, on step 3); step 4's review list
              // already shows it (the boards).
              {...((screen.step === "card" ||
                (screen.step === "details" && screen.lines.length === 1)) &&
              line.card !== null &&
              line.card.cardMessage !== ""
                ? {
                    card: {
                      message: line.card.cardMessage,
                      ...(line.card.signAs === ""
                        ? {}
                        : { signature: line.card.signAs }),
                    },
                  }
                : {})}
              {...(screen.step === "review" && paying
                ? {
                    vatLines: summary.vat,
                    currencyLine: t("price.currencyLine", {
                      buyerCurrency: total.currency,
                    }),
                  }
                : screen.step === "review"
                  ? {
                      vatLines: summary.vat,
                      currencyLine: t("price.currencyLine", {
                        buyerCurrency: total.currency,
                      }),
                      action: (
                        <StepForm action={action} id={CHECKOUT_FORM_IDS.place}>
                          <PlaceArea
                            screen={screen}
                            {...(echo?.refused === undefined
                              ? {}
                              : { refused: echo.refused })}
                          />
                        </StepForm>
                      ),
                    }
                  : {})}
            />
          )}
        </>
      ),
      sticky: (
        <>
          {total === null ? null : (
            <StickyTotalBar
              locale={locale}
              total={total}
              totalLabel={t("summary.total")}
              // The daily cap leaves no place control, in the panel or here (AC-27); in `test` and
              // `live` the pay button is the panel's own, under the Element (spec 013).
              {...((screen.step === "review" && echo?.refused === "cap") ||
              (screen.step === "review" && paying)
                ? {}
                : {
                    action: (
                      <SubmitButton
                        form={
                          screen.step === "review"
                            ? CHECKOUT_FORM_IDS.place
                            : CHECKOUT_FORM_IDS.step
                        }
                        size="bar"
                      >
                        {screen.step === "review"
                          ? t("demo.place")
                          : t(CONTINUE_LABELS[screen.step])}
                      </SubmitButton>
                    ),
                  })}
            />
          )}
        </>
      ),
    };
  };
  const own = moneyParts(screen);
  const variants = dated.follows
    ? (given.dateTotals?.variants ?? []).map(
        (variant) =>
          [variant.key, moneyParts(withDateVariant(given, variant))] as const,
      )
    : null;
  const follow = (part: "mini" | "panel" | "sticky"): ReactNode =>
    variants === null ? (
      own[part]
    ) : (
      <DateTotalsView
        fallback={own[part]}
        views={Object.fromEntries(
          variants.map(([key, parts]) => [key, parts[part]]),
        )}
      />
    );

  const page = (
    <>
      {screen.mode === "demo" || screen.mode === "test" ? (
        <DemoBanner
          body={t("demo.bannerBody")}
          innerClassName={PAGE_FRAME}
          title={t("demo.bannerTitle")}
        />
      ) : null}
      {/* Spec 013 §5.3 (TASK-262): `test` adds the test-mode label under spec 010's banner. */}
      {screen.mode === "test" ? (
        <p
          className={`${PAGE_FRAME} text-ink-2 m-0 pt-[10px] text-sm`}
          data-fo-test-label=""
          role="note"
        >
          {all("payments.step.testLabel")}
        </p>
      ) : null}
      <div className={`${PAGE_FRAME} pb-[56px]`} data-fo-checkout={screen.step}>
        <div className="grid items-start gap-[28px] pt-[16px] lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-[56px] lg:pt-[28px]">
          <div className="min-w-0">
            <StepProgress
              compactLabel={t("progress.compact", {
                current: formatNumber(current + 1, locale),
                total: formatNumber(CHECKOUT_STEPS.length, locale),
                name: t(STEP_NAMES[screen.step]),
              })}
              current={current}
              label={t("progress.label")}
              locale={locale}
              steps={steps}
            />
            {follow("mini")}
            <div className="grid gap-[18px]">
              {screen.step === "recipient" &&
              screen.line === 1 &&
              others > 0 ? (
                <p
                  className="bg-paper-3 rounded-field text-ui m-0 px-[14px] py-[12px]"
                  data-fo-also-in-basket=""
                  role="note"
                >
                  {t("basket.alsoInBasket", { count: others })}
                </p>
              ) : null}
              {screen.notice === null ? null : (
                <StepForm action={action} id={CHECKOUT_FORM_IDS.price}>
                  {routing("selection", screen)}
                  {hidden("intent", "confirmPrice")}
                  {hidden("seenCurrency", screen.notice.current.currency)}
                  {hidden("returnStep", screen.step)}
                  {hidden("line", String(screen.line))}
                  <PriceChangedNotice
                    confirmLabel={(amount) =>
                      t("price.confirm", { new: amount })
                    }
                    current={screen.notice.current}
                    locale={locale}
                    message={(amounts) =>
                      rich("price.changed", {
                        old: amounts.previous,
                        new: amounts.current,
                        b: (chunks: ReactNode) => <b>{chunks}</b>,
                      })
                    }
                    previous={screen.notice.previous}
                  />
                </StepForm>
              )}
              {fullyBooked === null || line?.deliveryDate == null ? null : (
                <div
                  className="bg-blush text-ink rounded-field px-[14px] py-[12px]"
                  data-fo-date-full=""
                  role="alert"
                  tabIndex={-1}
                >
                  <p className="m-0">
                    <strong>
                      {t("coverage.noCapacity", {
                        date: formatDate(
                          day(line.deliveryDate),
                          locale,
                          "deliveryDate",
                          ZONE,
                        ),
                      })}
                    </strong>
                    {capacityNext === null ? null : (
                      <>
                        {" "}
                        {t("coverage.nextDate", {
                          date: formatDate(
                            day(capacityNext),
                            locale,
                            "deliveryDate",
                            ZONE,
                          ),
                        })}
                      </>
                    )}
                  </p>
                </div>
              )}
              {gone === null ||
              fullyBooked !== null ||
              line === undefined ? null : (
                <StepForm action={action} id={CHECKOUT_FORM_IDS.nextDate}>
                  {routing("useNextDate", screen)}
                  {hidden("line", String(line.position))}
                  {hidden("returnTo", "checkout")}
                  <div
                    className="bg-blush text-ink rounded-field grid gap-[10px] px-[14px] py-[12px]"
                    data-fo-date-gone=""
                    role="alert"
                  >
                    <p className="m-0">
                      {t("date.gone", {
                        date:
                          line.deliveryDate === null
                            ? ""
                            : formatDate(
                                day(line.deliveryDate),
                                locale,
                                "calendarDate",
                                ZONE,
                              ),
                        country: countryName(all, line.countryIso),
                        reason: all(reasonKey, {
                          inCountry: countryIn(all, line.countryIso),
                        }),
                        next:
                          gone.next === null
                            ? ""
                            : formatDate(
                                day(gone.next),
                                locale,
                                "calendarDate",
                                ZONE,
                              ),
                      })}
                    </p>
                    {gone.next === null ? null : (
                      <>
                        {hidden("deliveryDate", gone.next)}
                        <SubmitButton
                          className="md:justify-self-start"
                          size="sm"
                        >
                          {t("date.useNext", {
                            next: formatDate(
                              day(gone.next),
                              locale,
                              "deliveryDate",
                              ZONE,
                            ),
                          })}
                        </SubmitButton>
                      </>
                    )}
                  </div>
                </StepForm>
              )}
              {screen.step === "review" ? (
                <div
                  className={`${formFrame} max-lg:rounded-b-none max-lg:pb-[8px]!`}
                >
                  <h1 className={TITLE}>
                    {rich(
                      screen.plan == null
                        ? STEP_TITLES.review
                        : "plan.reviewTitle",
                      { em: emphasis },
                    )}
                  </h1>
                  {screen.plan == null ? (
                    <ReviewList screen={screen} />
                  ) : (
                    <PlanReviewList plan={screen.plan} screen={screen} />
                  )}
                  {/* Spec 013 (TASK-262): in `test` and `live`, the Payment Element, the
                      pre-contract block and Pay; nothing in `demo`. */}
                  {paying ? await PayArea({ screen }) : null}
                </div>
              ) : express === null && accountRow === null ? (
                <StepForm
                  action={action}
                  className={formFrame}
                  id={CHECKOUT_FORM_IDS.step}
                >
                  <CheckoutStepBody
                    screen={screen}
                    {...(echo === undefined ? {} : { echo })}
                  />
                </StepForm>
              ) : (
                // Spec 013 X.2, spec 010 AC-106 (TASK-422, TASK-419): the letter is a `div` holding
                // the title, the express panel and its divider, the account row, then the details
                // form (forms cannot nest: the panel's "Continue at", each provider button and
                // "Not you? Sign out" are forms of their own).
                <div className={formFrame} data-fo-details-letter="">
                  <h1 className={TITLE}>
                    {rich(STEP_TITLES.details, { em: emphasis })}
                  </h1>
                  {express}
                  {accountRow}
                  <StepForm action={action} id={CHECKOUT_FORM_IDS.step}>
                    <CheckoutStepBody
                      screen={screen}
                      titled={false}
                      {...(echo === undefined ? {} : { echo })}
                    />
                  </StepForm>
                </div>
              )}
            </div>
          </div>
          {follow("panel")}
        </div>
      </div>
      {follow("sticky")}
    </>
  );
  return variants === null && dated.date === null ? (
    page
  ) : (
    <DateTotalsScope
      byDate={given.dateTotals?.byDate ?? {}}
      initial={dated.key}
      initialDate={dated.date}
    >
      {page}
    </DateTotalsScope>
  );
}

/** The states with no form: not started or expired, closed, empty (AC-3, AC-13). */
export async function CheckoutStatePage({
  screen,
  locale,
}: {
  readonly screen: Exclude<CheckoutScreen, StepScreen | { kind: "placed" }>;
  readonly locale: LocaleCode;
}): Promise<ReactElement> {
  const { t, all } = await translators(locale);
  // The board's `.s10-msg`: the sentence, then one ghost button back.
  const h1 =
    "display text-ink m-0 text-[30px] leading-[1.12] md:text-(length:--text-3xl-fluid)";
  const back = checkoutButtonClass("ghost", "sm", "max-md:w-full");
  return (
    <div className={PAGE_FRAME} data-fo-checkout={screen.kind}>
      <div className="grid max-w-[640px] justify-items-start gap-[18px] py-[40px] md:pt-[72px] md:pb-[32px]">
        {screen.kind === "closed" ? (
          <>
            <h1 className={h1}>
              {t("closed.title", {
                country:
                  screen.countryIso === null
                    ? ""
                    : countryName(all, screen.countryIso),
              })}
            </h1>
            <p className="text-ink-2 m-0 max-w-[52ch]">
              {t("closed.opensSoon")}
            </p>
            <a className={back} href={screen.productPath ?? `/${locale}`}>
              {t("closed.back")}
            </a>
          </>
        ) : (
          <>
            <h1 className={h1}>{t("expired.title")}</h1>
            <a className={back} href={`/${locale}`}>
              {t("expired.link")}
            </a>
          </>
        )}
      </div>
    </div>
  );
}
