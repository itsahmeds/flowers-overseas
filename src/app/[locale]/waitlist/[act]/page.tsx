/**
 * @purpose The waitlist email's confirm and stop page: one button that POSTs, writes nothing
 * @spec 004
 *
 * `/{locale}/waitlist/{confirm|stop}?t=…` (spec 004 §14 A-founder-2026-10-24a item 3 "The
 * waitlist", Q-24j, AC-86; TASK-590, finding SEC-4): where the emailed link's `GET` lands. A mail
 * scanner's or a chat app's preview fetches it and changes nothing; the row is confirmed or
 * stopped only by the button's `POST` back to `/api/waitlist/{locale}/{act}`. The account sign-in
 * link's design (spec 012 §2.2, `account/sign-in/confirm`), with the email's own words for the
 * heading and the button. A `t` that does not open as this act (forged, expired, the other act's)
 * lands on the chooser, as the link always did. `noindex`, rendered per request; `?t=` is dropped
 * from GA4's `page_location` and from Sentry (`src/lib/url-tokens.ts`).
 */
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactElement } from "react";
import { z } from "zod";

import { WAITLIST } from "@/config/commerce";
import { type LocaleCode, isLocaleCode } from "@/config/locales";
import { chooserPath, parseChooserNext } from "@/modules/catalog";
import { openWaitlistLink } from "@/modules/customers";
import { routableLocale } from "@/modules/i18n";
import { unlistedPageMetadata } from "@/modules/seo";
import { buttonClass } from "@/modules/ui/checkout/styles";
import { PAGE_FRAME } from "@/modules/ui/primitives/layout";

export const dynamic = "force-dynamic";

interface LinkPageParams {
  params: Promise<{ locale: string; act: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const ActSchema = z.enum(["confirm", "stop"]);
const LinkQuerySchema = z.object({ t: z.string().min(1).max(1024) });

/** The email's own words (`emails.waitlist.confirm.*`): what the reader clicked is what they see. */
const COPY = {
  confirm: { title: "subject", submit: "button" },
  stop: { title: "stop", submit: "stop" },
} as const;

function linkOf(
  route: Awaited<LinkPageParams["params"]>,
): { locale: LocaleCode; act: keyof typeof COPY } | null {
  const locale = routableLocale(route.locale)?.code;
  const act = ActSchema.safeParse(route.act);
  if (locale === undefined || !isLocaleCode(locale) || !act.success) {
    return null;
  }
  return { locale, act: act.data };
}

export async function generateMetadata({
  params,
}: LinkPageParams): Promise<Metadata> {
  const link = linkOf(await params);
  if (link === null) return {};
  const t = await getTranslations({
    locale: link.locale,
    namespace: "emails.waitlist.confirm",
  });
  return unlistedPageMetadata(t(COPY[link.act].title));
}

export default async function WaitlistLinkRoute({
  params,
  searchParams,
}: LinkPageParams): Promise<ReactElement> {
  const link = linkOf(await params);
  if (link === null) notFound();
  const { locale, act } = link;
  setRequestLocale(locale);
  const query = LinkQuerySchema.safeParse(await searchParams);
  if (!query.success || openWaitlistLink(query.data.t, act) === null) {
    redirect(chooserPath(locale, parseChooserNext(locale, "")));
  }
  const t = await getTranslations({
    locale,
    namespace: "emails.waitlist.confirm",
  });
  return (
    <main
      className={`${PAGE_FRAME} pt-[28px] pb-[64px] md:pt-[64px]`}
      data-fo-waitlist={act}
      id="main"
    >
      <div className="bg-card mx-auto grid w-full max-w-[480px] gap-[16px] rounded-(--radius-letter) px-[20px] pt-[26px] pb-[28px] shadow-(--shadow-letter) md:px-[36px] md:pt-[34px] md:pb-[36px]">
        <h1 className="display text-3xl-fluid m-0 leading-[1.08]">
          {t(COPY[act].title)}
        </h1>
        <form action={`${WAITLIST.routePrefix}/${locale}/${act}`} method="post">
          <input name="t" type="hidden" value={query.data.t} />
          <button
            className={buttonClass("primary", "md", "w-full")}
            type="submit"
          >
            {t(COPY[act].submit)}
          </button>
        </form>
      </div>
    </main>
  );
}
