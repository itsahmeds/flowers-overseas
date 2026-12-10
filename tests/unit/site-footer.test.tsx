/**
 * T-11 (unit half) / AC-9, plus the AC-14 and §8 honesty rules the footer is the site-wide
 * surface for (TASK-049).
 *
 * Rendered with `react-dom/server` against the **real** `messages/en.json` through the same
 * provider the layout uses, so the asserted copy is the shipped copy and a key that does not
 * resolve fails here rather than in a browser.
 *
 * The four assertions that matter, each of which is a compliance statement rather than a
 * styling one:
 *
 *  1. while `company.registered` is false (a fixture since spec 041 A-founder-2026-10-23) the
 *     document contains **no** registry code, VAT id or address, and no bracketed placeholder
 *     from the design canvas either (AC-9, `plan/07` §6); the committed identity prints the
 *     colophon of spec 041 AC-36 (a) exactly, in four locales (T-38);
 *  2. `CompanySchema` refuses `registered: true` with a missing field, so the flag cannot be set
 *     without the data (AC-9's schema half; the fixture is rendered too, to prove the *other*
 *     direction: with all five fields the clauses appear);
 *  3. an unpublished link is **not drawn at all** — no `<a>`, no text, no heading over an empty
 *     column (AC-14 as spec 004 §14 A20 amends it; TASK-173);
 *  4. no payment method is named while none is `available`, and no logo image ships at all (§8).
 *
 * The parts that need a browser — the control re-opening the banner after TASK-051 wires it, the
 * form posting, the four locales — are `tests/e2e/footer.spec.ts`.
 */
import {
  REVIEW_POLICY_LINK_ID,
  REVIEWS_LINK_ID,
} from "../../src/modules/reviews/display.ts";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { NextIntlClientProvider } from "next-intl";

import {
  type Company,
  CompanySchema,
  COMPANY,
} from "../../src/config/company.ts";
import {
  availablePaymentMethods,
  PAYMENT_METHODS,
} from "../../src/config/payment-methods.ts";
import {
  ACCOUNT_LINK_ID,
  SITE_LINKS,
  SITE_LINK_GROUPS,
  type SiteLinkId,
  isPublished,
} from "../../src/config/site-links.ts";
import {
  loadMessages,
  MESSAGE_NAMESPACES,
} from "../../src/modules/i18n/messages.ts";
import { missingInfoPageLinkIds } from "../../src/modules/content/index.ts";
import { localePath } from "../../src/modules/i18n/routing.ts";
import {
  CONSENT_REOPEN_ATTRIBUTE,
  REMINDERS_ANCHOR,
  REMINDERS_ENDPOINT,
  SiteFooter,
} from "../../src/modules/ui/index.ts";
import {
  companyIdentity,
  footerView,
} from "../../src/modules/ui/layout/footerView.ts";

/** Another registered company (fixture): one with a VAT id issued, which ours has not. */
const REGISTERED = {
  tradingName: "Flowers Overseas",
  registered: true,
  legalName: "Example Kwiaty sp. z o.o.",
  registryName: "Krajowy Rejestr Sądowy",
  registrationNumber: "0000123456",
  vatId: "PL1234567890",
  address: {
    lines: ["ul. Przykładowa 1"],
    postalCode: "00-001",
    city: "Warszawa",
    countryIso2: "PL",
  },
  contact: COMPANY.contact,
  supportEmail: "help@example.com",
  descriptionKey: COMPANY.descriptionKey,
  operatedByKey: COMPANY.operatedByKey,
} as const;

/** The pre-registration state, now a fixture only (spec 041 §14 A-founder-2026-10-23). */
const UNREGISTERED = CompanySchema.parse({
  tradingName: COMPANY.tradingName,
  registered: false,
  contact: COMPANY.contact,
  descriptionKey: COMPANY.descriptionKey,
  operatedByKey: COMPANY.operatedByKey,
});

