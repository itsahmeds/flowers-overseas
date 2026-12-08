/**
 * QA-29 of `docs/audits/qa-2026-12-08.md` (TASK-536): the florist's decline page,
 * `/vendor/orders/{id}/decline`, had no `<h1>`; its title, "Why are you declining?", was only the
 * reasons' `<legend>`. The decline step now renders that legend as the page's one `<h1>`, inside the
 * legend, so the fieldset keeps its accessible name.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DeclineReasons, DeclineStep } from "../../src/modules/partners";

const OPTIONS = [
  { value: "capacity", label: "Too many orders" },
  { value: "other", label: "Another reason" },
] as const;

describe("QA-29: the decline page has one h1", () => {
  it("the decline step's legend is the page's h1", () => {
    const html = renderToStaticMarkup(
      <DeclineStep
        backHref="/vendor/orders/a1"
        backLabel="Amber Hour"
        legend="Why are you declining?"
        options={OPTIONS}
      />,
    );
    expect(html.match(/<h1\b/gu)).toHaveLength(1);
    expect(html).toContain("<legend");
    expect(html).toMatch(
      /<legend[^>]*><h1>Why are you declining\?<\/h1><\/legend>/u,
    );
  });

  it("the reasons alone, elsewhere, keep a plain legend", () => {
    const html = renderToStaticMarkup(
      <DeclineReasons legend="Why are you declining?" options={OPTIONS} />,
    );
    expect(html).not.toContain("<h1");
    expect(html).toMatch(/<legend[^>]*>Why are you declining\?<\/legend>/u);
  });
});
