/**
 * The language bar without a browser (spec 003 §14 A-founder-2026-10-19d clauses 1 and 4;
 * `docs/design/wireframes/language-bar-{desktop,mobile}.dc.html`; TASK-636).
 *
 *  - **`popupCandidates()`**: the projection the Server Component hands to the island, with
 *    `localePath()`-built links.
 *  - **The copy**: `languagePopup.close` (reused, the founder's own attestation) and the new
 *    `languagePopup.leadIn`, resolved in the **offered** locale's own catalogue.
 *  - **`LanguageBar`**: the markup, rendered with `react-dom/server` from the shipped strings: one
 *    line, not modal, the offered locale's name as a real link.
 *  - **The island's first render** with `window` and `document` stubbed: it shows the bar only for
 *    the hinted, offered locale, and nothing for a valid `fo_locale` or a non-matching browser.
 *  - **`barOutcome`**: the cookie each path writes.
 *
 * The committed registry never opens it (no shown locale has another primary language); a browser
 * proof of that is `tests/e2e/language-popup.spec.ts`. The decision matrix is
 * `tests/unit/i18n-hints.test.ts`.
 */
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createTranslator } from "next-intl";

import de from "../../messages/de.json";
import en from "../../messages/en.json";
import enMeta from "../../messages/en.meta.json";
import pl from "../../messages/pl.json";
import { loadMessages } from "../../src/modules/i18n";
import { LOCALES } from "../../src/config/locales.ts";
import {
  localeRegistryOf,
  withLocaleRegistry,
} from "../../src/modules/i18n/registry.ts";
import { type PopupCandidate } from "../../src/modules/i18n/hints.ts";
import { languageOffer } from "../../src/modules/i18n/routing.ts";
import {
  barLeadIn,
  popupCandidates,
} from "../../src/modules/i18n/ui/LanguagePopup.tsx";
import {
  ALTERNATES_ATTRIBUTE,
  LanguageBar,
  LanguagePopupIsland,
  barOutcome,
  linkedCandidates,
} from "../../src/modules/i18n/ui/LanguagePopupIsland.tsx";
import {
  LANGUAGE_ALTERNATES_ATTRIBUTE,
  LanguageAlternates,
} from "../../src/modules/i18n/ui/LanguageAlternates.tsx";
import { languagePopupCopy } from "../../src/modules/i18n/ui/languagePopupCopy.ts";
import type { LanguagePopupCopy } from "../../src/modules/i18n/ui/languagePopupTypes.ts";
import { messageApproval } from "./support/approval.ts";

/** The shipped catalogues through the real formatter: what the Server Component does. */
function copyFor(locale: string, offer: readonly string[]): LanguagePopupCopy {
  const messages = loadMessages(locale, ["languagePopup", "a11y"]);
  const popup = createTranslator({
    locale,
    messages,
    namespace: "languagePopup",
  });
  const a11y = createTranslator({ locale, messages, namespace: "a11y" });
  return languagePopupCopy(
    {
      close: () => popup("close"),
      label: () => a11y("localeChooser"),
      leadIn: barLeadIn,
    },
    offer,
  );
}