function render(node: React.ReactElement, locale = "en"): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={loadMessages(locale, MESSAGE_NAMESPACES)}
      timeZone="UTC"
    >
      {node}
    </NextIntlClientProvider>,
  );
}

/**
 * The footer as the locale layout composes it: every info page that does not exist in the locale
 * is `unavailable` (spec 041 AC-21; the imprint, terms and privacy wait for the company), and so
 * are spec 022a's two review links while no review is published and `reviews.invite` is off, the
 * seed's state (`missingReviewLinkIds()` with no database; TASK-373), and "Your account" while
 * `account.open` is off for the locale (`accountLinkShown()`; spec 018 AC-34, TASK-555).
 */
function layoutView(
  locale: string,
  blogIndexExists = false,
  accountOn = false,
  company: Company = COMPANY,
) {
  return footerView(locale, {
    company,
    unavailable: [
      ...missingInfoPageLinkIds(locale, { company }),
      REVIEWS_LINK_ID,
      REVIEW_POLICY_LINK_ID,
      // Spec 044 §2.8 (TASK-322): no published post in the locale, no Blog link.
      ...(blogIndexExists ? [] : ["blog"]),
      ...(accountOn ? [] : [ACCOUNT_LINK_ID]),
    ],
  });
}

const phase0 = render(<SiteFooter locale="en" view={layoutView("en")} />);
/** The committed identity without its support mailbox: the imprint, terms and privacy absent. */
const NO_MAILBOX: Company = CompanySchema.parse({
  ...COMPANY,
  supportEmail: undefined,
});
const unregistered = render(
  <SiteFooter
    locale="en"
    view={footerView("en", { company: UNREGISTERED, registered: false })}
  />,
);

describe("SiteFooter: the Phase-0 colophon", () => {
  it("is one `contentinfo` landmark and nothing nested inside another", () => {
    expect(phase0.match(/<footer/g)).toHaveLength(1);
    expect(phase0).not.toContain("<main");
  });

  it("renders the one link column with a page behind it, as a named nav, and no empty one", () => {
    // `Sending` keeps Destinations, Occasions, Delivery and payment and the guarantee; `Company`
    // gains How it works and Help and contact (spec 041, TASK-182). The legal row gains Cookies
    // and Withdrawal and refunds (TASK-183), then terms and privacy once the committed identity
    // carried the support mailbox (TASK-624, DEC-2). The language list is spec 003's nav.
    expect(phase0).toContain('aria-labelledby="footer-group-sending"');
    expect(phase0).toContain('aria-labelledby="footer-group-company"');
    expect(phase0).toContain('aria-label="Legal"');
    expect(phase0.match(/<nav/g)).toHaveLength(4);
  });

  it("prints the labels whose page exists, and none of the ones whose page does not", () => {
    for (const label of ["Sending", ">Destinations<", ">Occasions<"]) {
      expect(phase0, label).toContain(label);
    }
    // Built from the registry, not typed: every footer link with no page, and the heading of
    // every group left with none, must be absent from the colophon in every launch locale. Each
    // one looked like a link on the live site and went nowhere (2026-10-03; spec 004 §14 A20).
    // On an identity without the support mailbox, so the three gated pages are absent (the
    // committed one carries it since TASK-624, DEC-2, and has no footer page missing).
    for (const locale of ["en", "en-gb", "de", "pl"]) {
      const missing = new Set<string>(
        missingInfoPageLinkIds(locale, { company: NO_MAILBOX }),
      );
      const unpublished = SITE_LINKS.filter(
        (link) =>
          link.surfaces.includes("footer") &&
          (!isPublished(link.id) || missing.has(link.id)),
      );
      const emptyGroups = SITE_LINK_GROUPS.filter(
        (group) =>
          group.surface === "footer" &&
          group.linkIds.every(
            (id) => !isPublished(id as SiteLinkId) || missing.has(id),
          ),
      );
      // The set is not vacuous: the three pages that wait for the complete trader identity (spec
      // 041 §13 Q1) are in it in every locale. The for-florists entry left it when spec 011 published its
      // landing (TASK-210).
      expect(unpublished.map((link) => link.id)).toEqual(
        expect.arrayContaining(["imprint", "terms", "privacy"]),
      );
      expect(unpublished.map((link) => link.id)).not.toContain("for-florists");
      const html = render(
        <SiteFooter
          locale={locale}
          view={layoutView(locale, false, false, NO_MAILBOX)}
        />,
        locale,
      );
      const messages = loadMessages(locale, MESSAGE_NAMESPACES) as Record<
        string,
        unknown
      >;
      const keys = [
        ...unpublished.map((link) => link.labelKey ?? ""),
        ...emptyGroups.map((group) => group.headingKey),
      ];
      for (const key of keys) {
        const label = key
          .split(".")
          .reduce<unknown>(
            (node, part) =>
              typeof node === "object" && node !== null
                ? (node as Record<string, unknown>)[part]
                : undefined,
            messages,
          );
        expect(typeof label, `${locale} ${key}`).toBe("string");
        const escaped = String(label).replaceAll("&", "&amp;");
        expect(html, `${locale} ${key}`).not.toContain(`>${escaped}<`);
        expect(html, `${locale} ${key}`).not.toContain(`"${escaped}"`);
      }
    }
  });

  it("renders the language list and the cookie-settings control (AC-9)", () => {
    expect(phase0).toContain("Cookie settings");
    expect(phase0).toContain(CONSENT_REOPEN_ATTRIBUTE);
    // Spec 003's switcher, unchanged but for its list: the other shown locales as links, this one
    // as current (spec 003 §14 A-founder-2026-10-14c, AC-46); `de` and `pl` are shown since
    // TASK-636.
    for (const href of ["/en-gb", "/de", "/pl"]) {
      expect(phase0).toContain(`href="${href}"`);
    }
    expect(phase0).toContain('aria-current="page"');
  });
});

