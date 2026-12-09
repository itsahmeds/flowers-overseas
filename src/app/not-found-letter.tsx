import type { ReactElement } from "react";
import { getTranslations } from "next-intl/server";

import { COMPANY } from "@/config/company";
import { isPublished } from "@/config/site-links";
import { localePath } from "@/modules/i18n";
// Deep imports rather than the `@/modules/ui` barrel: the barrel re-exports the module's client
// islands and a route that reaches them downloads them. The 404 renders no island either.
import { NoticeDocument } from "@/modules/ui/layout/NoticeDocument";
import {
  NOTICE_ACTION_PRIMARY,
  NOTICE_ACTION_SECONDARY,
  NOTICE_LETTER_ACTIONS,
} from "@/modules/ui/layout/noticeShell";

/**
 * The `.label` metadata line: the status code this document is served with, and the one piece of
 * text on it that is not translated because it is a number (`fo/no-literal-strings` scans for
 * letters). `docs/design/wireframes/errors-desktop.dc.html` draws the same eyebrow.
 */
const NOT_FOUND_STATUS = "404";

/**
 * @purpose The 404 letter in one locale, for both 404 documents
 * @spec 003
 *
 * One `<h1>`, one sentence, Home and Destinations (spec 004 §14 A24 clause 6; spec 003 AC-8).
 * The root `not-found.tsx` renders it in the x-default locale as its own document; the locale
 * boundary `[locale]/not-found.tsx` renders it in the URL's locale inside the locale layout
 * (TASK-599). Destinations is offered only while the hub is published (AC-14, `isPublished`), so a
 * lost visitor is never sent to a second 404.
 *
 * A function that resolves to an element rather than an async component, so both callers can
 * await it and a static-markup render (the unit tests) sees a plain tree. `locale` is a routable
 * code; `logoHeader` is off inside the locale layout, whose site header already has the logo.
 */
export async function notFoundLetter(
  locale: string,
  logoHeader: boolean,
): Promise<ReactElement> {
  const t = await getTranslations({ locale, namespace: "errors" });
  const common = await getTranslations({ locale, namespace: "common" });
  const footer = await getTranslations({ locale, namespace: "footer" });
  const home = localePath(locale, "home");
  const destinations = isPublished("destinations")
    ? localePath(locale, "destinations")
    : undefined;

  return (
    <NoticeDocument
      body={t("notFound.body")}
      heading={t("notFound.heading")}
      letter
      lockupHref={home}
      logoHeader={logoHeader}
      meta={NOT_FOUND_STATUS}
      wordmark={COMPANY.tradingName}
    >
      <div className={NOTICE_LETTER_ACTIONS}>
        <a className={NOTICE_ACTION_PRIMARY} href={home}>
          {common("homeLink")}
        </a>
        {destinations === undefined ? null : (
          <a className={NOTICE_ACTION_SECONDARY} href={destinations}>
            {footer("link.destinations")}
          </a>
        )}
      </div>
    </NoticeDocument>
  );
}
