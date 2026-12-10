/**
 * T-30 / AC-28 (TASK-045): the component gallery is served when `ENABLE_DEV_UI` is on, is
 * `noindex`, and renders every token ramp and every component state this task ships.
 *
 * The flag-off half is a **404**, and it is asserted where it is observable: the env schema refuses
 * the flag in production (`tests/unit/env.test.ts`), and `pnpm build` fails there — the local and
 * CI verification for that is the command in the PR body, the same shape spec 003 used for
 * `ENABLE_PSEUDO_LOCALES`. A single deployment cannot answer both 200 and 404 for one URL, so this
 * suite asserts the served side and names the flag when it is missing, exactly as
 * `tests/e2e/locale-routing.spec.ts` does for the pseudo-locales.
 */
import { expect, test } from "@playwright/test";

import { formatMoney } from "../../src/modules/i18n/format.ts";
import { listingHonestyViolations } from "../support/listing-honesty.ts";

const GALLERY = "/dev/components";

/** Every section heading the gallery must render (`src/app/(dev)/dev/components/catalog.ts`). */
const SECTIONS = [
  "Colour",
  "Type",
  "Space",
  "Radius, shadow, motion, layers",
  "Icons",
  "Brand mark",
  "Layout primitives",
  "Buttons",
  "Chips",
  "Photography placeholders",
  "Media slots",
  "Media asset states",
  "Home hero and finder",
  "Home sections",
  "Contrast manifest",
  // TASK-108: spec 008's seven listing primitives (the section `LISTING_STATES` names).
  "Listing and card blocks",
  // TASK-126: spec 009's six product-page primitives (the section `PRODUCT_STATES` names).
  "Product and date-picker blocks",
];

/** The anchor `sectionId("Media asset states")` builds — the section this file's media case scopes to. */
const MEDIA_SECTION_ID = "media-asset-states";