describe("AC-14 (spec 004 §14 A20): an unpublished target is not drawn at all", () => {
  it("renders an `<a>` for each published footer target and for nothing else (007 AC-20, 008 AC-20)", () => {
    const hrefs = [...phase0.matchAll(/href="([^"]*)"/g)].map(
      (match) => match[1],
    );
    // Every href in the footer belongs to the locale switcher (the shown locales), to the help
    // channel's WhatsApp link (spec 041 AC-34), or to a footer target
    // whose page exists: spec 007's all-destinations hub, and spec 008's occasions index from the
    // day TASK-113 built its route. No other `site-links.ts` row has a page, so no other row is a
    // link (spec 004 AC-14).
    const published = [
      localePath("en", "destinations"),
      localePath("en", "occasions"),
      // Spec 018's lookup, "Track an order" (TASK-339).
      localePath("en", "home", "track"),
      // Spec 041's trust pages (TASK-182).
      localePath("en", "delivery"),
      localePath("en", "guarantee"),
      localePath("en", "howItWorks"),
      localePath("en", "help"),
      // Spec 041's two legal pages that exist before registration (TASK-183).
      localePath("en", "legal", "cookies"),
      localePath("en", "legal", "cancellation"),
      // Spec 041's three pages gated on the complete trader identity, published once the
      // committed config carried the support mailbox (TASK-624, DEC-2).
      localePath("en", "imprint"),
      localePath("en", "legal", "terms"),
      localePath("en", "legal", "privacy"),
      // Spec 011's for-florists landing (TASK-210).
      localePath("en", "forFlorists"),
      // Spec 048's business page (TASK-479).
      localePath("en", "business"),
    ];
    expect(
      hrefs.filter(
        (href) =>
          href !== undefined &&
          !/^\/(?:en|en-gb|de|pl)$/.test(href) &&
          href !== "https://wa.me/12135925150" &&
          !published.includes(href),
      ),
    ).toEqual([]);
    for (const href of published) {
      expect(phase0).toContain(`href="${href}"`);
    }
  });

  it("publishes exactly the footer targets whose page exists (007 AC-20, 008 AC-20)", () => {
    const footerLinks = SITE_LINKS.filter((link) =>
      link.surfaces.includes("footer"),
    );
    expect(footerLinks.length).toBeGreaterThan(0);
    // The list is exact in both directions: publishing a sixth footer row, or dropping one of
    // these two, is a failing test rather than a link to a 404 in production.
    expect(
      footerLinks.filter((link) => link.published).map((l) => l.id),
    ).toEqual([
      // Spec 011's for-florists landing (TASK-210).
      "for-florists",
      "destinations",
      "occasions",
      // Spec 018 §5.3 "Chrome" (TASK-339): the lookup.
      "track-order",
      // Spec 018 §14 C.13 (TASK-555): permission; drawn only while `account.open` is on (AC-34).
      "account",
      // Spec 041's four trust links (TASK-182).
      "delivery-times",
      "guarantee",
      "how-it-works",
      // Spec 048's business page (TASK-479).
      "for-business",
      "help-and-contact",
      // Spec 041's five legal links (TASK-183). Published is permission: imprint, terms and
      // privacy are still drawn nowhere while their page does not exist (AC-21).
      "imprint",
      // Spec 044 §2.8 (TASK-322): permission, not existence; drawn only where a post exists.
      "blog",
      "terms",
      "privacy",
      "cookies",
      "withdrawal-and-refunds",
      // Spec 022a §5.3 "Footer" (TASK-373): drawn only while the page exists (data).
      "reviews",
      "review-policy",
    ]);
  });

  it("draws the Blog link exactly where the index exists (spec 044 AC-13)", () => {
    const withPost = render(
      <SiteFooter locale="en" view={layoutView("en", true)} />,
    );
    expect(withPost).toMatch(/<a [^>]*href="\/en\/blog"[^>]*>Blog<\/a>/u);
    expect(phase0).not.toContain('href="/en/blog"');
    expect(phase0).not.toMatch(/>Blog</u);
  });

  it("draws 'Your account' after 'Track an order' exactly while the account is on (spec 018 AC-34; TASK-555)", () => {
    const names = { en: "Your account", de: "Ihr Konto", pl: "Twoje konto" };
    for (const [locale, name] of Object.entries(names)) {
      const on = render(
        <SiteFooter locale={locale} view={layoutView(locale, false, true)} />,
        locale,
      );
      expect(on, locale).toMatch(
        new RegExp(
          `href="/${locale}/track"[^>]*>[^<]*</a></li><li><a href="/${locale}/account"[^>]*>${name}</a>`,
          "u",
        ),
      );
      const off = render(
        <SiteFooter locale={locale} view={layoutView(locale)} />,
        locale,
      );
      expect(off, locale).not.toContain(`href="/${locale}/account"`);
      expect(off, locale).not.toContain(`>${name}<`);
      // "Track an order" stays with the account off (AC-34).
      expect(off, locale).toContain(`href="/${locale}/track"`);
    }
  });

  it("draws nothing for a published row whose page does not exist in this locale", () => {
    // **Permission is not existence** (spec 008 AC-20, spec 004 AC-14; TASK-113). `occasions` is
    // published, but a locale with no occasion hub has no occasions index, so the layout marks
    // it `unavailable` — and since TASK-173 the colophon prints neither the href nor the word.
    const german = render(
      <SiteFooter
        locale="de"
        view={footerView("de", { unavailable: ["occasions"] })}
      />,
      "de",
    );
    expect(german).not.toContain(">Occasions<");
    expect(german).not.toContain(`href="${localePath("de", "occasions")}"`);
    expect(german).toContain(`href="${localePath("de", "destinations")}"`);
    // And a column left with no entry at all is gone, heading included.
    const empty = render(
      <SiteFooter
        locale="de"
        view={footerView("de", {
          unavailable: [
            "occasions",
            "destinations",
            "track-order",
            ACCOUNT_LINK_ID,
            "delivery-times",
            "guarantee",
          ],
        })}
      />,
      "de",
    );
    expect(empty).not.toContain('aria-labelledby="footer-group-sending"');
    expect(empty).not.toContain(">Sending<");

    // And the same registry row, in a locale where the page exists, is a link — one option, two
    // outcomes, so neither branch is dead.
    const english = render(<SiteFooter locale="en" view={footerView("en")} />);
    expect(english).toContain(`href="${localePath("en", "occasions")}"`);
  });

  it("renders a link the moment a target is published, with no template edit", () => {
    // The `links-populated` state of §5.3, reached the way 007 will reach it: a published target.
    // From an identity without the mailbox, where the imprint is not drawn (TASK-624, DEC-2).
    const view = layoutView("en", false, false, NO_MAILBOX);
    const populated = {
      ...view,
      columns: view.columns.map((group) => ({
        ...group,
        links: group.links.map((link) =>
          link.id === "imprint" ? { ...link, href: "/en/imprint" } : link,
        ),
      })),
    };
    const markup = render(<SiteFooter locale="en" view={populated} />);
    expect(markup).toContain('href="/en/imprint"');
    expect(markup).toContain(">Imprint<");
    // The control: the unpopulated view draws no imprint.
    expect(render(<SiteFooter locale="en" view={view} />)).not.toContain(
      ">Imprint<",
    );
  });
});