describe("the bar's copy", () => {
  it("keeps exactly two keys: the reused close and the lead-in; the dialog's words are gone", () => {
    expect(en.languagePopup).toEqual({
      close: "Close",
      leadIn: "Also available in",
    });
    expect(Object.keys(de.languagePopup).sort()).toEqual(["close", "leadIn"]);
    expect(Object.keys(pl.languagePopup).sort()).toEqual(["close", "leadIn"]);
    expect(Object.keys(en)).not.toContain("banner");
    expect(Object.keys(en)).not.toContain("chooser");
  });

  it("`languagePopup.close` keeps the founder's own attestation (record-approval-119)", () => {
    const record = messageApproval("en", "languagePopup.close");
    expect(record.reviewed).toBe(true);
    expect(record.reviewedBy).toMatch(
      /^founder, 2026-10-05: ran record-approval-119\.py/u,
    );
  });

  it("ships the lead-in with a meta record whose sourceHash is the English value's", async () => {
    const { sourceHash } = await import("../../scripts/i18n-draft.ts");
    expect(enMeta["languagePopup.leadIn"]).toEqual({
      source: "human",
      sourceHash: sourceHash("Also available in"),
    });
  });

  it("drafts the lead-in in German and Polish, unreviewed, never the English words", () => {
    expect(de.languagePopup.leadIn).toBe("Auch verfügbar auf");
    expect(pl.languagePopup.leadIn).toBe("Wersja językowa:");
    for (const locale of ["de", "pl"]) {
      expect(messageApproval(locale, "languagePopup.leadIn").reviewed).toBe(
        false,
      );
    }
  });

  it("puts no em or en dash in any bar string", () => {
    for (const catalogue of [en, de, pl]) {
      for (const value of Object.values(catalogue.languagePopup)) {
        expect(value).not.toMatch(/[—–]/u);
      }
    }
  });

  it("resolves the lead-in in the offered locale's language, the rest in the page's", () => {
    // A German browser on /en is offered Deutsch: the words before it are German.
    expect(copyFor("en", ["de"])).toEqual({
      label: "Languages",
      close: "Close",
      leadIns: { de: "Auch verfügbar auf" },
    });
    // An English browser on /de: English words, and `en-gb` falls back to `en`'s.
    const onDe = copyFor("de", ["en", "en-gb"]);
    expect(onDe.close).toBe(de.languagePopup.close);
    expect(onDe.leadIns).toEqual({
      en: "Also available in",
      "en-gb": "Also available in",
    });
  });
});

/** Every launch locale shown: the registry once `de` and `pl` are switched on. */
const allShown = localeRegistryOf(
  LOCALES.map((locale) =>
    locale.isLaunch ? { ...locale, shown: true } : locale,
  ),
);
const fourCandidates = await withLocaleRegistry(allShown, () =>
  popupCandidates(),
);
const offerOnEn = await withLocaleRegistry(allShown, () => languageOffer("en"));
const offerOnDe = await withLocaleRegistry(allShown, () => languageOffer("de"));

function candidate(code: string): PopupCandidate {
  const found = fourCandidates.find((c) => c.code === code);
  if (found === undefined) throw new Error(`no candidate ${code}`);
  return found;
}

describe("popupCandidates (the props the island renders)", () => {
  it("projects the shown locales in registry order, linked by `localePath()` (AC-46)", () => {
    // All four are shown since TASK-636; the committed projection is the all-shown fixture's.
    expect(popupCandidates()).toEqual(fourCandidates);
  });

  it("offers only the shown locales: a hidden one is not a candidate (AC-46, AC-48)", async () => {
    const plHidden = localeRegistryOf(
      LOCALES.map((locale) =>
        locale.code === "pl" ? { ...locale, shown: false } : locale,
      ),
    );
    expect(
      (await withLocaleRegistry(plHidden, () => popupCandidates())).map(
        (c) => c.code,
      ),
    ).toEqual(["en", "en-gb", "de"]);
    expect(fourCandidates.map((c) => [c.code, c.href])).toEqual([
      ["en", "/en"],
      ["en-gb", "/en-gb"],
      ["de", "/de"],
      ["pl", "/pl"],
    ]);
  });

  it("carries the fields the island needs and nothing more", () => {
    for (const c of popupCandidates()) {
      expect(Object.keys(c).sort()).toEqual([
        "bcp47",
        "code",
        "href",
        "hreflangAliases",
        "nativeName",
      ]);
    }
  });

  it("links the localised segment of a page type it is given", async () => {
    expect(
      (await withLocaleRegistry(allShown, () => popupCandidates("legal"))).map(
        (c) => c.href,
      ),
    ).toEqual([
      "/en/legal",
      "/en-gb/legal",
      "/de/rechtliches",
      "/pl/informacje-prawne",
    ]);
  });
});

