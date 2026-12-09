/**
 * The info pages as the application reads them (spec 041 §2, §5.2, AC-2; TASK-182).
 *
 * `infoPageExists()` is **the** existence predicate: the route params, the sitemap, the site-link
 * resolver and every in-body link call it, so deleting one content file removes that page's URL,
 * its sitemap entry, its footer link and every link to it, with no other change (AC-2). A page
 * with `requiresRegistration` (imprint, terms, privacy) exists only once
 * `isTraderIdentityComplete()` is true (the company registered, with its support mailbox),
 * whatever files are committed (§13 Q1; §14 A-founder-2026-10-23 clause 1).
 *
 * `infoPageView()` is the single view model the page, its JSON-LD, its metadata and the sitemap
 * read. It reads no cookie, no header and no clock: every visitor gets the same page.
 */
import {
  type Company,
  COMPANY,
  isTraderIdentityComplete,
  whatsappHref,
} from "@/config/company";
import { anyDeliveryDatesOpen } from "@/config/countries";
import type { LocaleCode } from "@/config/locales";
import {
  INFO_PAGE_IDS,
  type InfoPageId,
  infoPage,
  infoPageSegments,
} from "@/config/info-pages";
import {
  availablePaymentMethods,
  type PaymentMethod,
} from "@/config/payment-methods";

import { destinationsHubHref, hubView } from "../geo/index.ts";
import {
  formatAddressLine,
  getFileReviewIndex,
  launchLocaleCodes,
  localePath,
  routableLocale,
  routableLocaleCodes,
} from "../i18n/index.ts";

import { parseInfoFile, type ParsedInfoFile } from "./parse.ts";
import {
  type InfoContentProvider,
  staticInfoContentProvider,
} from "./provider.ts";
import type {
  FloristLabels,
  HonestyAllow,
  InfoLinkTarget,
  InfoPageContent,
  InfoSectionBlock,
  InfoSectionScreen,
} from "./schemas.ts";

/** What a caller may substitute: a fixture provider, a company, the registration flag. */
export interface InfoPageOptions {
  readonly provider?: InfoContentProvider;
  readonly company?: Company;
  /**
   * The gate's answer for the three pages that wait for the company, overriding
   * `isTraderIdentityComplete(company)`; and, on the about page, whether the company block shows
   * the registered identity. A test fixture's switch, never a second flag in the application.
   */
  readonly registered?: boolean;
  /** `anyDeliveryDatesOpen()` unless a test hands in the other answer (AC-6). */
  readonly datesOpen?: boolean;
  /** The payment-method registry (AC-14's one-method fixture). */
  readonly paymentMethods?: readonly PaymentMethod[];
  /** Resolves a country's `nameKey` to its name, for the destination table's collation. */
  readonly nameOf?: (nameKey: string) => string;
}

const parsedCache = new WeakMap<
  InfoContentProvider,
  {
    readonly index: ReturnType<typeof getFileReviewIndex>;
    readonly files: ReadonlyMap<string, ParsedInfoFile>;
  }
>();

function fileKey(pageId: string, locale: string): string {
  return `${pageId}/${locale}`;
}

/**
 * Every file of a provider, parsed once. A file that does not parse **throws**, naming the file
 * and the field: at build time that fails the build (AC-3), which is the point of parsing there.
 */
export function parsedInfoFiles(
  provider: InfoContentProvider = staticInfoContentProvider,
): ReadonlyMap<string, ParsedInfoFile> {
  // A file's review is the review ledger's answer for its exact text (spec 012b §2.9), so the
  // parse is cached per provider and per ledger index in force.
  const index = getFileReviewIndex();
  const cached = parsedCache.get(provider);
  if (cached?.index === index) return cached.files;
  const map = new Map<string, ParsedInfoFile>();
  for (const file of provider.files()) {
    const result = parseInfoFile(file.path, file.source, (path, locale, text) =>
      index.reviewed("info_page_file", path, locale, text),
    );
    if (!result.ok) {
      const lines = result.issues.map(
        (issue) => `${issue.file} [${issue.field}] ${issue.message}`,
      );
      throw new Error(`info content does not parse:\n${lines.join("\n")}`);
    }
    map.set(fileKey(result.file.pageId, result.file.locale), result.file);
  }
  parsedCache.set(provider, { index, files: map });
  return map;
}