describe("AC-9: the company block tells the truth about a company that does not exist", () => {
  it("prints the trading name, the first-person description and the contact channel", () => {
    expect(phase0).toContain("Flowers Overseas");
    expect(phase0).toContain("We send flowers across Europe");
    expect(phase0).toContain("Help &amp; WhatsApp");
    // Spec 041 §14 A-founder-2026-10-14d clause 3 (AC-34): the help channel opens WhatsApp, with
    // no query string, and the footer carries no `tel:` link at all.
    expect(phase0).toContain('href="https://wa.me/12135925150"');
    expect(phase0).not.toContain("tel:");
    expect(phase0).not.toContain("wa.me/12135925150?");
    expect(phase0).toContain("+1 (213) 592-5150");
    // Founder copy batch, 2026-10-04: the support line replaces "Mon–Sat 8–20 CET"; spec 004
    // §14 round 2 P6 then takes out its em dash (TASK-428).
    expect(phase0).toContain(
      "Message us any time, 24/7. We reply within a few hours.",
    );
    expect(phase0).not.toContain("Mon–Sat");
  });

  it("prints the sign-off as decoration, in Fraunces italic and never Caveat (A21 clause 3)", () => {
    const signoff = phase0.slice(
      phase0.lastIndexOf("<p", phase0.indexOf("data-fo-footer-signoff")),
    );
    const tag = signoff.slice(0, signoff.indexOf(">") + 1);
    expect(tag).toContain('aria-hidden="true"');
    expect(tag).toContain("display-em");
    expect(tag).not.toContain("font-hand");
    expect(signoff).toContain(">With love, from wherever you are.</p>");
  });

  it("prints no registry code, VAT id or registered address while unregistered (fixture)", () => {
    for (const forbidden of [
      "Operated by",
      "LLC",
      "Secretary of State",
      "2026-002113883",
      "Gould",
      "82801",
    ]) {
      expect(unregistered, forbidden).not.toContain(forbidden);
    }
  });

  it("ships none of the canvas's bracketed placeholders", () => {
    for (const placeholder of [
      "[COMPANY LEGAL NAME]",
      "[REGISTERED ADDRESS]",
      "[REGISTRATION NO]",
    ]) {
      expect(phase0, placeholder).not.toContain(placeholder);
    }
    expect(phase0).not.toMatch(/\[[A-Z][A-Z ]+\]/);
  });

  it("rejects `registered: true` with a missing registry code (the schema half)", () => {
    const { registrationNumber, ...missing } = REGISTERED;
    expect(registrationNumber).not.toBe("");
    const result = CompanySchema.safeParse(missing);
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain(
      "registrationNumber",
    );
  });

  it("rejects a registry code set while `registered` is false", () => {
    const result = CompanySchema.safeParse({
      ...REGISTERED,
      registered: false,
    });
    expect(result.success).toBe(false);
  });

  it("prints the clauses for another registered company, and never its VAT id (fixture)", () => {
    const company = CompanySchema.parse(REGISTERED);
    const view = footerView("en", { company, registered: true });
    const markup = render(<SiteFooter locale="en" view={view} />);
    expect(markup).toContain(
      "Operated by Example Kwiaty sp. z o.o., ul. Przykładowa 1, 00-001 Warszawa, Poland, 0000123456.",
    );
    expect(companyIdentity("en", company, true)?.vatId).toBe("PL1234567890");
    expect(markup).not.toContain("PL1234567890");
  });

  it("keeps the message keys the component renders and the registry names in step", () => {
    // The component reads `company.description`/`company.operatedBy` through the view; if the
    // registry ever renamed them the copy would silently disappear, so the two are pinned.
    expect(COMPANY.descriptionKey).toBe("company.description");
    expect(COMPANY.operatedByKey).toBe("company.operatedBy");
    expect(COMPANY.contact.labelKey).toBe("company.support.label");
    expect(COMPANY.contact.hoursKey).toBe("company.support.hours");
  });
});

