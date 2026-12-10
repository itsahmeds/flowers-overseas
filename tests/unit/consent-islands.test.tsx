/**
 * T-19 / AC-17, T-21 / AC-19 and T-22 / AC-20, the halves that need no browser (TASK-051): the
 * four banner states and the three settings states of §5.3, rendered with `react-dom/server`
 * against the **real** `messages/en.json` through `consentView()`.
 *
 * AC-20 is written here first and asserted from the markup, because "equal prominence" is a
 * property of the classes the component emits: the browser assertion in
 * `tests/e2e/consent-banner.spec.ts` then confirms that the emitted classes really do compute to
 * the same width, size, weight and colour. The states a browser is needed for — appearing after
 * hydration, the CLS delta, `Esc`, the cookie, the request — are that file's.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

import { createTranslator } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { COOKIE_REGISTRY } from "../../src/config/cookies";
import { LAUNCH_LOCALE_DATA } from "../../src/config/locales.data";
import { Button } from "../../src/modules/ui";
import { resolveCatalogue } from "../../src/modules/i18n/messages";
import {
  ConsentBannerView,
  ConsentSavedView,
} from "../../src/modules/ui/consent/ConsentBannerView";
import {
  consentBody,
  consentUpdate,
} from "../../src/modules/ui/consent/ConsentBannerIsland";
import { ConsentSettingsPanel } from "../../src/modules/ui/consent/ConsentSettingsPanel";
import type { ConsentChoices } from "../../src/modules/ui/consent/consentCookie";
import type { ConsentCategoryView } from "../../src/modules/ui/consent/consentTypes";
import {
  type ConsentTranslate,
  consentView,
} from "../../src/modules/ui/consent/consentView";

const translate: ConsentTranslate = (() => {
  const t = createTranslator({
    locale: "en",
    messages: resolveCatalogue("en"),
    timeZone: "UTC",
  });
  return (key, values) =>
    t(key as Parameters<typeof t>[0], values as never) as unknown as string;
})();

const view = consentView(translate);
const noop = (): void => undefined;
const NO_CHOICES: ConsentChoices = { analytics: false, marketing: false };

function panel(choices: ConsentChoices): string {
  return renderToStaticMarkup(
    <ConsentSettingsPanel
      categories={view.categories}
      choices={choices}
      idPrefix="p1"
      onSave={noop}
      onToggle={noop}
      strings={view.strings}
    />,
  );
}

function banner(children?: string): string {
  return renderToStaticMarkup(
    <ConsentBannerView
      headlineId="h1"
      onAccept={noop}
      onOpenSettings={noop}
      onReject={noop}
      strings={view.strings}
    >
      {children === undefined ? undefined : (
        <span dangerouslySetInnerHTML={{ __html: children }} />
      )}
    </ConsentBannerView>,
  );
}

/** React escapes `'` and `&` in text nodes; the catalogue does not, so compare like for like. */
function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#x27;");
}

/** Every `class="…"` of a `<button>`, in document order. */
function buttonClasses(markup: string): string[] {
  return [...markup.matchAll(/<button[^>]*class="([^"]*)"[^>]*>/g)].map(
    (match) => match[1] ?? "",
  );
}