/**
 * The locale whose content files a URL prefix reads: the prefix itself for a launch locale, and
 * the x-default locale for a **pseudo-locale** (`/en-XA`, `/ar-XB`), exactly as a corridor guide
 * reads it (`contentLocaleOf()` in `src/modules/geo/corridor.ts`). The pseudo catalogue rewrites the
 * chrome strings and nothing else, so a pseudo info page is the English page inside pseudo chrome:
 * what the RTL screenshot has to show (spec 041 §7 "RTL", T-28). It is never indexed or announced:
 * a pseudo-locale is not a launch locale, so it is in no hreflang cluster and no sitemap, and the
 * production env schema refuses the flag that routes it at all. `undefined` for any other code.
 */
export function infoContentLocale(locale: string): string | undefined {
  const config = routableLocale(locale);
  if (config === undefined) return undefined;
  if (!config.isPseudo) return config.code;
  return config.fallbackCode ?? undefined;
}

/**
 * Whether a content file's own locale writes in the source language (`en` and `en-gb`, the files
 * the founder approves). Every other file is a translation of them, the `de` and `pl` drafts.
 */
export function isSourceContentLocale(contentLocale: string): boolean {
  return contentLocale === "en" || contentLocale.startsWith("en-");
}

/**
 * `infoPages.status.untranslated` renders under the `<h1>` exactly when the file a page renders
 * is a translation (not `en`/`en-gb`) that nobody has checked yet (spec 041 §2 "Untranslated
 * draft", AC-23). A pseudo-locale reads the English file, so it never carries the line.
 */
export function isUntranslatedDraft(
  contentLocale: string,
  reviewed: boolean,
): boolean {
  return !reviewed && !isSourceContentLocale(contentLocale);
}

/** The trust content a locale renders, following `extends: en`; `undefined` when there is none. */
export function trustContent(
  pageId: InfoPageId,
  locale: string,
  provider: InfoContentProvider = staticInfoContentProvider,
): InfoPageContent | undefined {
  const files = parsedInfoFiles(provider);
  const own = infoContentLocale(locale) ?? locale;
  const file = files.get(fileKey(pageId, own));
  if (file === undefined) return undefined;
  if (file.kind === "trust") return file.content;
  if (file.kind === "extends") {
    const parent = files.get(fileKey(pageId, file.parent));
    return parent?.kind === "trust" ? parent.content : undefined;
  }
  return undefined;
}

/** True when a parsed file (or the parent it extends) exists for the page in the locale. */
function hasContent(
  pageId: InfoPageId,
  locale: string,
  provider: InfoContentProvider,
): boolean {
  const files = parsedInfoFiles(provider);
  const own = infoContentLocale(locale);
  if (own === undefined) return false;
  const file = files.get(fileKey(pageId, own));
  if (file === undefined) return false;
  if (file.kind !== "extends") return true;
  const parent = files.get(fileKey(pageId, file.parent));
  return parent !== undefined && parent.kind !== "extends";
}

/**
 * **The** existence predicate (AC-2): a parsed content file exists for the page in a routable
 * locale and, for a page with `requiresRegistration`, the trader identity is complete.
 */
export function infoPageExists(
  pageId: InfoPageId,
  locale: string,
  options: InfoPageOptions = {},
): boolean {
  if (routableLocale(locale) === undefined) return false;
  const entry = infoPage(pageId);
  // Spec 011's apply and sent pages carry no content file: they exist exactly where their parent
  // does, so deleting the landing's file removes the whole florists set in that locale.
  if (entry.prose === false && entry.parent !== undefined) {
    return infoPageExists(entry.parent, locale, options);
  }
  const identity =
    options.registered ?? isTraderIdentityComplete(options.company ?? COMPANY);
  if (entry.requiresRegistration && !identity) return false;
  return hasContent(
    pageId,
    locale,
    options.provider ?? staticInfoContentProvider,
  );
}

/** The page's path in a locale, composed by `localePath()` (spec 041 §6). */
export function infoPagePath(pageId: InfoPageId, locale: string): string {
  const { segmentKey, leaves } = infoPageSegments(pageId, locale);
  return localePath(locale, segmentKey, ...leaves);
}