describe("§8: the payment colophon claims nothing", () => {
  it("names no method while none is available", () => {
    expect(availablePaymentMethods()).toEqual([]);
    for (const method of PAYMENT_METHODS) {
      expect(phase0, method.displayName).not.toContain(method.displayName);
    }
  });

  it("prints the one sentence that is true today, and no processor sentence (§14 A10)", () => {
    // First person, as §14 A5 asks of every sentence a buyer reads (TASK-084): *we* show them.
    expect(phase0).toContain(
      "We show the payment methods you can use at checkout.",
    );
    // A10: "processed by Stripe" renders only once a payment integration ships. Phase 0
    // processes no payment, so the sentence would claim a capability that does not exist.
    expect(phase0).not.toContain("Stripe");
  });

  it("ships no image at all — no logo, no badge; only our own mark and outlined wordmark", () => {
    expect(phase0).not.toContain("<img");
    expect(phase0.match(/<svg/g)).toHaveLength(2);
    expect(phase0).toContain("data-fo-wordmark");
  });

  it("names the methods the moment one becomes available, with no template edit", () => {
    const view = footerView("en", {
      paymentMethods: [
        {
          id: "visa",
          displayName: "Visa",
          kind: "card",
          markets: [],
          available: true,
          processor: "stripe",
          owningSpec: "013",
        },
      ],
    });
    const flipped = render(<SiteFooter locale="en" view={view} />);
    expect(flipped).toContain("Visa");
    // With a method available the integration has shipped, so the processor sentence appears.
    expect(flipped).toContain("Card payments are processed by Stripe");
    // The names *or* the placeholder, never both: with a method flipped, "shown at checkout"
    // would hedge a list that is right there (`/review 30` nit 1, the canvas's payment column).
    expect(flipped).not.toContain("shown at checkout");
  });
});