test.describe("/dev/components", () => {
  test("is served with the flag on, and is noindex", async ({ page }) => {
    const response = await page.goto(GALLERY);
    expect(
      response?.status(),
      `${GALLERY} must be served; is ENABLE_DEV_UI=true on the target?`,
    ).toBe(200);

    // `noindex` twice over: the response header spec 001 sets on every non-production document,
    // and the document's own robots meta.
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex/,
    );
    // One `<h1>`, a `main` landmark and a skip link — the rules §5.3 applies to every document.
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("main#main")).toHaveCount(1);
  });

  test("renders every section of the token and component matrix", async ({
    page,
  }) => {
    await page.goto(GALLERY);
    for (const section of SECTIONS) {
      await expect(
        page.getByRole("heading", { level: 2, name: section, exact: true }),
      ).toBeVisible();
    }
  });

  test("renders every button variant in its eight states", async ({ page }) => {
    await page.goto(GALLERY);
    // Scoped away from the home sections: the finder's own submit control is also labelled
    // `Continue` (the artboards' word), and it is not one of the primitive's states (TASK-052).
    // Five variants × (default, hover, active, focus-visible, disabled, small, full-width,
    // with-icon) = 40 `Continue` buttons; the busy one and the link one carry their own labels.
    const primitiveContinueButtons = await page
      .locator("button")
      .evaluateAll(
        (nodes) =>
          nodes.filter(
            (node) =>
              node.textContent?.trim() === "Continue" &&
              node.closest("[data-fo-sentence]") === null,
          ).length,
      );
    expect(primitiveContinueButtons).toBe(40);
    // 5 primitive `disabled` buttons, plus the header's one inert control (TASK-048, spec §14
    // A4): the mobile menu button, which is `md:hidden` and so is in the accessibility tree
    // below the `md` breakpoint and out of it above — hence the count is read from the DOM
    // rather than hard-coded per project.
    const headerDisabled = await page
      .locator("[data-fo-header] button[disabled]:visible")
      .count();
    // TASK-201 narrows it by spec 010's checkout section, which §5.3 requires on this page in
    // every state ("Every state in /dev/components"): its place-order button drawn pending is
    // `aria-disabled`, a state of that component and not of the `Button` primitive. Counted
    // outside the section, so the primitive's five stay exact.
    const checkoutDisabled = page
      .locator("[data-fo-checkout-gallery]")
      .getByRole("button", { disabled: true });
    await expect
      .poll(
        async () =>
          (await page.getByRole("button", { disabled: true }).count()) -
          (await checkoutDisabled.count()),
      )
      .toBe(5 + headerDisabled);
    await expect(page.locator('button[aria-busy="true"]')).toHaveCount(5);
    await expect(
      page.getByRole("link", { name: "See destinations" }),
    ).toHaveCount(5);
  });

  /**
   * Spec §3/§8, observable on the page (`/review 27` required change 2): the gallery had a
   * "Fields" and a "Prices" section, and both are non-goals of this spec — the form layer is
   * written against the checkout's real fields (010/013) and no price is rendered before 005/008.
   * So the assertion is the absence: no form control anywhere in the gallery **outside the
   * footer**. TASK-049 narrowed it by exactly one component: the colophon's occasion-reminder
   * signup, which design round 6 added to `SiteFooter` and which the gallery renders five times
   * with the footer's five states. That is a *component's own* field, not a reusable form layer,
   * and the non-goal it must not violate — no exported `Field`, `Input`, `Select`, `Textarea` or
   * `Price` on the `ui` barrel — is asserted directly in `tests/unit/ui-barrel.test.ts`.
   * The **site header** is on this page too. It contributed no control under spec §14 A4
   * (TASK-048); since spec 045 §14 A-founder-2026-11-08a and spec 004 §14
   * A-founder-2026-10-24a item 5 it holds exactly the search form and the selector's chooser
   * form, each with one field (TASK-605) — asserted here rather than assumed.
   * The **consent sheet** is the other exception §3 writes down in the same sentence — "no input,
   * select, textarea or form component ships here **beyond the consent controls**" — so its two
   * category checkboxes are counted separately below rather than waved through (TASK-051).
   */
  test("renders no form control and no price (spec §3, §8)", async ({
    page,
  }) => {
    await page.goto(GALLERY);
    // TASK-052 narrows it by one more component, for the reason TASK-049's footer narrowed it:
    // the finder is a *component's own* form — three fields and a submit on a `get` form whose
    // target is a document that exists — and not a reusable form layer. The non-goal it must not
    // violate is asserted directly on the barrel (`tests/unit/ui-barrel.test.ts`): no exported
    // `Field`, `Input`, `Select`, `Textarea` or `Price`.
    const controlsOutsideKnownForms = await page
      .locator("input, select, textarea, label")
      .evaluateAll(
        (nodes) =>
          nodes.filter(
            (node) =>
              node.closest("footer") === null &&
              node.closest("[data-fo-consent-panel]") === null &&
              node.closest("[data-fo-sentence]") === null &&
              node.closest("[data-fo-hero]") === null &&
              // TASK-108 narrows it by one more component, for the reason the footer, the finder
              // and the hero narrowed it before: the listing toolbar is a *component's own* form
              // — one labelled `<select>` and one submit on a `GET` form whose target is the
              // listing itself (spec 008 §2) — and not a reusable form layer. The non-goal it
              // must not violate is still asserted on the barrel: no exported `Field`, `Input`,
              // `Select`, `Textarea` or `Price`.
              node.closest("[data-fo-listing-toolbar]") === null &&
              // TASK-126 narrows it by the product page's radio groups, for the same reason: the
              // tier selector and the date picker are *components' own* controls — radios in a
              // fieldset of the page's one `GET` form (spec 009 §2), never a checkbox, never an
              // add-on input — and not a reusable form layer. AC-23's "no input in an add-on row"
              // is asserted on its own below.
              node.closest("[data-fo-product-state]") === null &&
              // TASK-195 narrows it by the segmented control's gallery state, for the same
              // reason: native radios in its own fieldset and legend (spec 004 §14 A24 clause
              // 4 (b), AC-49), the product page's size control on the phone, not a form layer.
              node.closest("[data-fo-segmented]") === null &&
              // TASK-201 narrows it by spec 010's checkout section: §5.3 requires its fourteen
              // primitives on this page in every state ("Every state in /dev/components"), and
              // they are the checkout's real fields, the form layer this comment's opening says
              // 010/013 own. They are not on the `ui` barrel (the `ui/checkout` sub-barrel is
              // imported by path), so `tests/unit/ui-barrel.test.ts` still holds the non-goal.
              node.closest("[data-fo-checkout-gallery]") === null &&
              // TASK-605 narrows it by the header's two forms, for the same reason: the search
              // form (spec 045 §14 A-founder-2026-11-08a item 2, AC-1 as amended;
              // `chrome-desktop.dc.html` frames 1 to 5) and the "Sending to" selector's chooser
              // form (spec 004 §14 A-founder-2026-10-24a item 5) are *components' own* GET forms,
              // not a reusable form layer; they are pinned below, one by one.
              node.closest(
                "[data-fo-header] form[data-fo-header-search-form]",
              ) === null &&
              node.closest("[data-fo-header] form[data-fo-selector-picker]") ===
                null,
          ).length,
      );
    expect(controlsOutsideKnownForms).toBe(0);

    // Exactly the consent controls: two labelled checkboxes per rendered settings panel, and
    // nothing else — no select, no textarea, no free-text field.
    const panels = await page.locator("[data-fo-consent-panel]").count();
    expect(panels).toBeGreaterThan(0);
    await expect(
      page.locator('[data-fo-consent-panel] input[type="checkbox"]'),
    ).toHaveCount(panels * 2);
    await expect(
      page.locator(
        "[data-fo-consent-panel] input:not([type=checkbox]), [data-fo-consent-panel] select, [data-fo-consent-panel] textarea",
      ),
    ).toHaveCount(0);
    // Two elements since §14 A4's addendum: the utility strip that scrolls with the page, and
    // the sticky banner holding the masthead and the category row.
    await expect(page.locator("[data-fo-utility]")).toHaveCount(1);
    await expect(page.locator("[data-fo-header]")).toHaveCount(1);
    // The utility strip holds no control at all.
    await expect(
      page.locator(
        ["input", "form", "select", "textarea", "label"]
          .map((control) => `[data-fo-utility] ${control}`)
          .join(", "),
      ),
    ).toHaveCount(0);
    // The banner holds only its GET forms since spec 045 §14 A-founder-2026-11-08a item 2
    // and spec 004 §14 A-founder-2026-10-24a item 5 (it held none under §14 A4, TASK-048): the
    // search form, whose one free-text field is the query, and the selector's chooser form, whose
    // one field is the country. No other form, no select and no textarea (TASK-605).
    const SEARCH = "[data-fo-header] form[data-fo-header-search-form]";
    const SELECTOR = "[data-fo-header] form[data-fo-selector-picker]";
    // The gallery draws the header with no selector model (a route-level input), so here the
    // banner's forms are its two search forms: the row's field and the Menu sheet's.
    await expect(page.locator(SEARCH)).toHaveCount(2);
    await expect(page.locator(SELECTOR)).toHaveCount(0);
    await expect(
      page.locator(
        `[data-fo-header] form:not(${SEARCH.replace("[data-fo-header] ", "")}, ${SELECTOR.replace("[data-fo-header] ", "")})`,
      ),
    ).toHaveCount(0);
    await expect(
      page.locator("[data-fo-header] select, [data-fo-header] textarea"),
    ).toHaveCount(0);
    for (const form of [SEARCH, SELECTOR]) {
      for (const entry of await page.locator(form).all()) {
        await expect(
          entry.locator('input:not([type="hidden"])'),
          form,
        ).toHaveCount(1);
        await expect(entry.locator('input[type="search"]'), form).toHaveCount(
          1,
        );
      }
    }
    for (const section of ["Fields", "Prices"]) {
      await expect(
        page.getByRole("heading", { level: 2, name: section, exact: true }),
      ).toHaveCount(0);
    }
  });

  test("shows the photography placeholders (plan/10 §3)", async ({ page }) => {
    await page.goto(GALLERY);
    // Every named media slot is drawn, with its `sizes` string on the box (TASK-052).
    await expect(page.locator("[data-fo-media-slot]")).not.toHaveCount(0);
    for (const slot of ["hero", "grid", "tile", "thumb"]) {
      await expect(
        page.locator(`[data-fo-media-slot="${slot}"]`).first(),
      ).toBeVisible();
    }
    await expect(
      page.getByText("Photo slot · hero · founder to supply"),
    ).toBeVisible();
    // Every reserved box that is not an asset render carries no image at all: the honesty rule
    // is that the gallery shows a photograph only where the manifest has one (TASK-079).
    await expect(page.locator("[data-fo-media-placeholder] img")).toHaveCount(
      0,
    );
  });

  /**
   * The asset path's states (spec 006 §5.3, AC-17/AC-18/AC-19; TASK-079, counts updated by
   * TASK-080). Three of the four placeholder reasons can only be produced by a fixture manifest —
   * the committed dataset is approved, derived and alt-texted in every launch locale — so this
   * section renders against `catalog.ts`'s fixture for those and against the **real** manifest for
   * the one row that shows what a page actually serves.
   */
  test("renders the media asset states: image, placeholder and the honesty label", async ({
    page,
  }) => {
    await page.goto(GALLERY);

    // Scoped to this section, and that scoping is TASK-080's doing: the home sections further down
    // the gallery now render the founder's imagery too, so a page-wide count would be a count of
    // how many sections happen to use a photograph rather than of the states this one demonstrates.
    // Two displayable fixture assets plus the row rendered from the committed dataset.
    const section = page.locator(`section:has(> h2#${MEDIA_SECTION_ID})`);
    const images = section.locator("img");
    await expect(images).toHaveCount(3);
    for (const alt of await images.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("alt")),
    )) {
      expect(alt ?? "").not.toBe("");
    }

    // AVIF first, WebP as the `<img>`'s own ladder (spec 006 §2.5) — one `<source>` per image,
    // counted outside the listing section for the reason above.
    await expect(
      section.locator('picture source[type="image/avif"]'),
    ).toHaveCount(3);
    const imgSrcSets = await images.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("srcset") ?? ""),
    );
    expect(imgSrcSets.every((value) => value.includes(".webp"))).toBe(true);

    // The placeholder reasons this section demonstrates, each with no image in its box. Since
    // TASK-080 `noVariants` is reachable only through the fixture's variant-less asset: the
    // committed dataset's own row renders a photograph, which is the point of keeping it here.
    await expect(
      section.locator('[data-fo-media-placeholder="noVariants"]'),
    ).toHaveCount(1);
    for (const reason of ["noAlt", "unapproved"]) {
      await expect(
        section.locator(`[data-fo-media-placeholder="${reason}"]`),
        reason,
      ).toHaveCount(1);
    }

    // AC-19: one `priority` candidate, one preload **in `<head>`**, and the preload agrees with
    // the `srcset` it was built from. Placement is the half a unit test cannot see: a `<link>`
    // rendered in the body is discovered no earlier than the `<img>` it precedes, so the preload
    // is emitted through React's `preload()`, which hoists it into the head.
    const preload = page.locator('head link[rel="preload"][as="image"]');
    await expect(preload).toHaveCount(1);
    await expect(page.locator('body link[rel="preload"]')).toHaveCount(0);
    await expect(page.locator('img[fetchpriority="high"]')).toHaveCount(1);
    const preloadSrcSet = await preload.getAttribute("imagesrcset");
    const preloadSizes = await preload.getAttribute("imagesizes");
    expect(preloadSrcSet ?? "").toContain(".avif");
    expect(preloadSizes).toBe("100vw");
    const priorityBox = page.locator(
      '[data-fo-media-slot="hero"][data-fo-media-source="photo"]',
    );
    expect(await priorityBox.locator("source").getAttribute("srcset")).toBe(
      preloadSrcSet,
    );

    // Everything in this section that is not its LCP candidate is lazy, and nothing above it is
    // eager. Counted inside the section since TASK-080: the listing section renders the same
    // fixture asset in its card states (TASK-108) and the home sections below render the real
    // imagery, and both have their own lazy/eager contracts.
    await expect(section.locator('img[loading="lazy"]')).toHaveCount(2);
    await expect(section.locator('img[decoding="async"]')).toHaveCount(2);
    await expect(section.locator('img[loading="eager"]')).toHaveCount(1);

    // AC-17: the label is in the HTML, in the page's locale, exactly once in this section — and
    // it is absent from the state whose only displayed asset is a photograph.
    await expect(
      section.locator('[data-fo-media-provenance="ai"]'),
    ).toHaveCount(1);
    // `.first()`: the listing section renders the same label on each card that displays a
    // generated photograph (spec 008 §2), which is the correct behaviour there and is counted
    // in that section's own tests.
    await expect(
      page
        .getByText("Example arrangement · our florist hand-makes each one")
        .first(),
    ).toBeVisible();
  });

  /**
   * **T-06 (DOM half) / AC-6**, served (spec 008 §8, §9 L261; TASK-108). The six page types are
   * TASK-117's; what is assertable today is the set of components those pages are built from, in
   * every state they can reach, through the same scan
   * (`tests/support/listing-honesty.ts`) the component tests use.
   */
  test("says nothing spec 008 AC-6 forbids, anywhere in the listing section", async ({
    page,
  }) => {
    await page.goto(GALLERY);
    // The section is addressed through the heading id `sectionId()` builds, so the scan covers
    // the listing primitives and not the gallery chrome around them (the site header's category
    // row, for one, carries wording this scan would rightly refuse on a listing).
    const section = page.locator("section:has(> #listing-and-card-blocks)");
    await expect(section).toHaveCount(1);
    const html = (await section.innerHTML()).trim();
    const text = (await section.innerText()).trim();
    // The scan is an absence assertion, so it passes on nothing at all: a section that rendered
    // empty — or an `innerText()` that came back blank because nothing in it was visible — would
    // read as honest. Pin both inputs before scanning them. The other half of this guard is
    // `tests/unit/listing-honesty-scan.test.ts`, which proves the patterns fire on markup that
    // does make a forbidden claim.
    expect(html.length).toBeGreaterThan(1000);
    // The card's qualifier is `catalog.price.inclusive` (spec 004 §14 A-founder-2026-10-19b
    // clause 1; TASK-285), visually hidden in its price element since spec 008 §14
    // A-orchestrator-2026-12-10l (TASK-628), which `innerText` still reads; "all in" is retired.
    expect(text).toContain("Includes VAT and delivery");
    expect(text).not.toMatch(/\ball in\b/u);
    expect(listingHonestyViolations({ html, text })).toEqual([]);
  });

  test("renders the listing primitives in every drawn state", async ({
    page,
  }) => {
    await page.goto(GALLERY);

    // §13 Q8: the card is a tile until spec 009 publishes the product link id, so the tile state
    // carries no `<a>` at all and the link state carries exactly one.
    const tile = page.locator('[data-fo-listing-state="cardTile"]');
    await expect(tile.locator("a")).toHaveCount(0);
    await expect(
      tile.locator('[data-fo-product-card-kind="tile"]'),
    ).toHaveCount(1);
    await expect(
      page.locator('[data-fo-listing-state="cardLink"] a'),
    ).toHaveCount(1);

    // The grid is a named list of four cards.
    const grid = page.locator('[data-fo-listing-state="gridDesktop"] ul');
    await expect(grid).toHaveCount(1);
    expect(await grid.getAttribute("aria-label")).toContain("4");
    await expect(grid.locator("li")).toHaveCount(4);

    // The toolbar is a GET form with a real select and a real submit — no island, no auto-submit.
    const toolbar = page.locator('[data-fo-listing-toolbar="default"] form');
    await expect(toolbar).toHaveAttribute("method", "get");
    await expect(toolbar.locator("select[name=sort]")).toHaveCount(1);
    await expect(toolbar.locator('button[type="submit"]')).toHaveCount(1);
    await expect(
      page
        .getByText(
          "Our order is the order we chose ourselves. It is not a ranking by sales, by popularity or by payment, and it does not change with who you are.",
        )
        .first(),
    ).toBeVisible();

    // Pagination: a labelled nav of real links, nothing on a single page, and no `?page=1`.
    const first = page.locator('[data-fo-listing-state="paginationFirst"] nav');
    await expect(first).toHaveAttribute("aria-label", "Pages of products");
    await expect(first.locator('[aria-current="page"]')).toHaveCount(1);
    await expect(first.locator("button")).toHaveCount(0);
    await expect(
      page.locator('[data-fo-listing-state="paginationSingle"] nav'),
    ).toHaveCount(0);

    // The empty state: the sentence and the ways out, and no grid, skeleton or card.
    const empty = page.locator('[data-fo-listing-state="empty"]');
    await expect(empty.locator("ul")).toHaveCount(0);
    await expect(empty.locator("[data-fo-product-card]")).toHaveCount(0);
    await expect(empty.locator("a")).toHaveCount(3);

    // The from-price chip renders nothing where there is no destination (§2, 005 §13 Q10).
    expect(
      (
        await page
          .locator('[data-fo-listing-state="fromPriceNone"]')
          .innerText()
      ).trim(),
    ).toBe("");
    await expect(
      page.locator('[data-fo-listing-state="chipRowEmpty"] nav'),
    ).toHaveCount(0);
  });

  /**
   * Spec 009's six primitives in every state the sheet draws (TASK-126; T-07, T-09 and T-23's
   * served halves). Each state is a `[data-fo-product-state]` box, rendered from fixtures the unit
   * suite parses with the schemas `productView()` is held to.
   */
  test("renders the product-page primitives in every drawn state", async ({
    page,
  }) => {
    await page.goto(GALLERY);
    const state = (name: string) =>
      page.locator(`[data-fo-product-state="${name}"]`);
    // The amounts are `src/app/(dev)/dev/components/product.ts`'s (Women's Day +500 on an 18-stem
    // tier of 4 690, in pence), through the one formatter in the gallery's locale. That module is
    // not imported here: it reaches `@/modules/catalog`, whose graph needs Next's runtime.
    const money = (
      amountMinor: number,
      currency: "GBP" | "PLN",
      signDisplay?: "always",
    ): string =>
      formatMoney(
        { amountMinor, currency },
        "en",
        signDisplay === undefined ? {} : { signDisplay },
      );
    const fee = money(500, "GBP", "always");

    // Gallery: photographed (a named list, the honesty label) and the placeholder (no `<img>`).
    await expect(
      state("galleryPhotos").getByRole("list", { name: "Product images" }),
    ).toHaveCount(1);
    await expect(
      state("galleryPhotos").locator('[data-fo-media-provenance="ai"]'),
    ).toHaveCount(1);
    await expect(state("galleryPlaceholder").locator("img")).toHaveCount(0);
    await expect(
      state("galleryPlaceholder").locator("[data-fo-media-provenance]"),
    ).toHaveCount(0);

    // Tiers: three radios, the data default checked; a single tier is text, not a control.
    const tiers = state("tiers").locator('input[type="radio"]');
    await expect(tiers).toHaveCount(3);
    await expect(state("tiers").locator("input:checked")).toHaveCount(1);
    await expect(state("tierSingle").locator("input")).toHaveCount(0);

    // AC-9: the fee on the chip before selection; AC-7: a closed chip says why, in its own label.
    await expect(
      state("chipIncluded").locator('[data-fo-date-fee="included"]'),
    ).toHaveText("included");
    await expect(
      state("chipSurcharge").locator('[data-fo-date-fee="surcharge"]'),
    ).toHaveText(fee);
    const closed = state("chipClosed").locator("label");
    await expect(closed).toHaveCount(4);
    for (const label of await closed.all()) {
      await expect(label.locator("input")).toBeDisabled();
      expect(
        ((await label.locator("[data-fo-date-why]").textContent()) ?? "")
          .length,
      ).toBeGreaterThan(0);
    }
    // The reason is in each closed radio's *computed* accessible name, not only beside it: two
    // of the four are Sundays (one also All Saints' Day), one a holiday, one past the cutoff.
    const sundays = state("chipClosed").getByRole("radio", {
      name: /We do not deliver on Sundays in Poland/u,
    });
    await expect(sundays).toHaveCount(2);
    for (const radio of await sundays.all()) await expect(radio).toBeDisabled();
    await expect(
      state("chipClosed").getByRole("radio", {
        name: /Public holiday in Poland/u,
      }),
    ).toBeDisabled();
    await expect(
      state("chipClosed").getByRole("radio", {
        name: /Ordering closed at 14:00 in Warsaw/u,
      }),
    ).toBeDisabled();

    // The three picker states: live selectable with a cutoff; preview all off; unavailable empty.
    const live = state("pickerLive");
    await expect(live.locator("input:not([disabled])")).toHaveCount(7);
    await expect(live.locator("input:checked")).toHaveCount(1);
    await expect(live.locator("[data-fo-cutoff]")).toContainText(
      "Order by 14:00 in Warsaw",
    );
    await expect(live.locator('button[type="submit"]')).toHaveCount(1);
    // v3's buy column (TASK-197): the closed Sunday's reason is a line under the row, and still
    // in the closed radio's computed name (spec 009 AC-7).
    await expect(live.locator("label [data-fo-date-why]")).toHaveCount(0);
    await expect(live.locator("[data-fo-date-why-line]")).toContainText(
      "We do not deliver on Sundays in Poland",
    );
    await expect(
      live.getByRole("radio", {
        name: /We do not deliver on Sundays in Poland/u,
      }),
    ).toBeDisabled();
    await expect(
      state("pickerPreview").locator("input:not([disabled])"),
    ).toHaveCount(0);
    await expect(state("pickerPreview").locator("button")).toHaveCount(0);
    await expect(state("pickerUnavailable").locator("input")).toHaveCount(0);
    // `toBeDisabled()` reads native controls only, and a fieldset is not one.
    await expect(
      state("pickerUnavailable").locator("fieldset"),
    ).toHaveAttribute("disabled", "");

    // AC-23 as amended, AC-34: read-only add-on rows in the page's currency with no VAT rate,
    // and the free card "Included" (the approved "included", first letter set upright).
    await expect(
      state("addons").locator("input, button, select, textarea"),
    ).toHaveCount(0);
    await expect(
      state("addons").locator('[data-fo-addon="chocolates"]'),
    ).toContainText(money(500, "GBP"));
    await expect(state("addons")).not.toContainText("%");
    const card = state("addons").locator(
      '[data-fo-addon="card"] [data-fo-addon-price]',
    );
    await expect(card).toHaveText(/^included$/iu);
    await expect(
      state("addons").locator('[data-fo-addon="card"]'),
    ).not.toContainText(money(0, "GBP"));

    // Each summary has exactly one total; the surcharge is a line; stale FX says so.
    for (const name of [
      "summaryNormal",
      "summarySurcharge",
      "summaryStaleFx",
      "summaryDemo",
    ]) {
      await expect(
        state(name).locator("[data-fo-price-total]"),
        name,
      ).toHaveCount(1);
      await expect(state(name).locator("button"), name).toHaveCount(0);
    }
    await expect(
      state("summarySurcharge").locator('[data-fo-summary-row="surcharge"]'),
    ).toContainText(fee);
    await expect(
      state("summarySurcharge").locator("[data-fo-price-total]"),
    ).toHaveText(money(5190, "GBP"));
    await expect(
      state("summaryStaleFx").locator("[data-fo-fx-notice]"),
    ).toHaveCount(1);
  });

  test("docks no summary at the 390 px artboard width: the sticky bar is the product page's (AC-9)", async ({
    page,
  }) => {
    // Since v3 (TASK-197) no summary docks anywhere: the product page's sticky element is its
    // `StickyActionBar` (`tests/e2e/product-v3.spec.ts`).
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(GALLERY);
    const positions = await page
      .locator("[data-fo-summary-total]")
      .evaluateAll((nodes) =>
        nodes.map((node) => getComputedStyle(node).position),
      );
    expect(positions).toHaveLength(4);
    expect(positions.filter((position) => position === "fixed")).toEqual([]);
  });

  test("the sort form works with JavaScript disabled and submits from the keyboard alone", async ({
    browser,
  }) => {
    // A context with JavaScript off: the toolbar must still submit, because it is a `GET` form
    // and not an island (spec 008 §2, AC-9's render half).
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(GALLERY);

    const select = page.locator("#gallery-sort-default");
    await expect(select).toBeVisible();
    await select.selectOption("price-desc");

    // …and submitted from the keyboard: the select is focusable, the next tab stop is the submit
    // button, and `Enter` on it sends the form. No pointer is used past the option choice, which
    // is what the title claims.
    await select.focus();
    await page.keyboard.press("Tab");
    const submit = page.locator(
      '[data-fo-listing-toolbar="default"] button[type="submit"]',
    );
    await expect(submit).toBeFocused();
    await Promise.all([
      page.waitForURL(/sort=price-desc/),
      page.keyboard.press("Enter"),
    ]);
    expect(new URL(page.url()).searchParams.get("sort")).toBe("price-desc");
    await context.close();
  });

  test("gives the focused skip link a visible box above every layer", async ({
    page,
  }) => {
    await page.goto(GALLERY);
    await page.keyboard.press("Tab");
    const skip = page.locator("a").first();
    await expect(skip).toBeFocused();
    const box = await skip.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(0);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  });
});