function bar(
  code = "de",
  copy: LanguagePopupCopy = copyFor("en", offerOnEn),
): string {
  return renderToStaticMarkup(
    <LanguageBar
      copy={copy}
      offered={candidate(code)}
      onChoose={() => undefined}
      onClose={() => undefined}
    />,
  );
}

/** The `class` attribute of the first element matching `tag` with `marker`. */
function classOf(html: string, pattern: RegExp): string[] {
  const match = pattern.exec(html);
  if (match === null) throw new Error(`no match for ${pattern}`);
  return (/class="([^"]*)"/u.exec(match[0])?.[1] ?? "").split(" ");
}

describe("LanguageBar (the markup; clause 4's shape, the artboards' measures)", () => {
  it("is one non-modal region named in the page's language: no dialog, no scrim, no focus trap", () => {
    const html = bar();
    expect(html).toMatch(
      /^<section aria-label="Languages" class="[^"]*" data-fo-language-popup="">/u,
    );
    expect(html).not.toMatch(/<dialog|aria-modal|role="dialog"|backdrop/u);
    expect(html).not.toMatch(/autofocus|tabindex/iu);
  });

  it("offers the one hinted locale: the lead-in and the native name in that language, the name a real link", () => {
    const html = bar();
    expect(html).toContain(
      '<span class="min-w-0 truncate" lang="de">Auch verfügbar auf</span>',
    );
    const links = [...html.matchAll(/<a [^>]*>[^<]*<\/a>/gu)].map((m) => m[0]);
    expect(links).toHaveLength(1);
    expect(links[0]).toMatch(
      /^<a class="[^"]*" data-fo-language-option="de" href="\/de" hrefLang="de" lang="de">Deutsch<\/a>$/u,
    );
  });

  it("names the close control with the reused `languagePopup.close` and hides its glyph", () => {
    expect(bar()).toMatch(
      /<button aria-label="Close" class="[^"]*" data-fo-language-popup-close="" type="button"><svg aria-hidden="true"[^>]*focusable="false"/u,
    );
  });

  it("lies over the top edge at 48 px, full width, card white with the rule and the md shadow", () => {
    const classes = classOf(bar(), /<section [^>]*>/u);
    for (const token of [
      "fixed",
      "top-0",
      "start-0",
      "end-0",
      "h-[48px]",
      "layer-banner",
      "bg-card",
      "border-b",
      "border-rule",
      "shadow-md",
      "text-sm",
    ]) {
      expect(classes, token).toContain(token);
    }
  });

  it("pads 16 px and 2 px on a phone, the page gutter and 8 px from md; gaps 10 and 16 px", () => {
    const classes = classOf(bar(), /<section [^>]*>/u);
    for (const token of [
      "ps-[16px]",
      "pe-[2px]",
      "gap-[10px]",
      "md:ps-(--gutter)",
      "md:pe-[8px]",
      "md:gap-[16px]",
    ]) {
      expect(classes, token).toContain(token);
    }
  });

  it("gives the link and the close 44 px targets, the close at the end with the ring inset 4 px", () => {
    const html = bar();
    expect(classOf(html, /<a [^>]*>/u)).toContain("min-h-[44px]");
    const close = classOf(html, /<button [^>]*>/u);
    for (const token of [
      "size-[44px]",
      "ms-auto",
      "rounded-full",
      "focus-visible:-outline-offset-4",
    ]) {
      expect(close, token).toContain(token);
    }
  });

  it("offers English (UK) with the English lead-in on /de for a British browser", () => {
    const html = bar("en-gb", copyFor("de", offerOnDe));
    expect(html).toContain('lang="en-GB">Also available in</span>');
    expect(html).toContain(
      'href="/en-gb" hrefLang="en-GB" lang="en-GB">English (UK)</a>',
    );
  });
});

/**
 * The island's first render, the decision it makes on mount, with the browser facts stubbed. The
 * loader imports it only in the browser, so its `useState` initialisers are where the decision
 * lives; `renderToStaticMarkup` runs them and nothing else (no effect, no listener).
 */
