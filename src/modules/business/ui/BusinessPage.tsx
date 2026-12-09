/**
 * The business page (spec 048 §2 "The page", §5.3, §15 A-orchestrator-2026-10-25; AC-1, AC-5,
 * AC-13, AC-14; artboards `business-page-desktop.dc.html` and `-mobile`; TASK-480).
 *
 * A server component; its only client JavaScript is the form island (`BusinessForm.tsx`, loaded
 * through `BusinessFormLoader.tsx`). The
 * prose, the section headings and the FAQ are the content file's (`content/pages/{locale}/
 * business.md`, through `infoPageView()`); every other word is a message key. In document order:
 * the `<h1>`, the intro, the action (a link to `#enquiry` labelled with the form's heading), "how
 * it works" (beside the `<h1>` on desktop), "what companies send us for", where we deliver (one
 * link per live destination, absent with none), what you can expect, the FAQ, the form (or, with
 * `business.enquiry_form` off, no form and the direct-contact block in its place), and "talk to us
 * directly". Nothing reads a cookie or a header: every visitor gets the same document.
 *
 * Absent, not placeholder: no logos, testimonials, counts, prices or discounts, and no reply-time
 * sentence until the founder approves one (§13 Q2).
 */
import { useTranslations } from "next-intl";
import type { ReactElement, ReactNode } from "react";

import {
  BUSINESS_NEEDS,
  BUSINESS_OTHER_DESTINATION,
  BUSINESS_VOLUME_BANDS,
  type BusinessNeed,
  type BusinessVolumeBand,
} from "@/config/business";
import { COMPANY, controllerName } from "@/config/company";
import {
  type ContactView,
  type InfoPageView,
  type InfoSectionView,
  infoPageView,
} from "@/modules/content";
import { Breadcrumbs, Button } from "@/modules/ui";

import {
  BUSINESS_ERROR_CODES,
  BUSINESS_FIELDS,
  earliestFirstDate,
} from "../schemas.ts";
import type { BusinessFormState } from "../state.ts";
import { businessFormOptions, liveDestinationLinks } from "../view.ts";

import type { BusinessFormCopy } from "./BusinessForm.tsx";
import { BusinessFormLoader } from "./BusinessFormLoader.tsx";

/** The server action before the locale is bound; the route passes it (modules never import `app/`). */
export type LocaleBoundBusinessAction = (
  locale: string,
  previous: BusinessFormState,
  form: FormData,
) => Promise<BusinessFormState>;

export interface BusinessPageProps {
  readonly locale: string;
  /** `business.enquiry_form`. */
  readonly formOpen: boolean;
  readonly action: LocaleBoundBusinessAction;
  /** The day the page renders: the first-date input's floor. */
  readonly now: Date;
}

/**
 * The page's translator, untyped once here: the keys are literals at each call (so `i18n:check`
 * sees them), and next-intl's typed key union is too large to pass between components.
 */
type Translator = (
  key: string,
  values?: Readonly<Record<string, string | number>>,
) => string;

/** The ICU selector of each volume band (`business.form.volumeOption`). */
const BAND_SELECTOR: Readonly<Record<BusinessVolumeBand, string>> = {
  "1-10": "small",
  "11-50": "medium",
  "51-200": "large",
  "200+": "xlarge",
};

const GRID =
  "grid grid-cols-1 gap-[24px] md:grid-cols-12 md:gap-x-[clamp(24px,2.22vw,32px)]";
const CARD =
  "bg-card rounded-letter shadow-letter grid content-start gap-[14px] p-[22px] md:p-[32px]";
const H2 =
  "font-display text-h2-s md:text-h2 m-0 leading-(--line-height-title) font-normal";
const PROSE = "text-ink-2 m-0 text-[17px] leading-[1.55] md:text-[19px]";
const NUM =
  "text-mark font-body text-xs font-bold tracking-[0.08em] tabular-nums";

function Paragraphs({
  section,
}: {
  readonly section: InfoSectionView;
}): ReactElement {
  return (
    <>
      {section.paragraphs.map((text) => (
        <p className={PROSE} key={text}>
          {text}
        </p>
      ))}
    </>
  );
}

function numbered(index: number): string {
  return String(index + 1).padStart(2, "0");
}

