/**
 * The country picker's search field carries its classes as separate tokens (TASK-616; the
 * TASK-604 carry-forward on `CountryPicker.tsx`). `fo-country-field-phone` (the 44 px phone half,
 * `globals.css`) belongs to the home, flat and selector variants, beside the `placeholder:` colour;
 * a missing space joined the two into one unknown class, so neither applied on those three.
 * Red with the two classes joined.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  CountryPicker,
  type CountryPickerProps,
} from "../../src/modules/ui/shop/CountryPicker.tsx";

const VARIANTS: readonly CountryPickerProps["variant"][] = [
  "page",
  "home",
  "flat",
  "selector",
];

function fieldClasses(variant: CountryPickerProps["variant"]): string[] {
  const html = renderToStaticMarkup(
    <CountryPicker
      action="/en/choose-country"
      variant={variant}
      label="Where should the flowers go?"
      searchLabel="Type a country"
      submitLabel="Show prices"
      rememberLine="We will remember this country on this device."
      chips={[{ code: "pl", name: "Poland" }]}
      datalist={["Poland"]}
      idPrefix={`picker-${variant}`}
    />,
  );
  const input = /<input[^>]*type="search"[^>]*>/u.exec(html)?.[0] ?? "";
  const classes = /class="([^"]*)"/u.exec(input)?.[1] ?? "";
  // The class sorter owns the order; the set is the subject.
  return classes.split(" ").sort();
}

describe("CountryPicker's field classes (TASK-616)", () => {
  it.each(VARIANTS)("%s: one token per class", (variant) => {
    expect(fieldClasses(variant)).toStrictEqual(
      (variant === "page"
        ? ["fo-country-field", "placeholder:text-ink-3"]
        : [
            "fo-country-field",
            "placeholder:text-ink-3",
            "fo-country-field-phone",
          ]
      ).sort(),
    );
  });
});