export interface InfoPageRef {
  readonly pageId: InfoPageId;
  readonly locale: string;
}

/**
 * The `site-links.ts` ids whose info page does not exist in this locale (spec 041 AC-21): the
 * document layout hands them to the footer, which then draws no entry for them, exactly as an
 * unpublished row is not drawn. `src/modules/ui` may not read this module, so the layout composes.
 */
export function missingInfoPageLinkIds(
  locale: string,
  options: InfoPageOptions = {},
): readonly string[] {
  return INFO_PAGE_IDS.flatMap((pageId) => {
    const linkId = infoPage(pageId).siteLinkId;
    if (linkId === undefined) return [];
    return infoPageExists(pageId, locale, options) ? [] : [linkId];
  });
}

/** The page in each launch locale where it exists: what the language links offer. */
export function infoPageAlternatePaths(
  pageId: InfoPageId,
  options: InfoPageOptions = {},
): Readonly<Record<string, string>> {
  return Object.fromEntries(
    launchLocaleCodes()
      .filter((code) => infoPageExists(pageId, code, options))
      .map((code) => [code, infoPagePath(pageId, code)]),
  );
}

/**
 * The page's own `reviewed` flag in a locale, read from the file it renders (following `extends:
 * en`); `undefined` where the page does not exist. The copy flag, not the legal `lawyerReviewed`.
 */
export function infoPageFileReviewed(
  pageId: InfoPageId,
  locale: string,
  options: InfoPageOptions = {},
): boolean | undefined {
  if (!infoPageExists(pageId, locale, options)) return undefined;
  const provider = options.provider ?? staticInfoContentProvider;
  const files = parsedInfoFiles(provider);
  const own = infoContentLocale(locale) ?? locale;
  const file = files.get(fileKey(pageId, own));
  const resolved =
    file?.kind === "extends" ? files.get(fileKey(pageId, file.parent)) : file;
  if (resolved === undefined || resolved.kind === "extends") return undefined;
  return resolved.content.reviewed;
}

/**
 * The hreflang source (spec 041 §6 "hreflang", AC-18): the language links' set, less every
 * translation nobody has checked yet. A `de` or `pl` draft appears in no alternate set while it
 * is unreviewed, whatever its locale's own gate says; `alternatesFor()` then also drops every
 * locale that is not indexable. The source-language files (`en`, `en-gb`) form the cluster as
 * TASK-182 shipped it.
 */
export function infoPageHreflangPaths(
  pageId: InfoPageId,
  options: InfoPageOptions = {},
): Readonly<Record<string, string>> {
  return Object.fromEntries(
    Object.entries(infoPageAlternatePaths(pageId, options)).filter(
      ([code]) =>
        !isUntranslatedDraft(
          infoContentLocale(code) ?? code,
          infoPageFileReviewed(pageId, code, options) ?? false,
        ),
    ),
  );
}

/** Every (page, locale) that exists, in locale then registry order. */
export function listInfoPages(
  options: InfoPageOptions = {},
): readonly InfoPageRef[] {
  const pages: InfoPageRef[] = [];
  for (const locale of routableLocaleCodes()) {
    for (const pageId of INFO_PAGE_IDS) {
      if (infoPageExists(pageId, locale, options))
        pages.push({ pageId, locale });
    }
  }
  return pages;
}

/** The top-level page whose segment this is in the locale, if any (the resolver's question). */
export function infoPageForSegment(
  locale: string,
  segment: string,
): InfoPageId | undefined {
  return INFO_PAGE_IDS.find(
    (pageId) =>
      infoPageSegments(pageId, locale).leaves.length === 0 &&
      infoPagePath(pageId, locale) === `/${locale}/${segment}`,
  );
}

/**
 * The page nested under a top-level page whose path this is, if any: spec 011's walkthrough,
 * `/{locale}/{forFlorists}/{leaf}` (TASK-210). The resolver's depth-3 question.
 */
export function infoPageForPath(
  locale: string,
  segments: readonly string[],
): InfoPageId | undefined {
  const path = `/${[locale, ...segments].join("/")}`;
  return INFO_PAGE_IDS.find(
    (pageId) =>
      infoPage(pageId).parent !== undefined &&
      infoPage(pageId).family === "florists" &&
      infoPagePath(pageId, locale) === path,
  );
}