describe("the `shown` state (§5.3, AC-17)", () => {
  const markup = banner();

  it("is a non-modal live region named by its own headline", () => {
    expect(markup).toContain('role="region"');
    expect(markup).toContain('aria-live="polite"');
    expect(markup).toContain('aria-labelledby="h1"');
    expect(markup).toContain('data-fo-consent="shown"');
    // Not a dialog, and no scrim: it blocks nothing and traps nothing (AC-17, §8's "no cookie
    // wall"). The artboard's dimmed, focus-trapped sketch is superseded by the spec — see the
    // header of `ConsentBannerView.tsx`.
    expect(markup).not.toContain('role="dialog"');
    expect(markup).not.toContain("aria-modal");
    expect(markup).not.toContain('tabindex="0"');
  });

  it("overlays rather than reflows, on the named z-layer above the suggestion banner", () => {
    expect(markup).toContain("fixed");
    expect(markup).toContain("layer-overlay");
    // A raw z-index would escape the named scale of AC-13.
    expect(markup).not.toMatch(/z-\[\d+\]/);
  });

  it("uses logical properties only (AC-5, `fo/no-physical-css`)", () => {
    for (const physical of ["left-0", "right-0", "ml-", "mr-", "pl-", "pr-"]) {
      expect(markup).not.toContain(physical);
    }
    expect(markup).toContain("start-0");
    expect(markup).toContain("end-0");
  });

  it("renders exactly the three controls, and no settings panel", () => {
    expect(markup).toContain('data-fo-consent-action="reject"');
    expect(markup).toContain('data-fo-consent-action="settings"');
    expect(markup).toContain('data-fo-consent-action="accept"');
    expect(markup).not.toContain("data-fo-consent-panel");
    expect(buttonClasses(markup)).toHaveLength(3);
  });

  it("shows the shipped copy, not a message key", () => {
    expect(markup).toContain(escapeHtml(view.strings.headline));
    expect(markup).toContain(escapeHtml(view.strings.reject));
    expect(markup).toContain(escapeHtml(view.strings.accept));
    expect(markup).not.toContain("consent.headline");
  });

  it("speaks in the first person and never calls a florist a third party (§14 A5)", () => {
    const text = markup.replace(/<[^>]*>/g, " ").toLowerCase();
    for (const forbidden of [
      "third party",
      "third-party",
      "partner",
      "vendor",
      "relay",
      "corridor",
    ]) {
      expect(text, forbidden).not.toContain(forbidden);
    }
    expect(text).toContain("we");
  });
});

describe("equal prominence, from the markup (AC-20)", () => {
  const classes = buttonClasses(banner());

  it("gives the three controls identical classes", () => {
    expect(classes).toHaveLength(3);
    expect(new Set(classes).size).toBe(1);
  });

  it("gives none of them the accent fill reserved for the finder's Continue", () => {
    for (const value of classes) {
      expect(value).not.toContain("bg-accent");
      expect(value).toContain("bg-surface");
      expect(value).toContain("text-ink");
    }
  });

  it("lays them out in equal tracks, so a longer label cannot buy width", () => {
    expect(banner()).toContain("minmax(0,1fr)");
  });

  it("puts the refusal first, so the cheapest click never consents", () => {
    const order = [...banner().matchAll(/data-fo-consent-action="(\w+)"/g)].map(
      (match) => match[1],
    );
    expect(order).toEqual(["reject", "settings", "accept"]);
  });
});

/**
 * One line per answer, in every shown locale (spec 004 §5.3, §7, AC-20; TASK-642, finding DE-1).
 *
 * The three answers keep one class list and three equal tracks (above), so an answer whose label
 * is longer than its track wraps to two lines, and German "Alle akzeptieren" did at 1440 while the
 * sheet was capped at 34 rem. These cases set each shown locale's three labels in the committed
 * Alegreya Sans 700 files at the control's 17 px (`text-body-s`), shaped with the font's kerning,
 * and lay them out with the numbers the rendered markup carries: the breakpoint the row turns into
 * three columns at, the control's inline padding, the row's gap, the panel's padding and border,
 * and whether the sheet is capped or sized by its row. A label that would not fit its track at the
 * narrowest three-column width, at 1440, at the widest one-column width or on a 320 px phone is
 * red here before any browser runs; `tests/consent-active/consent-banner.spec.ts` counts the lines
 * in Chromium.
 */