describe("the island opens only for the hinted, offered locale (clause 1)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function island(
    page: string,
    languages: readonly string[],
    cookie = "",
    alternates: string | null = null,
  ): string {
    vi.stubGlobal("window", {
      navigator: { languages },
      location: { protocol: "https:" },
    });
    vi.stubGlobal("document", {
      cookie,
      querySelector: () =>
        alternates === null ? null : { getAttribute: () => alternates },
    });
    const offer = page === "de" ? offerOnDe : offerOnEn;
    return renderToStaticMarkup(
      <LanguagePopupIsland
        candidates={fourCandidates}
        copy={copyFor(page, offer)}
        locale={page}
        offer={offer}
      />,
    );
  }

  it("shows Deutsch to a German browser on /en", () => {
    const html = island("en", ["de-DE", "de"]);
    expect(html).toContain('data-fo-language-option="de"');
    expect(html.match(/data-fo-language-option=/gu)).toHaveLength(1);
  });

  it("links the same page in that locale where the page rendered one (AC-49)", () => {
    const html = island(
      "en",
      ["de"],
      "",
      JSON.stringify({ de: "/de/blumen-verschicken/polen" }),
    );
    expect(html).toContain('href="/de/blumen-verschicken/polen"');
  });

  it("shows Polski, not Deutsch, to a Polish browser", () => {
    const html = island("en", ["pl-PL"]);
    expect(html).toContain('data-fo-language-option="pl"');
    expect(html).toContain('lang="pl">Wersja językowa:</span>');
  });

  it("shows nothing to an English, British or French browser on /en", () => {
    for (const languages of [["en-US"], ["en-GB"], ["fr-FR"]]) {
      expect(island("en", languages), languages.join()).toBe("");
    }
  });

  it("shows nothing once `fo_locale` is set, whatever the browser asks", () => {
    expect(island("en", ["de"], "fo_locale=en")).toBe("");
    expect(island("en", ["de"], "fo_locale=de")).toBe("");
  });

  it("treats a forged `fo_locale` as none", () => {
    expect(island("en", ["de"], "fo_locale=zz")).toContain(
      'data-fo-language-option="de"',
    );
  });

  it("shows English to an American browser on /de, and nothing to an Austrian one", () => {
    expect(island("de", ["en-US"])).toContain('data-fo-language-option="en"');
    expect(island("de", ["de-AT"])).toBe("");
  });

  it("fails closed when the browser facts throw", () => {
    vi.stubGlobal("window", {
      get navigator(): never {
        throw new Error("blocked");
      },
    });
    vi.stubGlobal("document", { cookie: "", querySelector: () => null });
    expect(
      renderToStaticMarkup(
        <LanguagePopupIsland
          candidates={fourCandidates}
          copy={copyFor("en", offerOnEn)}
          locale="en"
          offer={offerOnEn}
        />,
      ),
    ).toBe("");
  });
});

describe("barOutcome (the cookie each path writes)", () => {
  it("close and Esc remember the page's locale and hide the bar", () => {
    expect(barOutcome({ kind: "close" }, "en", "de")).toEqual({
      cookie: "en",
      open: false,
    });
  });

  it("choosing remembers the offered locale and leaves the navigation to the link", () => {
    expect(
      barOutcome({ kind: "choose", elsewhere: false }, "en", "de"),
    ).toEqual({ cookie: "de", open: true });
  });

  it("choosing into a new tab hides the bar here", () => {
    expect(barOutcome({ kind: "choose", elsewhere: true }, "en", "de")).toEqual(
      { cookie: "de", open: false },
    );
  });
});