describe("Phase 0 AC 6: nothing fabricated", () => {
  it("renders no review, rating, star, testimonial or florist count", () => {
    for (const forbidden of [
      "★",
      "Trustpilot",
      "review",
      "Review",
      "rating",
      "Rating",
      "testimonial",
    ]) {
      expect(phase0, forbidden).not.toContain(forbidden);
    }
    // A florist *count*, not the word: the `For florists` link label is legitimate copy, and
    // `common.floristCount` stays unrendered (the TASK-040 carry-forward, spec §2).
    expect(phase0).not.toMatch(/\d+\s*florists?/i);
  });

  it("renders `TrustMarks` as nothing visible and no reserved box (§5.3)", () => {
    // The empty state is the *absence* of an element: the footer with marks is strictly longer.
    const populated = render(
      <SiteFooter
        locale="en"
        marks={[{ id: "example", name: "Example", licenceRef: "agreement-0" }]}
      />,
    );
    expect(populated.length).toBeGreaterThan(phase0.length);
    expect(populated).toContain("Example");
    expect(phase0).not.toContain("Example");
  });
});

describe("no control that does nothing (spec 004 §14 A20, A21 clause 1)", () => {
  it("renders no occasion-reminder form: its endpoint stores and sends nothing", () => {
    for (const control of [
      "<form",
      "<input",
      REMINDERS_ENDPOINT,
      REMINDERS_ANCHOR,
    ]) {
      expect(phase0, control).not.toContain(control);
    }
    expect(phase0).not.toContain("Occasion reminders");
    expect(phase0).not.toContain("Remind me");
    // The one control left is the consent re-open button, which does something.
    expect([...phase0.matchAll(/<button/g)]).toHaveLength(1);
  });
});