/**
 * The legal document whose path this is in the locale, if any: `/{locale}/{legal}/{leaf}`, the
 * resolver's question at depth 3 (spec 041 §2 "Top-level segments": the four legal documents are
 * leaves under the `legal` segment).
 */
export function infoPageForLeaf(
  locale: string,
  segment: string,
  leaf: string,
): InfoPageId | undefined {
  // A page nested under another page (spec 011's walkthrough) is `infoPageForPath()`'s question.
  return INFO_PAGE_IDS.find(
    (pageId) =>
      infoPage(pageId).parent === undefined &&
      infoPageSegments(pageId, locale).leaves.length === 1 &&
      infoPagePath(pageId, locale) === `/${locale}/${segment}/${leaf}`,
  );
}

/* -------------------------------------------------------------------------- */
/* The view model.                                                            */
/* -------------------------------------------------------------------------- */

export interface InfoSectionView {
  readonly id: string;
  readonly heading: string;
  readonly paragraphs: readonly string[];
  readonly items: readonly { readonly title: string; readonly text: string }[];
  /** A plain list of sentences (spec 011's landing); empty elsewhere. */
  readonly bullets: readonly string[];
  readonly ordered: boolean;
  readonly block: InfoSectionBlock | undefined;
  /** A walkthrough step's inbox screen and its caption (spec 011 AC-3). */
  readonly screen: InfoSectionScreen | undefined;
  readonly caption: string | undefined;
}

/** A country guide the florists' landing links to: one that exists in this locale (AC-9). */
export interface GuideLinkView {
  readonly iso2: string;
  readonly nameKey: string;
  readonly href: string;
}

export interface InfoLinkView {
  readonly to: InfoLinkTarget;
  readonly label: string;
  readonly href: string;
}

/** The help page's contact block (spec 041 §2 "Help and contact", AC-12, AC-34). */
export interface ContactView {
  readonly phoneDisplay: string;
  /** `tel:` from the E.164 value; the printed number keeps its call link (§2 L78). */
  readonly telHref: string;
  /** `https://wa.me/…` from the E.164 value, no query; absent when `whatsapp` is false. */
  readonly whatsappHref: string | undefined;
  /** Present only once `company.ts` has one (§13 Q2): never an empty slot. */
  readonly supportEmail: string | undefined;
  /** The privacy notice, only where it exists in this locale. */
  readonly privacyHref: string | undefined;
}

/**
 * The about page's company block (spec 041 §2 "Unregistered company", AC-11). It carries no
 * person's name in either state (§14 A-founder-2026-10-23 clause 4).
 */
export type CompanyBlockView =
  | { readonly registered: false }
  | {
      readonly registered: true;
      readonly legalName: string;
      /** One line, as the footer colophon prints it (`formatAddressLine()`). */
      readonly address: string;
      readonly registrationNumber: string;
      readonly registryName: string;
    };

export interface DestinationRowView {
  readonly iso2: string;
  readonly nameKey: string;
  readonly stateKey: string;
  readonly href: string | undefined;
}

export interface InfoCrumbView {
  readonly labelKey: string;
  readonly labelValue?: string | undefined;
  readonly href?: string | undefined;
  readonly current: boolean;
}

export interface InfoPageView {
  readonly pageId: InfoPageId;
  readonly locale: string;
  readonly path: string;
  readonly seoTitle: string;
  readonly seoDescription: string;
  /** The heading as text: `*emphasis*` marks removed (the breadcrumb and JSON-LD read this). */
  readonly h1: string;
  /** The heading as authored, `*…*` marking the one emphasised phrase (spec 011's landing). */
  readonly h1Marked: string;
  readonly intro: string | undefined;
  readonly reviewed: boolean;
  /**
   * A machine draft nobody has checked yet (`source: machine`, `reviewed: false`): the page says
   * so under its `<h1>`, after the not-open line, with `infoPages.status.untranslated` (spec 041
   * §2, AC-23; spec 011 AC-5). Every `de`/`pl` draft is authored `source: machine`.
   */
  readonly untranslated: boolean;
  readonly updatedAt: string;
  /** `infoPages.status.notYetOpen` renders under the `<h1>` while this is true (AC-6). */
  readonly notYetOpen: boolean;
  readonly sections: readonly InfoSectionView[];
  readonly faq: readonly { readonly q: string; readonly a: string }[];
  /** In-body links whose target exists in this locale, in authored order (§6). */
  readonly links: readonly InfoLinkView[];
  readonly contact: ContactView | undefined;
  readonly company: CompanyBlockView | undefined;
  readonly destinations: readonly DestinationRowView[] | undefined;
  /** The methods `payment-methods.ts` marks available; empty in Phase 0 (AC-14). */
  readonly paymentMethods: readonly PaymentMethod[] | undefined;
  readonly breadcrumb: readonly InfoCrumbView[];
  readonly honestyAllow: readonly HonestyAllow[];
  /** The florists family's landing labels; `undefined` on every other page. */
  readonly florists: FloristLabels | undefined;
  /** The country guides that exist in this locale, for a `guides` block (spec 011 AC-9). */
  readonly guides: readonly GuideLinkView[] | undefined;
}