function Head({
  view,
  how,
  t,
}: {
  readonly view: InfoPageView;
  readonly how: InfoSectionView | undefined;
  readonly t: Translator;
}): ReactElement {
  const crumbs = view.breadcrumb.map((crumb) => ({
    key: crumb.labelKey,
    label:
      crumb.labelValue === undefined ? t(crumb.labelKey) : crumb.labelValue,
    href: crumb.href,
    current: crumb.current,
  }));
  return (
    <section
      className="bg-paper-2 border-rule border-b shadow-[0_0_0_100vmax_var(--color-paper-2)] [clip-path:inset(0_-100vmax)]"
      data-fo-business-head
    >
      <Breadcrumbs label={t("a11y.breadcrumb")} crumbs={crumbs} />
      <div className={`${GRID} items-end pt-[18px] pb-[32px] md:pb-[48px]`}>
        <div className="grid content-start justify-items-start gap-[14px] md:col-span-7">
          <p className="text-eyebrow m-0 text-xs font-bold tracking-(--tracking-label) uppercase">
            {t("footer.link.forBusiness")}
          </p>
          <h1 className="font-display md:text-title-fluid m-0 text-[40px] leading-(--line-height-display) font-normal tracking-[-0.02em]">
            {view.h1}
          </h1>
          {view.notYetOpen ? (
            <p
              className="border-sun text-ink-2 m-0 border-s-2 py-[4px] ps-[12px] text-sm"
              role="note"
              data-fo-not-yet-open
            >
              {t("infoPages.status.notYetOpen")}
            </p>
          ) : null}
          {view.untranslated ? (
            <p
              className="border-sky text-ink-2 m-0 border-s-2 py-[4px] ps-[12px] text-sm"
              role="note"
              data-fo-untranslated
            >
              {t("infoPages.status.untranslated")}
            </p>
          ) : null}
          {view.intro === undefined ? null : (
            <p className="text-lede-fluid text-ink-2 m-0 max-w-[56ch] leading-[1.5]">
              {view.intro}
            </p>
          )}
          <Button href="#enquiry" pending={false}>
            {t("business.form.heading")}
          </Button>
        </div>
        {how === undefined ? null : (
          <aside
            aria-labelledby="bz-how"
            className={`${CARD} md:col-span-5`}
            data-fo-business-section={how.id}
          >
            <h2 className="font-display text-h3 m-0 font-normal" id="bz-how">
              {how.heading}
            </h2>
            <Paragraphs section={how} />
          </aside>
        )}
      </div>
    </section>
  );
}

