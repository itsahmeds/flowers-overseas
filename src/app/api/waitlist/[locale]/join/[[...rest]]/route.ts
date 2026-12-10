/**
 * `POST /api/waitlist/{locale}/join/{next}`: the not-live page's waitlist form (spec 004 §14
 * A-founder-2026-10-24a item 3 "The waitlist", AC-86; TASK-395).
 *
 * A plain form POST that works with JavaScript off, answered with one `303` back to the not-live
 * page with `waitlist={state}`, never the address in a URL. Thin glue, as `plan/01` §5 asks of
 * `app/`; a route handler rather than a server action so the page imports no email code. In order:
 * a cross-site post is refused (`Sec-Fetch-Site`), the posted `country` is read again through
 * the chooser's own decision (`notLiveTarget()`, so a forged post for a shop country or an
 * unknown one stores nothing) and needs the published privacy notice, then the per-address limit
 * (spec 045 §2.8's shape, `WAITLIST.perMinute`), the form (`parseWaitlistForm`: the tick, then
 * the address), the row and the confirmation email (`joinWaitlist`). The log line carries the row
 * id and the country, never the address.
 *
 * @purpose The waitlist form's POST: one row, one confirmation email
 * @spec 004
 */
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { WAITLIST } from "@/config/commerce";
import { countryConfig } from "@/config/countries";
import { isLocaleCode } from "@/config/locales";
import { PostedFormSchema } from "@/lib/boundary";
import { appEnvironment } from "@/lib/env.schema";
import { logger } from "@/lib/logger";
import {
  countryDisplayName,
  notLiveTarget,
  type WaitlistState,
  waitlistPageHref,
} from "@/modules/catalog";
import { infoPageExists } from "@/modules/content";
import {
  joinWaitlist,
  parseWaitlistForm,
  systemAccountRunner,
} from "@/modules/customers";
import { routableLocale } from "@/modules/i18n";
import { getMailer } from "@/modules/notifications";
import { renderWaitlistConfirmEmail } from "@/modules/notifications/emails";
import { addressLimiter, visitorKey } from "@/modules/search";

/** Never cached: it writes one row and sends one email. */
export const dynamic = "force-dynamic";
export const revalidate = 0;

/** One window per running instance: global on Railway's single replica (ADR-0018). */
const limiter = addressLimiter(WAITLIST.perMinute);

/** With no Cloudflare address on a deployed host every post shares one bucket (TASK-587, SEC-3). */
const environment = appEnvironment(process.env);

const CountryFieldSchema = z.string().max(2).catch("");

function seeOther(location: string): Response {
  return new Response(null, {
    status: 303,
    headers: { Location: location, "Cache-Control": "private, no-store" },
  });
}

/** `{origin}/api/waitlist/{locale}/{act}?t={token}`: the token only. */
function linkFor(
  locale: string,
  act: "confirm" | "stop",
  token: string,
): string {
  const origin = (process.env["NEXT_PUBLIC_SITE_URL"] ?? "").replace(
    /\/+$/u,
    "",
  );
  return `${origin}${WAITLIST.routePrefix}/${locale}/${act}?${new URLSearchParams({ t: token }).toString()}`;
}

async function postedForm(request: Request): Promise<FormData | null> {
  try {
    return PostedFormSchema.parse(await request.formData());
  } catch {
    return null;
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ locale: string; rest?: string[] }> },
): Promise<Response> {
  const { locale: requested, rest = [] } = await params;
  const locale = routableLocale(requested)?.code;
  if (
    locale === undefined ||
    !isLocaleCode(locale) ||
    request.headers.get("sec-fetch-site") === "cross-site" ||
    !infoPageExists("privacy", locale)
  ) {
    return new Response(null, { status: 404 });
  }
  const form = await postedForm(request);
  const target = await notLiveTarget(
    locale,
    rest,
    CountryFieldSchema.parse(form?.get("country")),
  );
  if (target === null) return new Response(null, { status: 404 });
  const back = (state: WaitlistState) =>
    seeOther(waitlistPageHref(target.next, target.iso2, state));

  if (!limiter.admit(visitorKey(request.headers, environment)))
    return back("retry");
  const entry = parseWaitlistForm(form);
  if (entry.kind === "refused") return back(entry.reason);

  const country = countryDisplayName(countryConfig(target.iso2), locale);
  const t = await getTranslations({ locale, namespace: "waitlist" });
  try {
    const id = await joinWaitlist(
      {
        email: entry.email,
        iso2: target.iso2,
        locale,
        consentText: t("consent", { country }),
      },
      {
        system: systemAccountRunner("waitlist.join"),
        now: new Date(),
        send: async (email, tokens) => {
          const message = renderWaitlistConfirmEmail({
            locale,
            country,
            confirmLink: linkFor(locale, "confirm", tokens.confirm),
            stopLink: linkFor(locale, "stop", tokens.stop),
          });
          await getMailer().send({
            tag: "waitlist_confirm",
            to: email,
            subject: message.subject,
            text: message.text,
            html: message.html,
          });
        },
      },
    );
    logger.info({ waitlist_id: id, country: target.iso2 }, "waitlist.joined");
    return back("sent");
  } catch (error) {
    logger.warn(
      {
        country: target.iso2,
        error_name: error instanceof Error ? error.name : "unknown",
      },
      "waitlist.join_failed",
    );
    return back("retry");
  }
}
