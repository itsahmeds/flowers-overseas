/**
 * The waitlist's opt-in form on the not-live page (spec 004 §14 A-founder-2026-10-24a item 3 "The
 * waitlist", AC-86; `docs/design/wireframes/destination-not-live-desktop.dc.html` and `-mobile`
 * `.cm-mini`; TASK-395).
 *
 * A plain POST to the waitlist route (`/api/waitlist/{locale}/join/{next}`), working with
 * JavaScript off: an email field, one **unticked** checkbox whose label is the consent
 * sentence with the privacy link, and "Tell me". Nothing is pre-ticked and the server never ticks
 * it (no `checked` prop exists). The country travels as a hidden field; the server reads it again.
 * A refusal draws the error box above the field (`role="alert"`), marks the field it concerns
 * `aria-invalid`, links it by `aria-describedby`, and moves focus to the box (or the field).
 *
 * Server-rendered, zero client JavaScript of its own; every string arrives resolved.
 */
import type { ReactElement } from "react";

import { FIELD_LABEL, INPUT } from "../checkout/styles";
import { PILL_ACCENT } from "../primitives/Button.tsx";

export interface WaitlistFormProps {
  /** The waitlist route's path for this page. */
  readonly action: string;
  /** The not-live country's code, lowercase. */
  readonly country: string;
  /** `footer.reminders.emailLabel`. */
  readonly emailLabel: string;
  /** `waitlist.consent` with the country. */
  readonly consent: string;
  /** `footer.link.privacy` and the published privacy notice's path. */
  readonly privacy: { readonly label: string; readonly href: string };
  /** `waitlist.submit`. */
  readonly submitLabel: string;
  /** A refusal's resolved line and the field it concerns. */
  readonly error?:
    | { readonly line: string; readonly field: "consent" | "email" | "none" }
    | undefined;
}

/** `.cm-err`: the board's error box. */
export const WAITLIST_ERROR_BOX =
  "rounded-field border-danger bg-blush text-ink grid gap-[6px] border-s-[4px] border-solid px-[16px] py-[14px] text-sm";

/** `.cm-ok`: the board's done box. */
export const WAITLIST_OK_BOX =
  "rounded-field border-stem bg-leaf-wash text-ink text-ui grid gap-[6px] border-s-[4px] border-solid px-[18px] py-[16px]";

/** `.cm-check .cm-box`: the native box, ticked in the selected colour. */
const CHECKBOX =
  "bg-card checked:bg-selected focus-visible:outline-focus m-0 mt-[1px] size-[22px] flex-none cursor-pointer appearance-none rounded-md shadow-[inset_0_0_0_1.5px_var(--color-field-edge)] checked:bg-[url('data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20viewBox=%220%200%2024%2024%22%20fill=%22none%22%20stroke=%22white%22%20stroke-width=%223%22%20stroke-linecap=%22round%22%20stroke-linejoin=%22round%22%3E%3Cpath%20d=%22M5%2012l5%205L19%207%22/%3E%3C/svg%3E')] checked:bg-[length:16px_16px] checked:bg-center checked:bg-no-repeat checked:shadow-none focus-visible:outline-[2.5px] focus-visible:outline-offset-[3px] focus-visible:outline-solid aria-[invalid=true]:shadow-[inset_0_0_0_1.5px_var(--color-danger)]";

/** `.cm-pbtn`: the pill submit, the picker's accent pill. */
const SUBMIT = `inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-[8px] rounded-full px-[24px] text-ui font-bold whitespace-nowrap ${PILL_ACCENT} bg-accent text-on-accent`;

export function WaitlistForm({
  action,
  country,
  emailLabel,
  consent,
  privacy,
  submitLabel,
  error,
}: WaitlistFormProps): ReactElement {
  const errorId = "wl-error";
  const consentInvalid = error?.field === "consent";
  const emailInvalid = error?.field === "email";
  return (
    <form
      action={action}
      method="post"
      className="grid max-w-[520px] gap-[12px]"
      data-fo-waitlist=""
    >
      {error === undefined ? null : (
        <div
          role="alert"
          id={errorId}
          className={WAITLIST_ERROR_BOX}
          data-fo-waitlist-error={error.field}
        >
          <b>{error.line}</b>
        </div>
      )}
      <input type="hidden" name="country" value={country} />
      <div>
        <label className={`${FIELD_LABEL} mb-[4px] block`} htmlFor="wl-email">
          {emailLabel}
        </label>
        <input
          id="wl-email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          maxLength={320}
          className={INPUT}
          {...(emailInvalid
            ? {
                "aria-invalid": true,
                "aria-describedby": errorId,
                autoFocus: true,
              }
            : {})}
        />
      </div>
      <div className="text-ink flex items-start gap-[12px] text-sm leading-[1.45]">
        <input
          id="wl-consent"
          name="consent"
          type="checkbox"
          value="yes"
          className={CHECKBOX}
          {...(consentInvalid
            ? {
                "aria-invalid": true,
                "aria-describedby": errorId,
                autoFocus: true,
              }
            : {})}
        />
        <span>
          <label className="cursor-pointer" htmlFor="wl-consent">
            {consent}
          </label>{" "}
          <a className="link-inline" href={privacy.href}>
            {privacy.label}
          </a>
        </span>
      </div>
      <div>
        <button type="submit" className={SUBMIT} data-fo-pending="">
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