describe("every shown locale's answers stay on one line (AC-20; TASK-642)", () => {
  const repoRoot = resolve(import.meta.dirname, "../..");
  interface FontFile {
    readonly unitsPerEm: number;
    hasGlyphForCodePoint(codePoint: number): boolean;
    layout(text: string): { positions: readonly { xAdvance: number }[] };
  }
  const nextRequire = createRequire(resolve(repoRoot, "package.json"));
  const fontkitModule = nextRequire(
    "next/dist/compiled/@next/font/dist/fontkit",
  ) as {
    default: ((buffer: Buffer) => FontFile) & {
      default?: (buffer: Buffer) => FontFile;
    };
  };
  const open = fontkitModule.default.default ?? fontkitModule.default;
  const [latin, latinExt] = [
    "alegreya-sans-700-latin.woff2",
    "alegreya-sans-700-latin-ext.woff2",
  ].map((file) =>
    open(readFileSync(resolve(repoRoot, "src/modules/ui/fonts", file))),
  ) as [FontFile, FontFile];

  /** `--text-body-s`, the control's size (`CONTROL`'s `text-body-s`). */
  const CONTROL_PX = 17;
  /** Tailwind's breakpoints, which `globals.css` does not override. */
  const BREAKPOINTS: Readonly<Record<string, number>> = {
    sm: 640,
    md: 768,
    lg: 1024,
    xl: 1280,
  };
  const SPACING: Readonly<Record<string, number>> = {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
  };
  /** `sm:m-lg` on the wrapper. */
  const SHEET_MARGIN = 24;
  /** The panel's `sm:border`. */
  const BORDER = 1;

  /**
   * The label's advance in px: each run set in the file whose subset holds it (the two files'
   * `unicode-range`s are disjoint), shaped with the font's own kerning.
   */
  function labelWidth(label: string): number {
    let total = 0;
    let run = "";
    let runFont: FontFile | null = null;
    const flush = (): void => {
      if (runFont === null || run === "") return;
      const advance = runFont
        .layout(run)
        .positions.reduce((sum, position) => sum + position.xAdvance, 0);
      total += (advance / runFont.unitsPerEm) * CONTROL_PX;
      run = "";
    };
    for (const character of label) {
      const codePoint = character.codePointAt(0) ?? 0;
      const font = latin.hasGlyphForCodePoint(codePoint) ? latin : latinExt;
      if (font !== runFont) {
        flush();
        runFont = font;
      }
      run += character;
    }
    flush();
    return total;
  }

  const shown = LAUNCH_LOCALE_DATA.filter((locale) => locale.shown).map(
    (locale) => locale.code,
  );
  const labels = shown.map((code) => {
    const { consent } = resolveCatalogue(code) as {
      consent: { reject: string; settings: string; accept: string };
    };
    return { code, labels: [consent.reject, consent.settings, consent.accept] };
  });

  const markup = banner();
  /** The fixed wrapper's classes (`SHEET`), the panel's (`PANEL`), the row's and a control's. */
  const sheetClass =
    /<div class="([^"]*)" data-fo-consent-sheet="fixed"/.exec(markup)?.[1] ??
    "";
  const panelClass =
    /<section[^>]*class="([^"]*)"[^>]*data-fo-consent=/.exec(markup)?.[1] ?? "";
  const controlClass = buttonClasses(markup)[0] ?? "";
  const rowClass = /<div class="([^"]*)"><button/.exec(markup)?.[1] ?? "";

  const padding = Number(/(?:^| )px-\[(\d+)px\]/.exec(controlClass)?.[1]);
  const gap = SPACING[/(?:^| )gap-(\w+)/.exec(rowClass)?.[1] ?? ""] ?? NaN;
  const panelPadding =
    SPACING[/(?:^| )p-(\w+)/.exec(panelClass)?.[1] ?? ""] ?? NaN;
  const threeColumnsFrom =
    BREAKPOINTS[
      /(?:^| )(\w+):grid-cols-\[repeat\(3,minmax\(0,1fr\)\)\]/.exec(
        rowClass,
      )?.[1] ?? ""
    ] ?? NaN;
  const cap = /(?:^| )sm:max-w-\[(\d+(?:\.\d+)?)rem\]/.exec(sheetClass);
  const floor = /(?:^| )sm:min-w-\[(\d+(?:\.\d+)?)rem\]/.exec(sheetClass);

  /**
   * Whether the row alone sizes the sheet. The wrapper is shrink-to-fit (`fixed`, `start-0`,
   * `sm:end-auto`), so its width is its content's max-content: every panel child but the row must
   * contribute none (`contain-inline-size`), or the body's long lines claim the whole viewport and
   * only a cap decides.
   */
  function sizedByRow(rendered: string): boolean {
    const section = /<section[^>]*>([\s\S]*)<\/section>/.exec(rendered)?.[1];
    if (section === undefined) return false;
    const children: string[] = [];
    let depth = 0;
    for (const tag of section.matchAll(/<(\/?)(\w+)([^>]*)>/g)) {
      const [, closing, , attributes] = tag;
      if ((attributes ?? "").endsWith("/")) continue;
      if (closing === "") {
        if (depth === 0) children.push(attributes ?? "");
        depth += 1;
      } else {
        depth -= 1;
      }
    }
    return (
      children.length > 1 &&
      children.every(
        (attributes) =>
          attributes.includes(`class="${rowClass}"`) ||
          /class="[^"]*\bcontain-inline-size\b/.test(attributes),
      )
    );
  }

  /** The sheet's border-box width and column count at a viewport at or above `sm`. */
  function sheetAt(viewport: number, widestLabel: number, rendered: string) {
    const available = viewport - 2 * SHEET_MARGIN;
    const columns = viewport >= threeColumnsFrom ? 3 : 1;
    const row =
      columns * (widestLabel + 2 * padding) +
      (columns - 1) * gap +
      2 * panelPadding +
      2 * BORDER;
    const capped = cap === null ? available : Number(cap[1]) * 16;
    const width = sizedByRow(rendered)
      ? Math.max(row, floor === null ? 0 : Number(floor[1]) * 16)
      : capped;
    return { width: Math.min(width, available, capped), columns };
  }

  /** The room a label has inside its track, at that width. */
  function room(width: number, columns: number): number {
    return (
      (width - 2 * panelPadding - 2 * BORDER - (columns - 1) * gap) / columns -
      2 * padding
    );
  }

  it("reads every number it lays out from the rendered markup", () => {
    expect(padding).toBe(28);
    expect(gap).toBe(8);
    expect(panelPadding).toBe(16);
    expect(threeColumnsFrom).toBeGreaterThanOrEqual(BREAKPOINTS.sm ?? 0);
    expect(shown).toEqual(expect.arrayContaining(["en", "de", "pl"]));
  });

  it("measures the German finding's label as the widest German answer", () => {
    const german = labels.find((entry) => entry.code === "de");
    const widest = german?.labels.reduce((a, b) =>
      labelWidth(a) >= labelWidth(b) ? a : b,
    );
    expect(widest).toBe("Alle akzeptieren");
    // Wider than the old 34 rem sheet's track left it ((544 - 50) / 3 - 56 = 108.7 px).
    expect(labelWidth("Alle akzeptieren")).toBeGreaterThan(108.7);
  });

  for (const settingsOpen of [false, true]) {
    it(`${settingsOpen ? "settings open" : "shown"}: the row alone sizes the sheet above the phone, never under 34 rem`, () => {
      expect(sizedByRow(settingsOpen ? banner("<p>panel</p>") : markup)).toBe(
        true,
      );
      expect(cap).toBeNull();
      // Never narrower than the 34 rem sheet the boards draw, so English keeps its sheet.
      expect(Number(floor?.[1])).toBe(34);
    });
  }

  for (const viewport of [
    { name: "the narrowest three-column width", width: () => threeColumnsFrom },
    { name: "1440", width: () => 1440 },
    { name: "the widest one-column width", width: () => threeColumnsFrom - 1 },
  ]) {
    it(`at ${viewport.name}, every label fits its track on one line`, () => {
      for (const entry of labels) {
        const widest = Math.max(...entry.labels.map(labelWidth));
        const { width, columns } = sheetAt(viewport.width(), widest, markup);
        expect(
          room(width, columns),
          `${entry.code} at ${String(viewport.width())} px`,
        ).toBeGreaterThanOrEqual(widest);
      }
    });
  }

  it("on a 320 px phone, the one column holds every label on one line", () => {
    // Below `sm` the sheet spans the viewport and has a top border only.
    for (const entry of labels) {
      for (const label of entry.labels) {
        expect(
          320 - 2 * panelPadding - 2 * padding,
          `${entry.code}: ${label}`,
        ).toBeGreaterThanOrEqual(labelWidth(label));
      }
    }
  });
});

