/**
 * T-34 (unit half) and T-35 (readiness half): the locale and site-link switches over the file
 * registries (spec 012b §2.9, AC-34, AC-35; TASK-304).
 *
 *  - `locale.en-gb` off: `en-gb` leaves the offered locales, the indexable set and every hreflang
 *    cluster, and is still a launch locale (routed, so `/en-gb` answers 200 with `noindex`); on
 *    again, all three return. The `x-default` locale ignores a switch;
 *  - `link.{id}` overrides `isPublished()` both ways, and a key nobody toggled follows the file;
 *  - a link switch turned on is refused while no URL of its target is a page now;
 *  - migration `0068` seeds exactly the registry's switch keys, each with its file default.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  LINK_OVERLAY_FLAGS,
  LOCALE_OVERLAY_FLAGS,
  overlayFileValue,
} from "../../src/config/feature-flags.ts";
import { isPublished } from "../../src/config/site-links.ts";
import {
  installSiteOverlay,
  siteOverlayFromRows,
  uninstallSiteOverlay,
} from "../../src/config/site-overlays.ts";
import {
  LINK_TARGET_MISSING,
  siteOverlayMissing,
} from "../../src/modules/admin/overlays.ts";
import {
  alternatesFor,
  isLocaleIndexable,
  launchLocales,
  shownLocales,
} from "../../src/modules/i18n/index.ts";

const codes = (list: readonly { code: string }[]) => list.map((l) => l.code);
const hreflangCodes = () =>
  alternatesFor({ pageType: "home" }, { baseUrl: "https://example.test" }).map(
    (page) => new URL(page.url).pathname.split("/")[1],
  );

afterEach(() => {
  uninstallSiteOverlay();
});

describe("AC-34: locale.{code} over `shown`", () => {
  it("off takes en-gb out of the switcher, indexability and hreflang, and keeps it routed", () => {
    // `en-gb`'s own review share decides its indexability; the switch can only take it away.
    const indexable = isLocaleIndexable("en-gb");
    const inHreflang = hreflangCodes().includes("en-gb");
    expect(codes(shownLocales())).toContain("en-gb");

    installSiteOverlay(
      siteOverlayFromRows([{ key: "locale.en-gb", enabled: false }]),
    );

    expect(codes(shownLocales())).not.toContain("en-gb");
    expect(isLocaleIndexable("en-gb")).toBe(false);
    expect(hreflangCodes()).not.toContain("en-gb");
    expect(codes(launchLocales())).toContain("en-gb");

    installSiteOverlay(
      siteOverlayFromRows([{ key: "locale.en-gb", enabled: true }]),
    );
    expect(codes(shownLocales())).toContain("en-gb");
    expect(isLocaleIndexable("en-gb")).toBe(indexable);
    expect(hreflangCodes().includes("en-gb")).toBe(inHreflang);
  });

  it("off hides a shown launch locale, and on offers it again", () => {
    // `de` is shown in the file since TASK-636 (spec 003 §14 A-orchestrator-2026-12-10c item 5).
    expect(codes(shownLocales())).toContain("de");
    installSiteOverlay(
      siteOverlayFromRows([{ key: "locale.de", enabled: false }]),
    );
    expect(codes(shownLocales())).not.toContain("de");
    expect(codes(launchLocales())).toContain("de");
    installSiteOverlay(
      siteOverlayFromRows([{ key: "locale.de", enabled: true }]),
    );
    expect(codes(shownLocales())).toContain("de");
  });

  it("ignores a switch on the x-default locale", () => {
    installSiteOverlay(
      siteOverlayFromRows([{ key: "locale.en", enabled: false }]),
    );
    expect(codes(shownLocales())).toContain("en");
  });
});

describe("AC-35: link.{id} over `published`", () => {
  it("overrides isPublished both ways, and the file decides an untoggled key", () => {
    expect(isPublished("terms")).toBe(true);
    installSiteOverlay(
      siteOverlayFromRows([{ key: "link.terms", enabled: false }]),
    );
    expect(isPublished("terms")).toBe(false);
    expect(isPublished("privacy")).toBe(true);
    installSiteOverlay(
      siteOverlayFromRows([{ key: "link.terms", enabled: true }]),
    );
    expect(isPublished("terms")).toBe(true);
  });

  it("refuses turning a link on while its page does not exist", async () => {
    expect(
      await siteOverlayMissing("link.terms", () => Promise.resolve(false)),
    ).toEqual([LINK_TARGET_MISSING]);
    expect(
      await siteOverlayMissing("link.terms", () => Promise.resolve(true)),
    ).toEqual([]);
    expect(
      await siteOverlayMissing("link.no-such-link", () =>
        Promise.resolve(true),
      ),
    ).toEqual([LINK_TARGET_MISSING]);
    expect(
      await siteOverlayMissing("locale.de", () => Promise.resolve(false)),
    ).toEqual([]);
  });
});

describe("migrations 0068 and 0069 seed the switch keys", () => {
  it("has one row per registered switch, with its file default", () => {
    // 0068 seeds the switches of its day; 0069 (TASK-555) the `account` link spec 018 adds.
    const text = [
      "0068_cms_overlays_editors.sql",
      "0069_account_link_switch.sql",
    ]
      .map((file) =>
        readFileSync(
          resolve(import.meta.dirname, "../../db/migrations", file),
          "utf8",
        ),
      )
      .join("\n");
    const seeded = new Map(
      [
        ...text.matchAll(
          /\('((?:locale|link)\.[a-z0-9-]+)', '(?:[^']|'')*', (true|false)\)/gu,
        ),
      ].map((match) => [match[1], match[2] === "true"] as const),
    );
    const registered = [...LOCALE_OVERLAY_FLAGS, ...LINK_OVERLAY_FLAGS].map(
      (flag) => flag.key,
    );
    expect([...seeded.keys()].sort()).toEqual([...registered].sort());
    // Switches whose file value changed after 0068 seeded them. The seeded default is what the
    // flag row shows nobody: an untoggled switch follows its file in the overlay and in
    // `/admin/flags` alike (`overlayFileValue` first), so no migration follows a file flip.
    const flippedSince: Readonly<Record<string, boolean>> = {
      // TASK-636: `de` and `pl` shown (spec 003 §14 A-orchestrator-2026-12-10c item 5).
      "locale.de": false,
      "locale.pl": false,
    };
    for (const key of registered) {
      expect(seeded.get(key), key).toBe(
        flippedSince[key] ?? overlayFileValue(key),
      );
    }
    expect(overlayFileValue("locale.de")).toBe(true);
    expect(overlayFileValue("locale.pl")).toBe(true);
  });
});
