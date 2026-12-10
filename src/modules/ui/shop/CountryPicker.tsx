/**
 * `CountryPicker`: the chooser's form (spec 004 §14 A-founder-2026-10-24a items 3 and 4.2; the
 * "Commerce structure" group of `docs/design/system/components.dc.html`, "The picker" and "The
 * picker · a remembered country"; `wireframes/choose-country-*.dc.html`; TASK-385).
 *
 * One GET form, native HTML, no script needed: with a remembered country a first "Continue to
 * {country}" button; one submit button per shop country (`name="to"`, the ISO code, at most
 * `PICKER_CHIPS`); the search field (`<input type="search" name="to" list="fo-countries">` over a
 * `<datalist>` of every registry country, live or not) with "Show prices"; under them the remember
 * line, the clear indication the cookie's exemption asks for (spec 004 "Compliance").
 *
 * **The field is the form's last control named `to`**, so the chooser reads the last non-empty
 * `to` (`chosenInput()` in the catalogue): a typed name wins over the default button that Enter in
 * the field also submits, and a button's code wins when nothing was typed.
 *
 * `variant="page"` is the chooser page's skin: no card, the label is the page's `<h1>` at 48 px
 * (32 px on a phone). `variant="home"` is the home's (TASK-386; `home-*.dc.html` `.cm-picker`): a
 * white card with the airmail edge (the home's one device), the label a 25 px line (20 px on a
 * phone) under the page's own `<h1>`, the country buttons one sideways row on a phone, and no
 * history hook: Back from the shop root returns to the home, which the chooser's replace would
 * skip. `variant="flat"` is the hubs' (TASK-388; `category-hub-*` and `occasion-hub-*`
 * `.cm-picker.flat`): the home's inline layout on a white card with a hairline instead of the
 * shadow and the airmail edge, the label an `<h2>` (22 px on a phone, 25 px from `md`), and no
 * history hook for the home's reason. `variant="selector"` is the header selector's panel (TASK-384;
 * `chrome-*.dc.html` frames 15, 16 and the Menu's frame 4): the hubs' flat card with the label a
 * `<p>`, not a heading, its current country's button pressed, and its `<datalist>` shared by the
 * bar's and the Menu's copy (`listId`; the Menu's copy passes no names and draws none).
 *
 * `data-fo-choose` is the motion module's hook: with JavaScript on, the submit becomes
 * `location.replace()` of the same GET, so the chooser leaves the history (AC-79). With a
 * remembered country "Show prices" steps down to the outline skin, so one accent stays per form.
 *
 * Server-rendered, zero client JavaScript of its own; every string arrives resolved.
 */
import type { ReactElement, ReactNode } from "react";

import { QUERY_KEY } from "@/config/url-keys";

import { Icon } from "../icons/Icon.tsx";
import { Mark } from "../icons/Mark.tsx";
import { PILL_ACCENT, PILL_SECONDARY } from "../primitives/Button.tsx";

/** One country button: its lowercase code (the form value) and its name in the page's locale. */
export interface CountryPickerChoice {
  readonly code: string;
  readonly name: string;
}

export interface CountryPickerProps {
  /** The chooser path of the page the visitor wanted, no country and no query. */
  readonly action: string;
  readonly variant: "page" | "home" | "flat" | "selector";
  /** `home.picker.label`. */
  readonly label: string;
  /** `home.picker.search`: the field's label and its placeholder. */
  readonly searchLabel: string;
  /** `home.picker.submit`. */
  readonly submitLabel: string;
  /** `shop.choose.remember`. */
  readonly rememberLine: string;
  /** The remembered shop country and its resolved `shop.choose.continue`. */
  readonly continueTo?:
    (CountryPickerChoice & { readonly label: string }) | undefined;
  readonly chips: readonly CountryPickerChoice[];
  /** Every registry country's name, in the one country order; none draws no `<datalist>`. */
  readonly datalist: readonly string[];
  /** The `<datalist>`'s id; `fo-countries` unless another form on the page draws that one. */
  readonly listId?: string;
  /** The page's own country (lowercase): its button is drawn pressed (`.cm-chip.on`). */
  readonly current?: string | undefined;
  /** What the visitor typed, shown back in the field (the no-match state). */
  readonly typed?: string | undefined;
  /** Prefix of the form's ids, unique on the page. */
  readonly idPrefix: string;
  /**
   * Hidden fields the choice carries on (spec 045's results page: the words as `q`, AC-13). None
   * may be named `to`: that is the choice itself.
   */
  readonly hidden?: readonly {
    readonly name: string;
    readonly value: string;
  }[];
  /** What closes the card under the remember line: the home's trust row (TASK-394). */
  readonly footer?: ReactNode;
}