describe("the sheet's control skin matches the design system's `Button`", () => {
  /**
   * `ConsentBannerView` writes the canvas's `.btn.secondary` as one constant instead of importing
   * `Button` — 900 B Brotli of §14 A1's headroom for four fills the sheet does not use (see that
   * file's header). A duplicated skin is only acceptable if it cannot drift silently, which is
   * what this asserts: the same surface, ink, border, radius, weight, tracking and tap-target
   * height as `Button`'s `secondary` variant at both sizes.
   */
  const secondary = renderToStaticMarkup(
    <Button variant="secondary">{view.strings.accept}</Button>,
  );
  const secondarySmall = renderToStaticMarkup(
    <Button size="sm" variant="secondary">
      {view.strings.close}
    </Button>,
  );
  const control = buttonClasses(banner())[0] ?? "";
  const small = buttonClasses(
    renderToStaticMarkup(
      <ConsentSavedView
        headlineId="h1"
        onClose={noop}
        strings={view.strings}
      />,
    ),
  )[0];

  // v2's secondary pill (TASK-175). The fill is the one difference: `Button` is transparent, the
  // sheet's controls are paper (`bg-surface`), so AC-20 measures a real pair; asserted below.
  const SKIN = [
    "text-ink",
    "shadow-[inset_0_0_0_1.5px_var(--color-ink)]",
    "rounded-full",
    "font-bold",
    "leading-[1.1]",
  ];

  // Spec 004 §14 A-founder-2026-10-19e clause 2: `Button`'s pills fade a layer in the same two
  // colours (motion 6, premium); the consent banner's answer pills keep today's hover and press
  // until the founder asks for them to match (open item (i)).
  it("keeps the sheet's own hover and press, in the colours `Button`'s layer fades to", () => {
    for (const markup of [control, small]) {
      expect(markup).toContain("hover:bg-surface-raised");
      expect(markup).toContain("active:bg-surface-muted");
      expect(markup).not.toContain("fo-pill");
    }
    for (const markup of [secondary, secondarySmall]) {
      expect(markup).toContain("[--fo-pill-hover:var(--color-surface-raised)]");
      expect(markup).toContain("[--fo-pill-active:var(--color-surface-muted)]");
    }
  });

  it("shares every skin utility with `Button` at the default size", () => {
    for (const utility of [
      ...SKIN,
      "min-h-(--control-md)",
      "px-[28px]",
      "text-body-s",
    ]) {
      expect(secondary, utility).toContain(utility);
      expect(control, utility).toContain(utility);
    }
  });

  it("fills the sheet's controls with paper, so AC-20 computes ink on paper", () => {
    expect(control).toMatch(/(?:^| )bg-surface(?: |$)/);
    expect(small).toMatch(/(?:^| )bg-surface(?: |$)/);
    expect(control).not.toContain("bg-transparent");
  });

  it("shares them at the small size too, which the `saved` state uses", () => {
    for (const utility of [
      ...SKIN,
      "min-h-(--control-sm)",
      "px-[20px]",
      "text-ui",
    ]) {
      expect(secondarySmall, utility).toContain(utility);
      expect(small, utility).toContain(utility);
    }
  });
});

