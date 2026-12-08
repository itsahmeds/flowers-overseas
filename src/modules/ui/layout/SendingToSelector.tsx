/**
 * The header's "Sending to" selector (spec 004 §14 A-founder-2026-10-24a items 3 and 5, AC-88,
 * AC-93; TASK-384), drawn as `docs/design/wireframes/chrome-desktop.dc.html` frames 1, 2, 15, 16,
 * 18 and 19 (`.cm-seld`, `.cm-sel`) and `chrome-mobile.dc.html` frames 3 to 5 draw it.
 *
 * A native `<details>` in the `fo-mega` group: its `<summary>` reads `nav.sendingTo` with the URL's
 * country in context (server HTML, the sky ring) and `nav.sendingToChoose` elsewhere, in a box of
 * a fixed inline size whose text ends in an ellipsis, so the motion module's after-paint label for
 * a remembered country (`data-fo-selector-label`, `../shop/remembered-country.ts`) moves nothing.
 * Its panel is the chooser's form (`CountryPicker`, the `selector` skin) posting to the choice
 * route of this route's own `next`, so a change of country lands on the same page in the new
 * country (AC-88). No script is needed: the summary opens it, a button submits it.
 *
 * `placement="bar"` is the masthead's (from `md`): 232 px, its panel hanging 560 px wide from the
 * header's inline end. `placement="sheet"` is the phone Menu's first line: full width, its panel in
 * flow, referring to the bar's `<datalist>` so the document holds one list of countries.
 */
import type { ReactElement } from "react";

import { Icon } from "../icons/Icon.tsx";
import { PAGE_FRAME } from "../primitives/layout.tsx";
import {
  CountryPicker,
  type CountryPickerChoice,
} from "../shop/CountryPicker.tsx";

/** The selector as one route draws it, built by the catalogue's `headerSelectorModel()`. */
export interface HeaderSelectorModel {
  /** The URL's country with a shop (the menu's context), named in the page's locale; else none. */
  readonly country: CountryPickerChoice | null;
  /** The choice route of this route's `next`: `/api/choose/{locale}/{next}`. */
  readonly action: string;
  readonly chips: readonly CountryPickerChoice[];
  readonly datalist: readonly string[];
  /** Fields the choice carries on: the product page's own country as `from` (TASK-392). */
  readonly hidden: readonly { readonly name: string; readonly value: string }[];
}

/** The resolved strings the selector prints. */
export interface SelectorLabels {
  /** `nav.sendingTo` with the country, or `nav.sendingToChoose`. */
  readonly summary: string;
  readonly picker: string;
  readonly search: string;
  readonly submit: string;
  readonly remember: string;
}

/** The one `<datalist>` both copies of the form name (the hubs' and the home's is `fo-countries`). */
export const SELECTOR_LIST_ID = "fo-selector-countries";

/** `.cm-sel`: the pill, its pin and its chevron; in context the sky ring (`.cm-sel.ctx`). */
const SUMMARY =
  "bg-card text-ink inline-flex min-h-(--target-min) w-full cursor-pointer list-none items-center gap-[8px] rounded-full ps-[14px] pe-[12px] text-sm whitespace-nowrap select-none [&::-webkit-details-marker]:hidden after:size-[6px] after:flex-none after:-translate-y-[2px] after:rotate-45 after:border-e-[1.5px] after:border-b-[1.5px] after:border-ink-2 after:content-[''] group-open/sel:shadow-[inset_0_0_0_1.5px_var(--color-ink)]";

export function SendingToSelector({
  model,
  labels,
  placement,
}: {
  readonly model: HeaderSelectorModel;
  readonly labels: SelectorLabels;
  readonly placement: "bar" | "sheet";
}): ReactElement {
  const bar = placement === "bar";
  const picker = (
    <CountryPicker
      action={model.action}
      variant="selector"
      idPrefix={bar ? "sel" : "msel"}
      label={labels.picker}
      searchLabel={labels.search}
      submitLabel={labels.submit}
      rememberLine={labels.remember}
      chips={model.chips}
      current={model.country?.code}
      datalist={bar ? model.datalist : []}
      listId={SELECTOR_LIST_ID}
      hidden={model.hidden}
    />
  );
  return (
    <details
      className={`group/sel static ${bar ? "w-[232px]" : "my-[6px]"}`}
      data-fo-selector={placement}
      name="fo-mega"
    >
      <summary
        className={`${SUMMARY} ${model.country === null ? "shadow-[inset_0_0_0_1px_var(--color-rule)]" : "shadow-[inset_0_0_0_1.5px_var(--color-sky)]"}`}
      >
        <Icon
          name="pin"
          size={18}
          strokeWidth={1.8}
          className="text-sky flex-none"
        />
        <span className="flex-1 truncate" data-fo-selector-label="">
          {labels.summary}
        </span>
      </summary>
      {bar ? (
        <div className="pointer-events-none absolute start-0 end-0 top-full -mt-[8px]">
          <div className={`flex justify-end ${PAGE_FRAME}`}>
            <div className="pointer-events-auto w-[560px] max-w-full shadow-md">
              {picker}
            </div>
          </div>
        </div>
      ) : (
        <div className="pt-[12px] pb-[4px]">{picker}</div>
      )}
    </details>
  );
}
