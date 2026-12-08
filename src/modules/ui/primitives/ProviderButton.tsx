/**
 * `ProviderButton` and `TextDivider` (`docs/design/system/components.dc.html`, group "Sign-in
 * providers and express checkout"; spec 018 §14 A-founder-2026-10-25a S.1, S.8; TASK-415).
 *
 * "Continue with Google" and "Continue with Apple": a native `<button type="submit">` (the caller
 * puts it in a `<form method="post">`), the same size and weight for both, a pill at least 44 px
 * tall. Primary (54 px, full width; the account page) and secondary (44 px; checkout, TASK-420).
 * Each provider's mark is inline SVG in our HTML, `aria-hidden`, so the accessible name is
 * exactly the visible label; no provider script or image request is ever made.
 *
 * Colours (design gap G2): the marks keep their owners' artwork colours as SVG presentation
 * attributes, the one place they appear. The button's edge and label use our nearest tokens
 * (`logo-ink` for the near-black, `field-edge` for Google's grey edge), so no colour literal enters
 * a class or a style (`fo/no-raw-color`).
 */
import type { ReactElement } from "react";

export type ProviderButtonProvider = "google" | "apple";
export type ProviderButtonSize = "primary" | "secondary";

const BASE =
  "flex w-full items-center justify-center rounded-full bg-card font-body font-bold leading-[1.2] tracking-[0.005em] whitespace-nowrap text-logo-ink no-underline cursor-pointer hover:bg-paper-2 active:bg-paper-3 focus-visible:outline-[2.5px] focus-visible:outline-offset-[3px] focus-visible:outline-solid focus-visible:outline-focus";

const SIZES: Readonly<Record<ProviderButtonSize, string>> = {
  primary: "min-h-(--control-md) gap-[12px] px-[24px] text-[17px]",
  secondary: "min-h-(--control-sm) gap-[10px] px-[16px] text-ui",
};

const EDGES: Readonly<Record<ProviderButtonProvider, string>> = {
  google: "shadow-[inset_0_0_0_1px_var(--color-field-edge)]",
  apple: "shadow-[inset_0_0_0_1px_var(--color-logo-ink)]",
};

/** Each mark's box at the button's two sizes. */
const MARK_BOX: Readonly<
  Record<ProviderButtonProvider, Readonly<Record<ProviderButtonSize, string>>>
> = {
  google: { primary: "size-[20px]", secondary: "size-[18px]" },
  apple: {
    primary: "h-[20px] w-[16px] -mt-[3px]",
    secondary: "h-[18px] w-[14px] -mt-[3px]",
  },
};

/** Google's four-colour "G", Google's own artwork. */
function GoogleMark({ className }: { className: string }): ReactElement {
  return (
    <svg
      aria-hidden="true"
      className={`${className} flex-none`}
      focusable="false"
      viewBox="0 0 48 48"
    >
      <path
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
        fill="#EA4335"
      />
      <path
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
        fill="#4285F4"
      />
      <path
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
        fill="#FBBC05"
      />
      <path
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
        fill="#34A853"
      />
    </svg>
  );
}

/** Apple's logo, in the label's colour. */
function AppleMark({ className }: { className: string }): ReactElement {
  return (
    <svg
      aria-hidden="true"
      className={`${className} flex-none fill-current`}
      focusable="false"
      viewBox="0 0 384 512"
    >
      <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z" />
    </svg>
  );
}

/**
 * A provider's mark alone, `aria-hidden`, in the box the caller gives (the account's "How you
 * sign in" rows and the relay card; spec 018 S.3 item 9, S.4; TASK-416).
 */
export function ProviderMark({
  provider,
  className,
}: {
  readonly provider: ProviderButtonProvider;
  readonly className: string;
}): ReactElement {
  return provider === "google" ? (
    <GoogleMark className={className} />
  ) : (
    <AppleMark className={className} />
  );
}

export function ProviderButton({
  provider,
  label,
  size = "primary",
}: {
  readonly provider: ProviderButtonProvider;
  /** The translated label ("Continue with Google"); also the accessible name. */
  readonly label: string;
  readonly size?: ProviderButtonSize;
}): ReactElement {
  return (
    <button
      className={`${BASE} ${SIZES[size]} ${EDGES[provider]}`}
      data-fo-provider={provider}
      type="submit"
    >
      <ProviderMark className={MARK_BOX[provider][size]} provider={provider} />
      <span>{label}</span>
    </button>
  );
}

/** `.sso-or`: a word between two hairlines, in the reading direction. */
export function TextDivider({
  children,
}: {
  readonly children: string;
}): ReactElement {
  return (
    <p className="text-ink-2 before:bg-rule after:bg-rule m-0 flex items-center gap-[14px] text-sm before:h-px before:flex-1 before:content-[''] after:h-px after:flex-1 after:content-['']">
      {children}
    </p>
  );
}