describe("the `settings-open` state (§5.3, AC-20)", () => {
  const markup = banner(panel(NO_CHOICES));

  it("marks the sheet as settings-open and keeps the three controls", () => {
    expect(markup).toContain('data-fo-consent="settings"');
    expect(markup).toContain("data-fo-consent-panel");
    expect(markup).toContain('data-fo-consent-action="accept"');
  });
});

describe("the settings panel (§5.3, AC-20)", () => {
  const markup = panel(NO_CHOICES);

  it("pre-enables no non-essential category", () => {
    expect(markup).toContain('data-fo-consent-category="analytics"');
    expect(markup).toContain('data-fo-consent-category="marketing"');
    expect(markup).not.toContain("checked");
  });

  it("labels every toggle, with a real checkbox and no fake switch", () => {
    const inputs = [...markup.matchAll(/<input[^>]*id="([^"]*)"[^>]*>/g)];
    expect(inputs).toHaveLength(2);
    for (const input of inputs) {
      expect(markup).toContain(`for="${input[1] ?? ""}"`);
      expect(input[0]).toContain('type="checkbox"');
    }
    expect(markup).not.toContain('role="switch"');
  });

  it("shows the essential group as always-on with its reason and no input", () => {
    expect(markup).toContain("data-fo-consent-locked");
    expect(markup).toContain(escapeHtml(view.strings.settingsHeadline));
    expect(markup).not.toContain('data-fo-consent-category="essential"');
    expect(markup).not.toContain("disabled");
  });

  it("lists every register row with its purpose and its lifetime", () => {
    for (const entry of COOKIE_REGISTRY) {
      expect(markup, entry.name).toContain(entry.name);
      expect(markup, `${entry.name} purpose`).toContain(
        escapeHtml(translate(entry.purposeKey)),
      );
    }
    expect(markup).toContain("365 days");
    expect(markup).toContain("30 minutes");
    expect(markup).toContain("This visit only");
  });

  it("says what an empty category means instead of showing an empty table", () => {
    expect(markup).toContain(escapeHtml(translate("consent.categoryEmpty")));
  });

  it("renders nothing at all for a category with neither rows nor a note", () => {
    // `/review 36` nit 7: `emptyNote ?? ""` printed an empty paragraph. No note, no element.
    // The property is *absent*, not `undefined`: `exactOptionalPropertyTypes` is on, and absent
    // is the shape `consentView()` produces for a category that has rows.
    const source = view.categories[1]!;
    const withoutNote: ConsentCategoryView = {
      key: source.key,
      name: source.name,
      purpose: source.purpose,
      locked: source.locked,
      cookies: [],
    };
    const bare = renderToStaticMarkup(
      <ConsentSettingsPanel
        categories={[withoutNote]}
        choices={NO_CHOICES}
        idPrefix="bare"
        onSave={noop}
        onToggle={noop}
        strings={view.strings}
      />,
    );
    expect(bare).not.toContain("text-ink-subtle text-xs");
  });

  it("makes each toggle a full-width 44 px row, label-wrapped (§5.3, §8)", () => {
    // `/review 36` required change 3: the tap target is the row, not the 13 x 18 px box. The
    // browser measurement is in `tests/e2e/consent-banner.spec.ts`; this pins the markup that
    // produces it — a `<label>` that wraps its own checkbox, is `w-full` and is `min-h-[44px]`.
    for (const category of ["analytics", "marketing"]) {
      const row = new RegExp(
        `<label[^>]*data-fo-consent-row="${category}"[^>]*>`,
      ).exec(markup);
      expect(row, category).not.toBeNull();
      for (const utility of ["min-h-[44px]", "w-full", "items-center"]) {
        expect(row![0], `${category} ${utility}`).toContain(utility);
      }
    }
    // Wrapped, not merely adjacent: the checkbox is inside the label element.
    expect(markup).toMatch(
      /<label[^>]*data-fo-consent-row="analytics"[^>]*>\s*<input/,
    );
  });

  it("reaches the `dirty` state by props alone: analytics on, marketing off", () => {
    const dirty = panel({ analytics: true, marketing: false });
    const inputs = [...dirty.matchAll(/<input[^>]*>/g)].map(
      (match) => match[0],
    );
    expect(inputs[0]).toContain("checked");
    expect(inputs[1]).not.toContain("checked");
  });
});