describe("the island's wiring (pinned from source, comments removed)", () => {
  const source = readFileSync(
    resolve(
      import.meta.dirname,
      "../../src/modules/i18n/ui/LanguagePopupIsland.tsx",
    ),
    "utf8",
  )
    .replace(/\/\*[\s\S]*?\*\//gu, "")
    .replace(/(^|[^:])\/\/.*$/gmu, "$1");

  it("writes the outcome's cookie and applies its open state on every action", () => {
    expect(source).toMatch(
      /const outcome = barOutcome\(action, locale, offered\.code\);\s*writeLocaleCookie\(outcome\.cookie, candidates\);\s*setOpen\(outcome\.open\);/u,
    );
  });

  it("closes on Esc from anywhere while open, and on the close control", () => {
    expect(source).toMatch(
      /if \(event\.key === "Escape"\) act\(\{ kind: "close" \}\);/u,
    );
    expect(source).toMatch(
      /document\.addEventListener\("keydown", onKeyDown\)/u,
    );
    expect(source).toMatch(
      /onClose=\{\(\) => \{\s*act\(\{ kind: "close" \}\);\s*\}\}/u,
    );
  });

  it("chooses on the link's click without preventing the browser's own navigation", () => {
    expect(source).toMatch(
      /act\(\{ kind: "choose", elsewhere: opensElsewhere\(event\) \}\)/u,
    );
    expect(source).not.toMatch(
      /preventDefault|location\.(assign|replace)|location\.href\s*=/u,
    );
  });

  it("holds the consent gate while open and releases it when closed", () => {
    expect(source).toMatch(
      /useEffect\(\(\) => \{\s*syncLocaleGate\(open\);\s*\}, \[open\]\)/u,
    );
  });

  it("moves no focus: no `focus()` call and no `showModal()`", () => {
    expect(source).not.toMatch(/\.focus\(|showModal|autoFocus/u);
  });
});

describe("the old strip is gone (AC-28 (h))", () => {
  it("leaves no `LocaleSuggestionBanner*` file in the module", () => {
    const files = readdirSync(
      resolve(import.meta.dirname, "../../src/modules/i18n/ui"),
    );
    expect(files.filter((file) => file.startsWith("LocaleSuggestion"))).toEqual(
      [],
    );
  });
});

describe('the same path in every locale (A14 Shape: "a real `<a>` to the same path")', () => {
  const corridor = {
    en: "/en/send-flowers-to/poland",
    "en-gb": "/en-gb/send-flowers-to/poland",
    de: "/de/blumen-verschicken/polen",
  };

  it("links each locale to the page's own path there, not to its home", () => {
    const linked = linkedCandidates(fourCandidates, JSON.stringify(corridor));
    expect(linked.map((c) => [c.code, c.href])).toEqual([
      ["en", "/en/send-flowers-to/poland"],
      ["en-gb", "/en-gb/send-flowers-to/poland"],
      ["de", "/de/blumen-verschicken/polen"],
      // No such page in Polish: the locale home, never a 404.
      ["pl", "/pl"],
    ]);
  });

  it("keeps the homes when the page rendered no map, or a broken one", () => {
    const homes = popupCandidates().map((c) => c.href);
    expect(
      linkedCandidates(popupCandidates(), null).map((c) => c.href),
    ).toEqual(homes);
    expect(
      linkedCandidates(popupCandidates(), "{not json").map((c) => c.href),
    ).toEqual(homes);
  });

  it("refuses a path outside the locale's own prefix", () => {
    const linked = linkedCandidates(
      fourCandidates,
      JSON.stringify({ de: "https://evil.example/", pl: "/de/x", en: "/enx" }),
    );
    expect(linked.map((c) => c.href)).toEqual(["/en", "/en-gb", "/de", "/pl"]);
  });

  it("is fed by `LanguageAlternates`, which filters to launch locales under their own prefix", () => {
    expect(ALTERNATES_ATTRIBUTE).toBe(LANGUAGE_ALTERNATES_ATTRIBUTE);
    const html = renderToStaticMarkup(
      <LanguageAlternates paths={{ ...corridor, fr: "/fr/x", pl: "/de/x" }} />,
    );
    expect(html).toContain('<span hidden="" data-fo-language-alternates=');
    const raw = /data-fo-language-alternates="([^"]*)"/u.exec(html)?.[1] ?? "";
    expect(JSON.parse(raw.replaceAll("&quot;", '"'))).toEqual(corridor);
  });
});
