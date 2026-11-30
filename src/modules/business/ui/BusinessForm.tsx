"use client";

/**
 * The enquiry form (spec 048 §2 "The enquiry form", §5.3, "Form quality", "Accessibility"; AC-1,
 * AC-9, AC-10, AC-13; artboards `business-page-desktop.dc.html` and `-mobile`, the form, the
 * invalid submission and the 429 state; TASK-480).
 *
 * The page's one client island, for spec 011's reason (`ApplyForm.tsx`): `useActionState` is what
 * carries the server action's answer back into the form, with JavaScript on **and off**. Off, the
 * form posts to its own URL, the action runs and the page re-renders server-side with the returned
 * state, every answer kept. Everything it draws is decided on the server: the copy arrives as
 * strings, the notice at collection, the refusal notice and the submit button as server-rendered
 * nodes, and the state is plain data (`../state.ts`).
 *
 * Two fieldsets, "Your company" and "Your gifts", each under eight inputs; visible labels; errors
 * tied by `aria-describedby`; the error summary takes focus and links to each field; the honeypot
 * is hidden from sight, assistive technology and the tab order. No consent or marketing box.
 */
import {
  type ReactElement,
  type ReactNode,
  useActionState,
  useEffect,
  useRef,
} from "react";

import { type BusinessFormState, INITIAL_BUSINESS_STATE } from "../state.ts";

export type BusinessFormAction = (
  previous: BusinessFormState,
  form: FormData,
) => Promise<BusinessFormState>;

export interface BusinessOptionCopy {
  readonly value: string;
  readonly label: string;
}

export interface BusinessFormCopy {
  readonly heading: string;
  readonly company: string;
  readonly gifts: string;
  readonly optional: string;
  readonly errorSummary: string;
  readonly honeypot: string;
  readonly chooseCountry: string;
  /** Field name → label. */
  readonly labels: Readonly<Record<string, string>>;
  /** Field name → the summary line and the message under the field, per error code. */
  readonly errors: Readonly<
    Record<string, { readonly summary: string; readonly message: string }>
  >;
}

export interface BusinessFormProps {
  readonly action: BusinessFormAction;
  readonly copy: BusinessFormCopy;
  readonly companyCountries: readonly BusinessOptionCopy[];
  readonly destinations: readonly BusinessOptionCopy[];
  readonly volumeBands: readonly BusinessOptionCopy[];
  readonly needs: readonly BusinessOptionCopy[];
  /** The earliest first date, `YYYY-MM-DD` (the input's `min`). */
  readonly minDate: string;
  readonly notice: ReactNode;
  readonly refusal: Readonly<
    Partial<Record<BusinessFormState["status"], ReactNode>>
  >;
  readonly submit: ReactNode;
}

/** Each field's control id: the error summary's link target. Groups link to their first box. */
export const BUSINESS_FIELD_IDS: Readonly<Record<string, string>> =
  Object.freeze({
    companyName: "bz-company",
    contactName: "bz-name",
    email: "bz-email",
    phone: "bz-phone",
    companyCountry: "bz-country",
    destinations: "bz-destinations",
    volumeBand: "bz-volume",
    needs: "bz-needs",
    firstDate: "bz-date",
    message: "bz-message",
  });

const FIELD = "grid min-w-0 content-start gap-[6px]";
const LABEL = "text-ui text-ink font-bold";
const INPUT =
  "bg-card text-ui text-ink min-h-[50px] w-full rounded-(--radius-field) border-(length:--rule-field) border-field-edge px-[14px] focus-visible:outline-(--focus-ring) focus-visible:outline-offset-2 aria-[invalid=true]:border-danger aria-[invalid=true]:shadow-[inset_0_0_0_1px_var(--color-danger)]";
const ERROR =
  "text-danger m-0 flex items-baseline gap-[8px] text-sm leading-(--line-height-tight) font-bold before:bg-danger before:text-on-danger before:inline-grid before:size-[18px] before:flex-none before:place-items-center before:rounded-full before:text-[12px] before:content-['!']";
