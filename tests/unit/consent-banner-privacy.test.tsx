/**
 * Spec 041 §2 "The consent banner before the privacy notice exists", AC-29 / T-31, the server half
 * of the switch (TASK-626, sweep finding DEC-2b): once the privacy notice exists, the banner the
 * layout mounts carries `consent.privacyLink` to that locale's privacy URL instead of the
 * controller sentence. `consentView()` already chose correctly when handed a `privacyHref`
 * (`tests/unit/consent-view.test.ts`); what this file pins is that `ConsentBanner` hands it one.
 *
 * `src/modules/ui` may not read `src/modules/content`, so the banner decides from
 * `isTraderIdentityComplete()` and composes the URL with `localePath()`. The oracle here is the
 * content module's own predicate and path, `infoPageExists("privacy", locale)` and
 * `infoPagePath("privacy", locale)`, in every routable locale: the day a locale ships without a
 * privacy file, this file says the banner would link to a 404.
 *
 * The trader identity is toggled through a mock of `isTraderIdentityComplete`, which the content
 * module reads too, so both sides of each comparison see the same company.
 */
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { infoPageExists, infoPagePath } from "../../src/modules/content";
import { routableLocaleCodes } from "../../src/modules/i18n";
import { resolveCatalogue } from "../../src/modules/i18n/messages";
import { ConsentBanner } from "../../src/modules/ui/consent/ConsentBanner";
import type { ConsentView } from "../../src/modules/ui/consent/consentTypes";

const identity = vi.hoisted(() => ({ complete: true }));

vi.mock("../../src/config/company", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/config/company")>();
  return {
    ...actual,
    isTraderIdentityComplete: () => identity.complete,
  };
});

afterEach(() => {
  identity.complete = true;
});

/**
 * The view `ConsentBanner` hands its loader in `locale`. The banner is called inside a probe
 * component so its hooks run in a render, under the provider the test harness needs (see
 * `tests/unit/app-shell.test.tsx` on why Vitest gets next-intl's client hooks).
 */
function bannerView(locale: string): ConsentView {
  let view: ConsentView | undefined;
  function Probe(): null {
    const element = ConsentBanner({ prompt: true }) as ReactElement<{
      view: ConsentView;
    }>;
    view = element.props.view;
    return null;
  }
  renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={resolveCatalogue(locale)}
      timeZone="UTC"
    >
      <Probe />
    </NextIntlClientProvider>,
  );
  if (view === undefined) throw new Error("ConsentBanner rendered no view");
  return view;
}

describe("the consent banner's privacy link (spec 041 AC-29)", () => {
  it("links the English privacy notice once the trader identity is complete", () => {
    // The link's text is `consentView()`'s and is asserted in `consent-view.test.ts`.
    expect(bannerView("en").controller).toMatchObject({
      kind: "privacyLink",
      href: "/en/legal/privacy",
    });
  });

  it.each(routableLocaleCodes())(
    "in %s, links exactly where the privacy notice exists",
    (locale) => {
      expect(infoPageExists("privacy", locale)).toBe(true);
      const controller = bannerView(locale).controller;
      expect(controller.kind).toBe("privacyLink");
      expect(controller.kind === "privacyLink" && controller.href).toBe(
        infoPagePath("privacy", locale),
      );
    },
  );

  it.each(routableLocaleCodes())(
    "in %s, keeps the controller sentence and no link before the identity is complete",
    (locale) => {
      identity.complete = false;
      expect(infoPageExists("privacy", locale)).toBe(false);
      expect(bannerView(locale).controller.kind).toBe("sentence");
    },
  );
});