describe("the `saved` state (§5.3)", () => {
  const markup = renderToStaticMarkup(
    <ConsentSavedView headlineId="h1" onClose={noop} strings={view.strings} />,
  );

  it("confirms in a live region and offers a way to remove itself", () => {
    expect(markup).toContain('data-fo-consent="saved"');
    expect(markup).toContain('aria-live="polite"');
    expect(markup).toContain(escapeHtml(view.strings.saved));
    expect(markup).toContain('data-fo-consent-action="close"');
  });

  it("tells the visitor where to change their mind (§8's withdrawal clause)", () => {
    expect(view.strings.saved.toLowerCase()).toContain("cookie settings");
  });
});

describe("what a decision sends (AC-19)", () => {
  it("grants analytics alone for an analytics-only choice", () => {
    expect(consentUpdate({ analytics: true, marketing: false })).toEqual({
      analytics_storage: "granted",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
  });

  it("grants nothing for a refusal", () => {
    expect(
      Object.values(consentUpdate({ analytics: false, marketing: false })),
    ).toEqual(["denied", "denied", "denied", "denied"]);
  });

  it("grants all four for an acceptance", () => {
    expect(
      Object.values(consentUpdate({ analytics: true, marketing: true })),
    ).toEqual(["granted", "granted", "granted", "granted"]);
  });

  it("posts the five fields of `ConsentDecisionSchema` and nothing else (§8)", () => {
    const body = consentBody({
      v: 1,
      a: true,
      m: false,
      ts: "2026-09-09T10:00:00.000Z",
      cid: "6f1e6e6a-1d3a-4b5e-9c2f-8f0a1b2c3d4e",
    });
    expect(Object.keys(body).sort()).toEqual([
      "analytics",
      "cid",
      "decidedAt",
      "marketing",
      "policyVersion",
    ]);
    // No page URL, no locale, no user agent, no referrer: nothing that identifies a person.
    expect(JSON.stringify(body)).not.toContain("http");
  });
});
