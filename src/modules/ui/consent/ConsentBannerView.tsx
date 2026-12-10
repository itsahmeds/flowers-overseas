"use client";

/**
 * The consent sheet's markup (spec 004 §5.3, §8, AC-17, AC-20; TASK-051).
 *
 * Split from the island for the reason `LocaleSuggestionBannerView` was: no effect, no storage, no
 * `document`, so every state is rendered and asserted with `react-dom/server` in
 * `tests/unit/consent-islands.test.tsx` instead of in a browser. Every string arrives as a prop
 * (§13 Q13 option (b)) — this file imports no translator and therefore adds no message payload to
 * the client bundle (§14 A1).
 *
 * ## The three decisions this markup makes
 *
 * **Non-modal, and not a dialog.** `role="region"` with `aria-live="polite"`, exactly like the
 * language-suggestion banner: it traps no focus, moves no focus on appearance, dims nothing and
 * blocks nothing (AC-17, WCAG 1.4.13/2.2.2). `docs/design/flows/consent-and-locale.dc.html`
 * sketches a dimmed page with a focus trap, and its own note says the consent sheet is "not yet
 * specified — see docs/design/README.md"; where the artboard and the spec differ, the spec is the
 * contract, and §5.3/AC-17/§8 say "non-modal", "does not steal focus", "blocks no content" and "no
 * cookie wall" three times over. Recorded in the PR body rather than silently resolved.
 *
 * **Equal weight, measured rather than asserted.** The three controls are one component —
 * `Control` below — rendered from the single `CONTROL` class list inside a three-column grid of
 * equal tracks, so their rendered width, font size, weight and colour pair are *identical by
 * construction* and AC-20's computed-style assertion has nothing to catch. The accent green is
 * deliberately unused here: it is the finder's `Continue` colour, and an accented "Accept" beside
 * two ink-on-paper alternatives is the exact dark pattern §8 forbids. Order follows the
 * artboard — refuse, choose, accept — so the cheapest click is never the one that consents.
 *
 * **That one component is written here rather than borrowed from `Button`.** `Button` is a
 * Server-Component primitive with no `onClick`, five variants and a class-computation pass, and
 * pulling it into a client island cost 900 B Brotli of §14 A1's headroom for four variants
 * nothing here uses. `Control` below is the canvas's `.btn.secondary` as one constant string, so
 * the three sheet controls still come from **one** component with **one** class list — which is
 * the property AC-20 needs — at the price of a duplicated skin that
 * `tests/unit/consent-islands.test.tsx` pins against `Button`'s.
 *
 * **Overlay, never reflow.** The wrapper is `fixed`, so the sheet cannot move a painted pixel: the
 * CLS delta is 0 (AC-17). `layer-overlay` is the named z-scale step above `--layer-banner`, which
 * is what paints it over the language suggestion (AC-13) and the sticky header.
 */
import type { ReactElement, ReactNode, Ref } from "react";

import type { ConsentStrings } from "./consentTypes";

/**
 * The attribute the sheet carries, with its state as the value (`shown`, `settings`, `saved`) —
 * the selector the e2e, a11y and visual suites use, so no test ever selects on copy. Written as a
 * constant here and as literal `data-fo-consent*` props below, the way `SiteFooter` writes
 * `data-fo-consent-reopen`: one place to read, and JSX that greps.
 */
export const CONSENT_SHEET_ATTRIBUTE = "data-fo-consent";
/** `data-fo-consent-action="accept|reject|settings|save|close"` names each control. */
export const CONSENT_ACTION_ATTRIBUTE = "data-fo-consent-action";

/**
 * Bottom sheet on mobile, inline card at the inline start on desktop (the artboard's two forms).
 * Logical properties only — `start`/`end`, never `left`/`right` (`fo/no-physical-css`), so the
 * card sits on the correct side of an RTL document with no extra rule.
 *
 * **Sized by its answers, never under 34 rem** (TASK-642, finding DE-1). From `sm` the card is
 * shrink-to-fit (`fixed`, one inline edge `auto`), and every panel child but the answers' row
 * carries `contain-inline-size` (`TEXT`), so the card is exactly as wide as three equal tracks of
 * its widest label need, with `sm:min-w-[34rem]` keeping the boards' 34 rem card wherever that is
 * enough. English is enough; German "Alle akzeptieren" and Polish "Zaakceptuj wszystkie" are not,
 * so their card grows instead of the label wrapping inside its pill. The viewport still bounds
 * it: past the margins the tracks shrink and a label wraps rather than overflow (WCAG 1.4.10).
 */
const SHEET =
  "layer-overlay fixed start-0 end-0 bottom-0 sm:end-auto sm:m-lg sm:min-w-[34rem]";
/**
 * Every panel child but the answers' row: its own content gives the card no width (`contain:
 * inline-size`), so the row alone sizes it (`SHEET`) and this text fills whatever width that is.
 */