/** `*made by you*` → `made by you`: the plain text of a heading that marks its emphasis. */
export function withoutEmphasis(text: string): string {
  return text.replaceAll(/\*([^*]+)\*/gu, "$1");
}

/**
 * `{legalName}` is data, never copy: the one token a trust file may carry (the parser refuses any
 * other). It resolves only while the company is registered; `undefined` otherwise, and the section
 * that carries it does not render, so neither the token nor an empty name can appear (spec 041
 * §14 A-founder-2026-10-23 clause 3, About). The florists family may also carry `{phoneDisplay}`,
 * spec 011's "talk to us first" line, from `company.ts` (the parser allows it there only).
 */
function interpolate(
  text: string,
  company: Company,
  registered: boolean,
): string | undefined {
  const filled = text.replaceAll(
    "{phoneDisplay}",
    company.contact.phoneDisplay,
  );
  if (!filled.includes("{legalName}")) return filled;
  if (!registered || company.legalName === undefined) return undefined;
  return filled.replaceAll("{legalName}", company.legalName);
}

function paragraphsOf(body: string | undefined): readonly string[] {
  if (body === undefined) return [];
  return body
    .split(/\n\s*\n/u)
    .map((paragraph) => paragraph.trim().replace(/\s+/gu, " "))
    .filter((paragraph) => paragraph !== "");
}

/** One section with its data slots filled, or `undefined` when a slot has nothing to say. */
function sectionView(
  section: InfoPageContent["sections"][number],
  company: Company,
  registered: boolean,
): InfoSectionView | undefined {
  const fill = (text: string) => interpolate(text, company, registered);
  const heading = fill(section.heading);
  const paragraphs = paragraphsOf(section.body).map(fill);
  const items = (section.items ?? []).map((item) => ({
    title: fill(item.title),
    text: fill(item.text),
  }));
  const bullets = (section.bullets ?? []).map(fill);
  if (
    heading === undefined ||
    paragraphs.some((paragraph) => paragraph === undefined) ||
    items.some((item) => item.title === undefined || item.text === undefined) ||
    bullets.some((bullet) => bullet === undefined)
  ) {
    return undefined;
  }
  return {
    id: section.id,
    heading,
    paragraphs: paragraphs.filter((text) => text !== undefined),
    items: items.flatMap((item) =>
      item.title === undefined || item.text === undefined
        ? []
        : [{ title: item.title, text: item.text }],
    ),
    bullets: bullets.filter((bullet) => bullet !== undefined),
    ordered: section.ordered ?? false,
    block: section.block,
    screen: section.screen,
    caption: section.caption,
  };
}

function linkHref(
  to: InfoLinkTarget,
  locale: string,
  options: InfoPageOptions,
): string | undefined {
  if (to === "destinations") return destinationsHubHref(locale);
  return infoPageExists(to, locale, options)
    ? infoPagePath(to, locale)
    : undefined;
}

function companyBlock(
  company: Company,
  registered: boolean,
  locale: string,
): CompanyBlockView {
  const { legalName, address, registrationNumber, registryName } = company;
  if (
    !registered ||
    legalName === undefined ||
    address === undefined ||
    registrationNumber === undefined ||
    registryName === undefined
  ) {
    return { registered: false };
  }
  return {
    registered: true,
    legalName,
    // Printed inline in the `company.operatedBy` sentence, exactly as the footer prints it.
    address: formatAddressLine(address, locale as LocaleCode),
    registrationNumber,
    registryName,
  };
}