/** The pill both submit buttons share (`.cm-pbtn`). */
const PILL =
  "inline-flex items-center justify-center gap-[8px] rounded-full font-bold text-ui whitespace-nowrap cursor-pointer";
const ACCENT = `${PILL} ${PILL_ACCENT} bg-accent text-on-accent`;
const OUTLINE = `${PILL} ${PILL_SECONDARY} bg-transparent text-ink shadow-[inset_0_0_0_1.5px_var(--color-ink)]`;

/** `.cm-pl` in the selector's panel: the flat label's sizes on a `<p>` (no heading in the banner). */
const SELECTOR_LABEL =
  "display m-0 mb-[10px] block text-[22px] leading-[1.2] [font-variation-settings:var(--font-variation-display)] md:mb-[12px] md:text-[25px]";

/** `.cm-chip`: a 44 px pill on paper with a hairline, bold. */
const CHIP =
  "inline-flex flex-none items-center min-h-(--target-min) px-[16px] rounded-full bg-paper text-ink font-bold text-ui whitespace-nowrap cursor-pointer shadow-[inset_0_0_0_1px_var(--color-rule)] hover:shadow-[inset_0_0_0_1.5px_var(--color-ink-3)]";

export function CountryPicker({
  action,
  variant,
  label,
  searchLabel,
  submitLabel,
  rememberLine,
  continueTo,
  chips,
  datalist,
  listId = "fo-countries",
  current,
  typed,
  idPrefix,
  hidden = [],
  footer,
}: CountryPickerProps): ReactElement {
  // The home and the hubs share the inline layout; only the card's skin and the label differ.
  const home = variant !== "page";
  const flat = variant === "flat" || variant === "selector";
  const headingId = `${idPrefix}-l`;
  const fieldId = `${idPrefix}-to`;
  return (
    <form
      action={action}
      method="get"
      aria-labelledby={headingId}
      {...(flat
        ? {
            className:
              "bg-surface-card rounded-letter relative overflow-hidden px-[16px] pt-[18px] pb-[16px] shadow-[inset_0_0_0_1px_var(--color-rule)] md:px-[26px] md:pt-[24px] md:pb-[22px]",
            [variant === "selector"
              ? "data-fo-selector-picker"
              : "data-fo-hub-picker"]: "",
          }
        : home
          ? {
              className:
                "airmail-edge bg-surface-card rounded-letter shadow-letter relative overflow-hidden px-[16px] pt-[18px] pb-[16px] md:px-[26px] md:pt-[24px] md:pb-[22px]",
              "data-fo-home-picker": "",
            }
          : { "data-fo-choose": "" })}
    >
      {hidden
        .filter((field) => field.name !== QUERY_KEY.to)
        .map((field) => (
          <input
            key={field.name}
            name={field.name}
            type="hidden"
            value={field.value}
          />
        ))}
      {variant === "selector" ? (
        <p id={headingId} className={SELECTOR_LABEL}>
          {label}
        </p>
      ) : flat ? (
        <h2
          id={headingId}
          className="display m-0 mb-[10px] block text-[22px] leading-[1.2] [font-variation-settings:var(--font-variation-display)] md:mb-[12px] md:text-[25px]"
        >
          {label}
        </h2>
      ) : home ? (
        <p
          id={headingId}
          className="display m-0 mb-[8px] block text-[20px] leading-[1.2] [font-variation-settings:var(--font-variation-display)] md:mb-[12px] md:text-[25px]"
        >
          {label}
        </p>
      ) : (
        <h1
          id={headingId}
          className="display mb-[16px] block text-[32px] leading-[1.05] [font-variation-settings:var(--font-variation-display)] md:mb-[22px] md:text-[48px]"
        >
          {label}
        </h1>
      )}
      {continueTo === undefined ? null : (
        <div className="mb-[12px]">
          <button
            type="submit"
            name={QUERY_KEY.to}
            value={continueTo.code}
            className={`${ACCENT} min-h-[50px] px-[28px]`}
            data-fo-pending=""
            data-fo-choose-continue={continueTo.code}
          >
            {continueTo.label}
          </button>
        </div>
      )}
      <div
        className={
          home
            ? "-mx-[16px] flex [scrollbar-width:none] gap-[8px] overflow-x-auto px-[16px] md:mx-0 md:flex-wrap md:overflow-visible md:px-0"
            : "flex flex-wrap gap-[8px]"
        }
      >
        {chips.map((chip) => (
          <button
            key={chip.code}
            type="submit"
            name={QUERY_KEY.to}
            value={chip.code}
            // 44 px at every width on the home (spec 043 §14 A-orchestrator-2026-12-10n; TASK-628);
            // the hubs' and the selector's phone chips stay 40 until their boards say otherwise.
            className={`${variant === "home" || !home ? CHIP : `${CHIP} max-md:min-h-[40px]`} aria-pressed:bg-selected aria-pressed:text-on-selected aria-pressed:shadow-none`}
            data-fo-choose-chip={chip.code}
            {...(chip.code === current ? { "aria-pressed": true } : {})}
          >
            {chip.name}
          </button>
        ))}
      </div>
      <div className="mt-[10px] flex gap-[10px] md:mt-[12px]">
        <label className="sr-only" htmlFor={fieldId}>
          {searchLabel}
        </label>
        <div className="relative min-w-0 flex-1">
          <Icon
            name="search"
            size={18}
            className="text-ink-2 pointer-events-none absolute start-[14px] top-1/2 -translate-y-1/2"
          />
          <input
            id={fieldId}
            type="search"
            name={QUERY_KEY.to}
            list={listId}
            autoComplete="off"
            placeholder={searchLabel}
            defaultValue={typed}
            // `fo-country-field` (and its phone half) live in `globals.css`: the header draws this
            // field twice in every banner (spec 004 AC-103). Two whole strings, not a template:
            // the class sorter trims a leading space inside a literal, which once joined the
            // phone half to the placeholder colour (TASK-616).
            className={
              home
                ? "fo-country-field placeholder:text-ink-3 fo-country-field-phone"
                : "fo-country-field placeholder:text-ink-3"
            }
          />
        </div>
        <button
          type="submit"
          className={`${continueTo === undefined ? ACCENT : OUTLINE} min-h-[46px] px-[24px] ${home ? "flex-none max-md:min-h-[44px]" : ""}`}
          data-fo-pending=""
        >
          {/* Motion 3 (spec 004 §14 A24 clause 9): the bloom `Button` draws on every primary
              action, in the label's inline-end padding, so the pill keeps its width. */}
          <span className="relative">
            {submitLabel}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute start-full top-1/2 size-[22px] -translate-y-1/2 opacity-0"
              data-fo-pending-bloom=""
            >
              <Mark size={22} tone="current" />
            </span>
          </span>
        </button>
      </div>
      {datalist.length === 0 ? null : (
        <datalist id={listId}>
          {datalist.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      )}
      <p
        className={`text-ink-3 mb-0 max-w-[76ch] leading-[1.4] ${home ? "mt-[8px] text-xs md:mt-[10px]" : "mt-[10px] text-xs"}`}
      >
        {rememberLine}
      </p>
      {footer}
    </form>
  );
}