const TEXT = "contain-inline-size";
/** The gallery's in-flow variant of `SHEET`: same surface, no viewport anchoring. */
const INLINE_SHEET = "relative max-w-[34rem]";
/**
 * The surface. `max-h-[85dvh] overflow-y-auto` is not decoration: with eleven register rows open,
 * the panel is taller than a 390x844 phone, and a `fixed` sheet anchored to the bottom pushes its
 * own top off the screen where nothing can scroll it back (WCAG 1.4.10 Reflow). Capping it and
 * scrolling *inside* the sheet keeps every row and every control reachable at 320 px and at 200%
 * text; `overscroll-contain` stops that scroll from running on to the page behind it.
 */
const PANEL =
  "bg-surface border-border-strong text-ink max-h-[85dvh] overflow-y-auto overscroll-contain border-t p-md shadow-md sm:rounded-sm sm:border";

/**
 * `Button`'s `secondary` skin (components sheet v2: the 1.5 px ink outline pill, Alegreya Sans
 * 700, 54 px tall — 44 px at `sm`), written once, on a **paper fill** rather than transparent: the
 * sheet is itself paper, so the look is the sheet's, and AC-20's computed-style contrast reads a
 * real ink-on-paper pair (16.1:1) instead of ink on `transparent`. Identical for all three sheet controls, which is
 * what makes AC-20's computed-style assertion pass by construction; `tests/unit/consent-islands`
 * pins it to `Button` class for class.
 */
const CONTROL =
  "inline-flex min-h-(--control-md) w-full cursor-pointer items-center justify-center gap-[10px] rounded-full bg-surface px-[28px] text-body-s font-bold leading-[1.1] text-ink shadow-[inset_0_0_0_1.5px_var(--color-ink)] transition-transform motion-fast ease-standard select-none hover:bg-surface-raised active:bg-surface-muted motion-safe:active:scale-[0.98]";
/** The `saved` state's dismiss control: the same skin, one step smaller, not full width. */
export const CONSENT_CONTROL_SM =
  "inline-flex min-h-(--control-sm) cursor-pointer items-center justify-center gap-[10px] rounded-full bg-surface px-[20px] text-ui font-bold leading-[1.1] text-ink shadow-[inset_0_0_0_1.5px_var(--color-ink)] transition-transform motion-fast ease-standard select-none hover:bg-surface-raised active:bg-surface-muted motion-safe:active:scale-[0.98]";

interface ControlProps {
  readonly action: string;
  readonly label: string;
  readonly onClick: () => void;
  readonly small?: boolean | undefined;
  readonly controlRef?: Ref<HTMLButtonElement> | undefined;
}

function Control({
  action,
  label,
  onClick,
  small = false,
  controlRef,
}: ControlProps): ReactElement {
  return (
    <button
      className={small ? CONSENT_CONTROL_SM : CONTROL}
      data-fo-consent-action={action}
      onClick={onClick}
      ref={controlRef}
      type="button"
    >
      {label}
    </button>
  );
}

export interface ConsentSheetProps {
  readonly state: "shown" | "settings" | "saved";
  readonly labelledBy: string;
  readonly children: ReactNode;
  readonly sheetRef?: Ref<HTMLDivElement> | undefined;
  /**
   * Gallery only (`/dev/components`): render in flow instead of fixed to the viewport, so seven
   * states can be photographed in one document instead of stacking on top of each other. The
   * same escape hatch, with the same "nothing outside the gallery may pass it" rule, as
   * `Button`'s `forceState`.
   */
  readonly inline?: boolean | undefined;
}

/** The positioned surface every state shares, so all three paint in the same place. */
export function ConsentSheet({
  state,
  labelledBy,
  children,
  sheetRef,
  inline = false,
}: ConsentSheetProps): ReactElement {
  return (
    <div
      className={inline ? INLINE_SHEET : SHEET}
      // The viewport-anchored form only: `globals.css` stands it on the phone's sticky action bar
      // while one is on the page (spec 004 AC-48; TASK-195).
      {...(inline ? {} : { "data-fo-consent-sheet": "fixed" })}
      ref={sheetRef}
    >
      <section
        aria-labelledby={labelledBy}
        aria-live="polite"
        className={PANEL}
        role="region"
        data-fo-consent={state}
      >
        {children}
      </section>
    </div>
  );
}