/**
 * The view model of one trust page, or `undefined` when the page does not exist in the locale.
 * The legal family's view is TASK-183's.
 */
export function infoPageView(
  pageId: InfoPageId,
  locale: string,
  options: InfoPageOptions = {},
): InfoPageView | undefined {
  const entry = infoPage(pageId);
  if (entry.family === "legal" || entry.prose === false) return undefined;
  if (!infoPageExists(pageId, locale, options)) return undefined;
  const provider = options.provider ?? staticInfoContentProvider;
  const content = trustContent(pageId, locale, provider);
  if (content === undefined) return undefined;

  const company = options.company ?? COMPANY;
  const registered = options.registered ?? company.registered;
  const blocks = new Set(
    content.sections.flatMap((section) => section.block ?? []),
  );

  const links: InfoLinkView[] = [];
  for (const link of content.links) {
    const href = linkHref(link.to, locale, options);
    if (href !== undefined)
      links.push({ to: link.to, label: link.label, href });
  }

  const path = infoPagePath(pageId, locale);
  return {
    pageId,
    locale,
    path,
    seoTitle: content.seoTitle,
    seoDescription: content.seoDescription,
    h1: withoutEmphasis(content.h1),
    h1Marked: content.h1,
    intro:
      content.intro === undefined
        ? undefined
        : interpolate(content.intro, company, registered),
    reviewed: content.reviewed,
    untranslated: content.source === "machine" && !content.reviewed,
    updatedAt: content.updatedAt,
    notYetOpen: !(options.datesOpen ?? anyDeliveryDatesOpen()),
    sections: content.sections.flatMap(
      (section) => sectionView(section, company, registered) ?? [],
    ),
    faq: content.faq ?? [],
    links,
    contact:
      pageId === "help" || blocks.has("contact")
        ? {
            phoneDisplay: company.contact.phoneDisplay,
            telHref: `tel:${company.contact.phoneE164}`,
            whatsappHref: company.contact.whatsapp
              ? whatsappHref(company.contact)
              : undefined,
            supportEmail: company.supportEmail,
            privacyHref: infoPageExists("privacy", locale, options)
              ? infoPagePath("privacy", locale)
              : undefined,
          }
        : undefined,
    company: blocks.has("company")
      ? companyBlock(company, registered, locale)
      : undefined,
    destinations: blocks.has("destinations")
      ? hubView(locale, options.nameOf).destinations.map((destination) => ({
          iso2: destination.iso2,
          nameKey: destination.nameKey,
          stateKey: destination.stateKey,
          href: destination.href,
        }))
      : undefined,
    paymentMethods: blocks.has("payment")
      ? availablePaymentMethods(options.paymentMethods)
      : undefined,
    breadcrumb: [
      {
        labelKey: "common.homeLink",
        href: localePath(locale, "home"),
        current: false,
      },
      // A nested page (spec 011's walkthrough) crumbs through its parent: Home › For florists ›
      // How an order reaches you, as the walkthrough and apply artboards draw it.
      ...(entry.parent === undefined
        ? []
        : [
            {
              labelKey: "nav.forFlorists",
              href: infoPagePath(entry.parent, locale),
              current: false,
            },
          ]),
      // The florists' landing names itself "For florists" in its trail, as the header link does
      // and the artboard draws it; every other page's current crumb is its own heading.
      // The business page names itself "For business" too, as its footer link does (spec 048).
      pageId === "for-florists"
        ? { labelKey: "nav.forFlorists", current: true }
        : pageId === "business"
          ? { labelKey: "footer.link.forBusiness", current: true }
          : {
              labelKey: "breadcrumb.entity",
              labelValue: withoutEmphasis(content.h1),
              current: true,
            },
    ],
    honestyAllow: content.honestyAllow,
    florists: content.florists,
    guides: blocks.has("guides")
      ? hubView(locale, options.nameOf).destinations.flatMap((destination) =>
          destination.href === undefined
            ? []
            : [
                {
                  iso2: destination.iso2,
                  nameKey: destination.nameKey,
                  href: destination.href,
                },
              ],
        )
      : undefined,
  };
}