describe("the v2 colophon's look (chrome artboards, A21)", () => {
  it("carries the footer's airmail edge on paper-2", () => {
    const footer = phase0.slice(0, phase0.indexOf(">") + 1);
    expect(footer).toContain("airmail-edge-footer");
    expect(footer).toContain("bg-surface-raised");
  });

  it("draws the logo named by the outlined wordmark, and links no document to its own home (A21 clause 3, spec 003 AC-6)", () => {
    for (const locale of ["en", "de"] as const) {
      const html = render(<SiteFooter locale={locale} />, locale);
      const logo = html.slice(html.indexOf("data-fo-footer-logo"));
      expect(logo.slice(0, logo.indexOf("</div>"))).toContain(
        `role="img" aria-label="${COMPANY.tradingName}"`,
      );
      // The masthead lockup is the one home link a document may carry; the footer adds none.
      expect(html).not.toContain(`href="${localePath(locale, "home")}"`);
    }
    expect(phase0).not.toContain(`>${COMPANY.tradingName}<`);
  });

  it("gives every footer link the 44 px target", () => {
    const own = [...phase0.matchAll(/<a\s[^>]*>/g)]
      .map((match) => match[0])
      .filter((tag) => !tag.includes('class="underline"'));
    expect(own.length).toBeGreaterThan(0);
    for (const tag of own) {
      expect(tag, tag).toContain("min-h-(--target-min)");
    }
    // The language list's links get it from their wrapper.
    expect(phase0).toContain("[&amp;_a]:min-h-(--target-min)");
  });

  it("prints the German footer in German (reviewed: false drafts)", () => {
    const de = render(<SiteFooter locale="de" />, "de");
    for (const word of [
      "Versand",
      "Zielländer",
      "Cookie-Einstellungen",
      "Zahlung",
    ]) {
      expect(de, word).toContain(word);
    }
    for (const word of ["Sending", "Cookie settings", "Payment"]) {
      expect(de, word).not.toContain(`>${word}<`);
    }
  });
});