/**
 * The body copy, split into its authored paragraphs on the blank line in the catalogue value
 * (TASK-056; AC-24's LCP assertion).
 *
 * Measured, not styled by taste. The sheet is an `ssr: false` island, so everything it paints
 * appears **after** hydration — 2.36 s of render delay on Lighthouse's throttled mobile profile.
 * As one 187-character block the body measured 20 748 px² against the hero `H1`'s 16 461 px², so
 * it was the page's *largest* contentful paint and `/de` reported LCP 2.66–2.82 s against a
 * 2 000 ms budget, while the page's own main content — the `H1` — had been on screen since FCP
 * (1.06 s). Two paragraphs are two text blocks (≈11.5 KB px² and ≈9.2 KB px²), so the LCP element
 * is the heading again and the number describes when the main content appeared instead of when a
 * compliance overlay did.
 *
 * What this does **not** do is make the sheet itself paint sooner; only server-rendering it would,
 * and AC-17/§5.4 require the opposite (no consent markup in the cached document). That is recorded
 * as an open decision on TASK-056 rather than taken here. `tests/e2e/lcp.spec.ts` is the guard: it
 * fails if any text block in the sheet grows past the heading again — which a real German or
 * Polish translation of this copy could do.
 *
 * The separator is a blank line in the message value, so a translator controls the break in their
 * own language and no code guesses at sentence boundaries.
 */
export function bodyParagraphs(body: string): string[] {
  return body
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== "");
}

export interface ConsentBannerViewProps {
  readonly strings: ConsentStrings;
  /** The `id` of the headline, so the region is named by what a reader sees. */
  readonly headlineId: string;
  readonly onAccept: () => void;
  readonly onReject: () => void;
  readonly onOpenSettings: () => void;
  readonly settingsRef?: Ref<HTMLButtonElement> | undefined;
  readonly sheetRef?: Ref<HTMLDivElement> | undefined;
  /** Gallery only: see `ConsentSheetProps`. */
  readonly inline?: boolean | undefined;
  /** The lazily imported settings panel, or nothing when it is closed. */
  readonly children?: ReactNode | undefined;
}

export function ConsentBannerView({
  strings,
  headlineId,
  onAccept,
  onReject,
  onOpenSettings,
  settingsRef,
  sheetRef,
  inline,
  children,
}: ConsentBannerViewProps): ReactElement {
  return (
    <ConsentSheet
      inline={inline}
      labelledBy={headlineId}
      sheetRef={sheetRef}
      state={children === undefined ? "shown" : "settings"}
    >
      <h2
        className={`text-ink-subtle text-xs font-medium tracking-[0.14em] uppercase ${TEXT}`}
        id={headlineId}
      >
        {strings.headline}
      </h2>
      {bodyParagraphs(strings.body).map((paragraph) => (
        <p
          className={`text-ink-muted mt-sm max-w-prose text-sm ${TEXT}`}
          key={paragraph}
        >
          {paragraph}
        </p>
      ))}
      {children === undefined ? null : <div className={TEXT}>{children}</div>}
      {/* Three equal tracks, three full-width buttons of one variant: equal rendered width, font
          size, weight and contrast, by construction (AC-20). Sizing the card for its content, the
          browser gives each `1fr` track the widest label's width, so the three stay equal and
          each label stays on one line (`SHEET`; TASK-642). `minmax(0,1fr)` rather than `1fr`, so
          a viewport too narrow for that wraps a label inside its track instead of widening it
          (§7). Three columns from `md`: between `sm` and `md` a Polish row of three does not fit
          beside the margins, so the answers stack there as on the phone, one full-width pill
          each. */}
      <div className="mt-md gap-sm grid grid-cols-1 md:grid-cols-[repeat(3,minmax(0,1fr))]">
        <Control action="reject" label={strings.reject} onClick={onReject} />
        <Control
          action="settings"
          controlRef={settingsRef}
          label={strings.settings}
          onClick={onOpenSettings}
        />
        <Control action="accept" label={strings.accept} onClick={onAccept} />
      </div>
    </ConsentSheet>
  );
}

export interface ConsentSavedViewProps {
  readonly strings: ConsentStrings;
  readonly headlineId: string;
  readonly onClose: () => void;
  readonly sheetRef?: Ref<HTMLDivElement> | undefined;
  /** Gallery only: see `ConsentSheetProps`. */
  readonly inline?: boolean | undefined;
}

/**
 * The `saved` state of §5.3: one confirmation line and a control that removes it. It carries the
 * live region's `role="status"` through the shared `ConsentSheet` (`aria-live="polite"`), so the
 * decision is announced without stealing the reading position, and it is dismissible, so nothing
 * of the page stays covered (WCAG 1.4.13). No timer dismisses it: a message that disappears on
 * its own is one a slow reader never read.
 */
export function ConsentSavedView({
  strings,
  headlineId,
  onClose,
  sheetRef,
  inline,
}: ConsentSavedViewProps): ReactElement {
  return (
    <ConsentSheet
      inline={inline}
      labelledBy={headlineId}
      sheetRef={sheetRef}
      state="saved"
    >
      <p className={`text-ink text-sm ${TEXT}`} id={headlineId}>
        {strings.saved}
      </p>
      <div className="mt-md">
        <Control action="close" label={strings.close} onClick={onClose} small />
      </div>
    </ConsentSheet>
  );
}