function Uses({
  section,
}: {
  readonly section: InfoSectionView;
}): ReactElement {
  return (
    <section
      aria-labelledby="bz-uses"
      className="grid gap-[20px] pt-[40px] md:pt-[64px]"
      data-fo-business-section={section.id}
    >
      <h2 className={H2} id="bz-uses">
        {section.heading}
      </h2>
      <Paragraphs section={section} />
      <ul className="m-0 grid list-none grid-cols-1 gap-[24px] p-0 sm:grid-cols-2 lg:grid-cols-4">
        {section.items.map((item, index) => (
          <li
            className="border-rule grid content-start gap-[8px] border-t pt-[16px]"
            key={item.title}
          >
            <span aria-hidden="true" className={NUM}>
              {numbered(index)}
            </span>
            <h3 className="font-display text-h3-s md:text-h3 m-0 font-normal">
              {item.title}
            </h3>
            <p className="text-ink-2 m-0">{item.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Deliver({
  section,
  locale,
  t,
}: {
  readonly section: InfoSectionView;
  readonly locale: string;
  readonly t: Translator;
}): ReactElement | null {
  const links = liveDestinationLinks(locale, t);
  // No live destination: the block is absent, heading and all (AC-5).
  if (links.length === 0) return null;
  return (
    <section
      aria-labelledby="bz-deliver"
      className="grid content-start gap-[14px]"
      data-fo-business-section={section.id}
    >
      <h2 className={H2} id="bz-deliver">
        {section.heading}
      </h2>
      <Paragraphs section={section} />
      <ul className="m-0 flex list-none flex-wrap gap-(--space-sm) p-0">
        {links.map((link) => (
          <li key={link.iso2}>
            <a
              className="bg-card text-link inline-flex min-h-(--target-min) items-center rounded-full px-[18px] font-bold no-underline shadow-[inset_0_0_0_1px_var(--color-rule)]"
              href={link.href}
              data-fo-business-destination={link.iso2}
            >
              {t(link.nameKey)}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Prose({
  section,
}: {
  readonly section: InfoSectionView;
}): ReactElement {
  return (
    <section
      aria-labelledby={`bz-${section.id}`}
      className="grid content-start gap-[14px]"
      data-fo-business-section={section.id}
    >
      <h2 className={H2} id={`bz-${section.id}`}>
        {section.heading}
      </h2>
      <Paragraphs section={section} />
    </section>
  );
}

function Faq({
  section,
  view,
}: {
  readonly section: InfoSectionView;
  readonly view: InfoPageView;
}): ReactElement {
  return (
    <section
      aria-labelledby="bz-faq"
      className="grid gap-[8px] pt-[40px] md:pt-[64px]"
      data-fo-business-section={section.id}
    >
      <h2 className={H2} id="bz-faq">
        {section.heading}
      </h2>
      <div className="md:columns-2 md:gap-x-[56px]">
        {view.faq.map((item, index) => (
          <div
            className="border-rule grid break-inside-avoid gap-[8px] border-t py-[18px]"
            data-fo-faq-item
            key={item.q}
          >
            <span aria-hidden="true" className={NUM}>
              {numbered(index)}
            </span>
            <h3 className="font-display text-h3-s md:text-h3 m-0 leading-(--line-height-title) font-normal">
              {item.q}
            </h3>
            <p className="text-ink-2 m-0">{item.a}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Phone and WhatsApp, each a link to the number (`company.ts`). */
function ContactLines({
  contact,
  t,
}: {
  readonly contact: ContactView;
  readonly t: Translator;
}): ReactElement {
  const row =
    "border-rule grid grid-cols-[92px_minmax(0,1fr)] items-center gap-x-[14px] border-b py-[10px]";
  const number =
    "link font-display inline-flex min-h-(--target-min) items-center whitespace-nowrap text-[21px] md:text-[24px]";
  return (
    <dl className="m-0 grid gap-[6px]">
      <div className={row}>
        <dt className="text-ink-3 text-xs font-bold tracking-(--tracking-label) uppercase">
          {t("infoPages.contact.phone")}
        </dt>
        <dd className="m-0">
          <a className={number} href={contact.telHref}>
            {contact.phoneDisplay}
          </a>
        </dd>
      </div>
      {contact.whatsappHref === undefined ? null : (
        <div className={row}>
          <dt className="text-ink-3 text-xs font-bold tracking-(--tracking-label) uppercase">
            {t("company.support.whatsapp")}
          </dt>
          <dd className="m-0">
            <a className={number} href={contact.whatsappHref}>
              {contact.phoneDisplay}
            </a>
          </dd>
        </div>
      )}
    </dl>
  );
}

/** "Talk to us directly": the content file's heading and sentence, then the numbers. */
function Direct({
  section,
  contact,
  t,
  id,
}: {
  readonly section: InfoSectionView;
  readonly contact: ContactView;
  readonly t: Translator;
  readonly id: string;
}): ReactElement {
  return (
    <section
      aria-labelledby={id}
      className={CARD}
      data-fo-business-section={section.id}
    >
      <h2 className="font-display text-h3 m-0 font-normal" id={id}>
        {section.heading}
      </h2>
      <Paragraphs section={section} />
      <ContactLines contact={contact} t={t} />
    </section>
  );
}

/** The notice at collection, directly above the submit button (AC-13). */
function Notice({
  contact,
  t,
}: {
  readonly contact: ContactView;
  readonly t: Translator;
}): ReactElement {
  return (
    <div
      className="bg-paper-2 text-ink-2 grid gap-[8px] rounded-(--radius-field) px-[18px] py-[16px] text-sm leading-[1.5]"
      role="note"
      data-fo-business-notice
    >
      <p className="text-ink m-0 font-bold">{t("business.notice.lead")}</p>
      <p className="m-0">
        {contact.privacyHref === undefined ? (
          t("company.controller", {
            name: controllerName(COMPANY),
            phone: contact.phoneDisplay,
          })
        ) : (
          <a className="link font-bold" href={contact.privacyHref}>
            {t("business.notice.privacyLink")}
          </a>
        )}
      </p>
      <p className="m-0">
        {t("business.notice.details", { phone: contact.phoneDisplay })}
      </p>
    </div>
  );
}

/** Every label, option and error the island draws, resolved here. */
function formCopy(t: Translator): BusinessFormCopy {
  const labels: Record<string, string> = {
    companyName: t("business.form.companyName"),
    contactName: t("business.form.contactName"),
    email: t("business.form.email"),
    phone: t("business.form.phone"),
    companyCountry: t("business.form.companyCountry"),
    destinations: t("business.form.destinations"),
    volumeBand: t("business.form.volumeBand"),
    needs: t("business.form.needs"),
    firstDate: t("business.form.firstDate"),
    message: t("business.form.message"),
  };
  const errors: Record<string, { summary: string; message: string }> = {};
  for (const field of BUSINESS_FIELDS) {
    for (const code of BUSINESS_ERROR_CODES) {
      const message = t("business.form.error", { code });
      errors[`${field}.${code}`] = {
        message,
        summary: t("business.form.summaryItem", {
          field: labels[field] ?? field,
          error: message,
        }),
      };
    }
  }
  return {
    heading: t("business.form.heading"),
    company: t("business.form.company"),
    gifts: t("business.form.gifts"),
    optional: t("business.form.optional"),
    errorSummary: t("business.form.errorSummary"),
    honeypot: t("business.form.honeypot"),
    chooseCountry: t("business.form.chooseCountry"),
    labels,
    errors,
  };
}

function RefusalNotice({
  text,
  contact,
  t,
}: {
  readonly text: string;
  readonly contact: ContactView;
  readonly t: Translator;
}): ReactNode {
  return (
    <>
      <p className="m-0 font-bold">{text}</p>
      <ContactLines contact={contact} t={t} />
    </>
  );
}

export function BusinessPage({
  locale,
  formOpen,
  action,
  now,
}: BusinessPageProps): ReactElement | null {
  const t = useTranslations() as unknown as Translator;
  const name = (key: string) => t(key);
  const view = infoPageView("business", locale, { nameOf: name });
  if (view === undefined || view.contact === undefined) return null;
  const contact = view.contact;
  const section = (id: string) =>
    view.sections.find((entry) => entry.id === id);
  const how = section("how");
  const uses = section("uses");
  const deliver = section("deliver");
  const expect = section("expect");
  const faq = section("faq");
  const direct = section("direct");
  const options = businessFormOptions(locale, name);

  const form = formOpen ? (
    <div className="md:col-span-7" data-fo-business-form-slot>
      <BusinessFormLoader
        action={action.bind(null, locale)}
        copy={formCopy(t)}
        companyCountries={options.companyCountries}
        destinations={[
          ...options.destinations,
          {
            value: BUSINESS_OTHER_DESTINATION,
            label: t("business.form.other"),
          },
        ]}
        volumeBands={BUSINESS_VOLUME_BANDS.map((band) => ({
          value: band,
          label: t("business.form.volumeOption", {
            band: BAND_SELECTOR[band],
          }),
        }))}
        needs={BUSINESS_NEEDS.map((need: BusinessNeed) => ({
          value: need,
          label: t("business.form.needOption", { need }),
        }))}
        minDate={earliestFirstDate(now)}
        notice={<Notice contact={contact} t={t} />}
        refusal={{
          limited: (
            <RefusalNotice
              text={t("business.limited")}
              contact={contact}
              t={t}
            />
          ),
          failed: (
            <RefusalNotice
              text={t("business.failed")}
              contact={contact}
              t={t}
            />
          ),
          closed:
            direct === undefined ? null : (
              <RefusalNotice
                text={direct.paragraphs.join(" ")}
                contact={contact}
                t={t}
              />
            ),
        }}
        submit={
          <div>
            <Button type="submit">{t("business.form.submit")}</Button>
          </div>
        }
      />
    </div>
  ) : null;

  return (
    <main
      id="main"
      className="mx-auto w-full max-w-[calc(var(--container-page)+2*var(--gutter))] px-(--gutter-s) md:px-(--gutter)"
      data-fo-info-page="business"
      data-fo-business-form-open={formOpen ? "on" : "off"}
    >
      <Head view={view} how={how} t={t} />
      {uses === undefined ? null : <Uses section={uses} />}
      <div className={`${GRID} pt-[40px] md:pt-[64px]`}>
        {deliver === undefined ? null : (
          <div className="md:col-span-6">
            <Deliver section={deliver} locale={locale} t={t} />
          </div>
        )}
        {expect === undefined ? null : (
          <div className="md:col-span-6">
            <Prose section={expect} />
          </div>
        )}
      </div>
      {faq === undefined ? null : <Faq section={faq} view={view} />}
      <div
        className={`${GRID} items-start pt-[40px] pb-(--section-fluid) md:pt-[64px]`}
      >
        {form}
        {direct === undefined ? null : (
          <div
            className={
              formOpen ? "md:col-span-4 md:col-start-9" : "md:col-span-7"
            }
          >
            <Direct section={direct} contact={contact} t={t} id="bz-direct" />
          </div>
        )}
      </div>
    </main>
  );
}