describe("logical CSS and tokens only (AC-1, AC-5)", () => {
  const markup = [
    phase0,
    render(<SiteFooter locale="pl" />, "pl"),
    render(<SiteFooter locale="de" />, "de"),
  ].join("\n");

  it("emits no physical utility", () => {
    for (const physical of [
      /\bml-/,
      /\bmr-/,
      /\bpl-/,
      /\bpr-/,
      /\bleft-/,
      /\bright-/,
      /\btext-left\b/,
      /\btext-right\b/,
      /\bborder-l\b/,
      /\bborder-r\b/,
    ]) {
      expect(markup, String(physical)).not.toMatch(physical);
    }
  });

  it("emits no colour literal", () => {
    expect(markup).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(markup).not.toMatch(/(?<![a-z])(?:rgba?|hsla?)\s*\(/);
  });
});

describe("spec 004 §14 A22 clause 1: our florist in the present tense (en)", () => {
  it("prints the about sentence with the florist in the present tense, and no future form", () => {
    const messages = loadMessages("en", ["company"]) as {
      company: { description: string };
    };
    const sentence = messages.company.description;
    expect(phase0).toContain(sentence.replaceAll("'", "&#x27;"));
    // "makes … hands", never "will make" or "will hand" (PR 172 review R2, breaker hole H3). The
    // de/pl drafts' tense is a translation-review matter, so only en is pinned here.
    expect(sentence).toMatch(/\bmakes\b/u);
    expect(sentence).toMatch(/\bhands\b/u);
    expect(sentence).not.toMatch(/\bwill\b|\bgoing to\b|'ll\b/iu);
  });
});

describe("T-38 / spec 041 AC-36 (a), (e): the committed identity's colophon", () => {
  // `company.operatedBy`'s lead-in per locale: de and pl are the machine translation of PR 835.
  const leadIn: Record<string, string> = {
    en: "Operated by",
    "en-gb": "Operated by",
    de: "Betrieben von",
    pl: "Operatorem serwisu jest",
  };
  const colophon = (locale: string, view = layoutView(locale)): string => {
    const markup = render(<SiteFooter locale={locale} view={view} />, locale);
    const match = new RegExp(`${leadIn[locale]} [^<]*\\.`, "u").exec(markup);
    return match?.[0] ?? "";
  };
  const country: Record<string, string> = {
    en: "United States",
    "en-gb": "United States",
    de: "Vereinigte Staaten",
    pl: "Stany Zjednoczone",
  };

  it.each(Object.entries(country))(
    "%s: the colophon is the LLC, its one-line address and its number, with no VAT clause",
    (locale, name) => {
      expect(colophon(locale)).toBe(
        `${leadIn[locale]} Flowers Overseas LLC, 30 N Gould St Ste R, Sheridan, WY 82801, ${name}, 2026-002113883.`,
      );
      expect(
        render(
          <SiteFooter locale={locale} view={layoutView(locale)} />,
          locale,
        ),
      ).not.toMatch(/VAT|USt|NIP/u);
    },
  );

  it("takes the country name from Intl.DisplayNames, not from copy", () => {
    for (const [locale, name] of Object.entries(country)) {
      const tag = locale === "en-gb" ? "en-GB" : locale;
      expect(
        new Intl.DisplayNames([tag], { type: "region" }).of("US"),
        locale,
      ).toBe(name);
    }
  });

  it("prints the colophon although no VAT id is issued (the removed `vatId` guard)", () => {
    expect(COMPANY.vatId).toBeUndefined();
    expect(companyIdentity("en")).toEqual({
      legalName: "Flowers Overseas LLC",
      address: "30 N Gould St Ste R, Sheridan, WY 82801, United States",
      registrationNumber: "2026-002113883",
      registryName: "Wyoming Secretary of State",
    });
  });

  it("follows a `legalName` fixture, and a `vatId` fixture leaves the colophon unchanged", () => {
    const renamed = CompanySchema.parse({
      ...COMPANY,
      legalName: "Renamed Flowers LLC",
    });
    expect(colophon("en", footerView("en", { company: renamed }))).toBe(
      "Operated by Renamed Flowers LLC, 30 N Gould St Ste R, Sheridan, WY 82801, United States, 2026-002113883.",
    );
    const withVat = CompanySchema.parse({ ...COMPANY, vatId: "PL1234567890" });
    expect(colophon("en", footerView("en", { company: withVat }))).toBe(
      colophon("en"),
    );
  });
});