const LEGEND =
  "font-display text-h3 text-ink m-0 mb-[14px] p-0 leading-[1.25] font-normal";
const CHIP =
  "bg-card text-ui inline-flex min-h-(--target-min) cursor-pointer items-center gap-[10px] rounded-full ps-[14px] pe-[18px] shadow-[inset_0_0_0_1.5px_var(--color-rule)] has-checked:shadow-[inset_0_0_0_2px_var(--color-selected)]";

/** Moves focus to `id` when a refused post re-renders the form (JavaScript on). */
function useFocusOn(id: string | undefined, attempt: number): void {
  const last = useRef(0);
  useEffect(() => {
    if (id === undefined || attempt === last.current) return;
    last.current = attempt;
    document.getElementById(id)?.focus();
  }, [id, attempt]);
}

function Label({
  htmlFor,
  text,
  optional,
}: {
  readonly htmlFor: string;
  readonly text: string;
  readonly optional?: string | undefined;
}): ReactElement {
  return (
    <label className={LABEL} htmlFor={htmlFor}>
      {text}
      {optional === undefined ? null : (
        <span className="text-ink-3 font-normal"> {optional}</span>
      )}
    </label>
  );
}

/** A checkbox or radio group as the artboard's pills, with its legend and its error. */
function Choices({
  name,
  legend,
  options,
  multiple,
  checked,
  error,
  optional,
}: {
  readonly name: string;
  readonly legend: string;
  readonly options: readonly BusinessOptionCopy[];
  readonly multiple: boolean;
  readonly checked: readonly string[];
  readonly error: string | undefined;
  readonly optional?: string | undefined;
}): ReactElement {
  const id = BUSINESS_FIELD_IDS[name] ?? name;
  const errorId = error === undefined ? undefined : `${id}-error`;
  return (
    <fieldset
      className="m-0 grid min-w-0 content-start gap-[8px] border-0 p-0 md:col-span-2"
      aria-describedby={errorId}
      data-fo-business-field={name}
    >
      <legend className={`${LABEL} mb-[6px] p-0`}>
        {legend}
        {optional === undefined ? null : (
          <span className="text-ink-3 font-normal"> {optional}</span>
        )}
      </legend>
      <div className="flex flex-wrap gap-[8px]">
        {options.map((option, index) => (
          <label className={CHIP} key={option.value}>
            <input
              className="accent-selected size-[18px]"
              type={multiple ? "checkbox" : "radio"}
              id={index === 0 ? id : undefined}
              name={name}
              value={option.value}
              defaultChecked={checked.includes(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
      {error === undefined ? null : (
        <p className={ERROR} id={errorId}>
          {error}
        </p>
      )}
    </fieldset>
  );
}

export function BusinessForm({
  action,
  copy,
  companyCountries,
  destinations,
  volumeBands,
  needs,
  minDate,
  notice,
  refusal,
  submit,
}: BusinessFormProps): ReactElement {
  const [state, formAction] = useActionState(action, INITIAL_BUSINESS_STATE);
  const text = (name: string): string => {
    const value = state.values[name];
    return typeof value === "string" ? value : "";
  };
  const list = (name: string): readonly string[] => {
    const value = state.values[name];
    return Array.isArray(value) ? value : [];
  };
  const errorOf = (name: string) => {
    const code = state.errors[name as keyof typeof state.errors];
    return code === undefined ? undefined : copy.errors[`${name}.${code}`];
  };
  const message = (name: string): string | undefined => errorOf(name)?.message;
  const invalid = (name: string): true | undefined =>
    errorOf(name) === undefined ? undefined : true;
  const describe = (name: string): string | undefined =>
    errorOf(name) === undefined
      ? undefined
      : `${BUSINESS_FIELD_IDS[name] ?? name}-error`;
  const label = (name: string): string => copy.labels[name] ?? name;

  const summary = Object.keys(BUSINESS_FIELD_IDS).flatMap((name) => {
    const error = errorOf(name);
    const id = BUSINESS_FIELD_IDS[name];
    return error === undefined || id === undefined
      ? []
      : [{ id, text: error.summary }];
  });
  const refused = refusal[state.status] ?? null;
  const focusId =
    refused !== null
      ? "bz-refusal"
      : summary.length > 0
        ? "bz-error-summary"
        : undefined;
  useFocusOn(focusId, state.attempt);

  return (
    <form
      className="bg-card grid gap-[24px] rounded-(--radius-photo) px-[18px] pt-[20px] pb-[24px] shadow-[inset_0_0_0_1px_var(--color-rule),var(--shadow-sm)] md:px-[34px] md:pt-[32px] md:pb-[34px]"
      action={formAction}
      noValidate
      id="enquiry"
      aria-labelledby="bz-form-heading"
      data-fo-business-form
      data-fo-business-state={state.status}
    >
      <h2
        className="font-display text-h2-s md:text-h2 m-0 leading-(--line-height-title) font-normal"
        id="bz-form-heading"
      >
        {copy.heading}
      </h2>
      {summary.length === 0 ? null : (
        <div
          aria-labelledby="bz-error-summary-title"
          autoFocus={refused === null}
          className="bg-card grid gap-[8px] rounded-(--radius-field) px-[20px] py-[18px] shadow-[inset_0_0_0_2px_var(--color-danger)] focus:outline-offset-[3px] focus:outline-(--focus-ring)"
          id="bz-error-summary"
          role="alert"
          tabIndex={-1}
          data-fo-business-error-summary
        >
          <h3
            className="font-display text-h3 text-ink m-0 leading-[1.25] font-normal"
            id="bz-error-summary-title"
          >
            {copy.errorSummary}
          </h3>
          <ul className="m-0 grid list-none gap-[4px] p-0">
            {summary.map((item) => (
              <li key={item.id}>
                <a
                  className="text-danger inline-flex min-h-(--target-min) items-center font-bold underline underline-offset-4"
                  href={`#${item.id}`}
                >
                  {item.text}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {refused === null ? null : (
        <div
          className="bg-blush text-ui text-ink m-0 grid gap-[6px] rounded-(--radius-field) px-[18px] py-[16px] leading-(--line-height-tight) focus:outline-offset-[3px] focus:outline-(--focus-ring)"
          id="bz-refusal"
          role="alert"
          tabIndex={-1}
          autoFocus
          data-fo-business-refusal={state.status}
        >
          {refused}
        </div>
      )}
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className={LEGEND}>{copy.company}</legend>
        <div className="grid grid-cols-1 gap-[20px] md:grid-cols-2">
          <div className={`${FIELD} md:col-span-2`}>
            <Label htmlFor="bz-company" text={label("companyName")} />
            <input
              className={INPUT}
              id="bz-company"
              name="companyName"
              autoComplete="organization"
              required
              maxLength={600}
              defaultValue={text("companyName")}
              aria-invalid={invalid("companyName")}
              aria-describedby={describe("companyName")}
            />
            {message("companyName") === undefined ? null : (
              <p className={ERROR} id="bz-company-error">
                {message("companyName")}
              </p>
            )}
          </div>
          <div className={FIELD}>
            <Label htmlFor="bz-name" text={label("contactName")} />
            <input
              className={INPUT}
              id="bz-name"
              name="contactName"
              autoComplete="name"
              required
              maxLength={600}
              defaultValue={text("contactName")}
              aria-invalid={invalid("contactName")}
              aria-describedby={describe("contactName")}
            />
            {message("contactName") === undefined ? null : (
              <p className={ERROR} id="bz-name-error">
                {message("contactName")}
              </p>
            )}
          </div>
          <div className={FIELD}>
            <Label htmlFor="bz-email" text={label("email")} />
            <input
              className={INPUT}
              id="bz-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              defaultValue={text("email")}
              aria-invalid={invalid("email")}
              aria-describedby={describe("email")}
            />
            {message("email") === undefined ? null : (
              <p className={ERROR} id="bz-email-error">
                {message("email")}
              </p>
            )}
          </div>
          <div className={FIELD}>
            <Label
              htmlFor="bz-phone"
              text={label("phone")}
              optional={copy.optional}
            />
            <input
              className={INPUT}
              id="bz-phone"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={20}
              defaultValue={text("phone")}
              aria-invalid={invalid("phone")}
              aria-describedby={describe("phone")}
            />
            {message("phone") === undefined ? null : (
              <p className={ERROR} id="bz-phone-error">
                {message("phone")}
              </p>
            )}
          </div>
          <div className={FIELD}>
            <Label htmlFor="bz-country" text={label("companyCountry")} />
            <select
              className={INPUT}
              id="bz-country"
              name="companyCountry"
              autoComplete="country"
              required
              defaultValue={text("companyCountry")}
              aria-invalid={invalid("companyCountry")}
              aria-describedby={describe("companyCountry")}
            >
              <option value="" disabled>
                {copy.chooseCountry}
              </option>
              {companyCountries.map((country) => (
                <option key={country.value} value={country.value}>
                  {country.label}
                </option>
              ))}
            </select>
            {message("companyCountry") === undefined ? null : (
              <p className={ERROR} id="bz-country-error">
                {message("companyCountry")}
              </p>
            )}
          </div>
        </div>
      </fieldset>
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className={LEGEND}>{copy.gifts}</legend>
        <div className="grid grid-cols-1 gap-[20px] md:grid-cols-2">
          <Choices
            name="destinations"
            legend={label("destinations")}
            options={destinations}
            multiple
            checked={list("destinations")}
            error={message("destinations")}
          />
          <Choices
            name="volumeBand"
            legend={label("volumeBand")}
            options={volumeBands}
            multiple={false}
            checked={[text("volumeBand")]}
            error={message("volumeBand")}
          />
          <Choices
            name="needs"
            legend={label("needs")}
            options={needs}
            multiple
            checked={list("needs")}
            error={message("needs")}
            optional={copy.optional}
          />
          <div className={FIELD}>
            <Label
              htmlFor="bz-date"
              text={label("firstDate")}
              optional={copy.optional}
            />
            <input
              className={INPUT}
              id="bz-date"
              name="firstDate"
              type="date"
              min={minDate}
              defaultValue={text("firstDate")}
              aria-invalid={invalid("firstDate")}
              aria-describedby={describe("firstDate")}
            />
            {message("firstDate") === undefined ? null : (
              <p className={ERROR} id="bz-date-error">
                {message("firstDate")}
              </p>
            )}
          </div>
          <div className={`${FIELD} md:col-span-2`}>
            <Label
              htmlFor="bz-message"
              text={label("message")}
              optional={copy.optional}
            />
            <textarea
              className={`${INPUT} min-h-[120px] py-[12px]`}
              id="bz-message"
              name="message"
              rows={4}
              maxLength={4000}
              defaultValue={text("message")}
              aria-invalid={invalid("message")}
              aria-describedby={describe("message")}
            />
            {message("message") === undefined ? null : (
              <p className={ERROR} id="bz-message-error">
                {message("message")}
              </p>
            )}
          </div>
        </div>
      </fieldset>
      {/* The honeypot (§2 "Abuse controls"): hidden from sight, assistive technology and the tab
          order; a filled value answers as success and writes nothing. */}
      <div className="hidden" aria-hidden="true">
        <label>
          {copy.honeypot}
          <input name="hp" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>
      {notice}
      {submit}
    </form>
  );
}
