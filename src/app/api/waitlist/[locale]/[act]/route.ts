/**
 * `/api/waitlist/{locale}/{confirm|stop}`: the waitlist email's two links (spec 004 §14
 * A-founder-2026-10-24a item 3 "The waitlist", Q-24j; AC-86; TASK-395, TASK-590).
 *
 * The token is a signed `waitlist` link naming the row and the act, never the address.
 *
 *  - `GET ?t={token}` writes nothing: it answers one `303` to `/{locale}/waitlist/{act}?t={token}`,
 *    a page with one button, so a mail scanner's or a chat app's preview cannot confirm a signup
 *    for the recipient or stop a real one (finding SEC-4; spec 012 §2.2's link design).
 *  - `POST` (that button, `t` in the form) is the only write. A cross-site post (`Sec-Fetch-Site`,
 *    or an `Origin` on another host: the sign-in core's `sameOrigin`) is refused. `confirm` sets
 *    `confirmed_at` once (the double opt-in); `stop` sets `unsubscribed_at`, and the 7-day sweep
 *    deletes the row. Either answers one `303` to the not-live page of the row's country with
 *    `waitlist=confirmed` or `waitlist=stopped`; a link that does not open (forged, expired,
 *    swept, already stopped) answers the chooser page of the locale.
 *
 * Uncached, under `/api/` (disallowed in `robots.txt`); the log line carries the row's country and
 * the act only.
 *
 * @purpose The waitlist email's confirm and stop links: GET to the button page, POST writes
 * @spec 004
 */
import { z } from "zod";

import { PostedFormSchema, UrlQuerySchema } from "@/lib/boundary";
import { isCountryIso2 } from "@/config/countries";
import { type LocaleCode, isLocaleCode } from "@/config/locales";
import { sameOrigin } from "@/lib/auth/surface";
import { logger } from "@/lib/logger";
import {
  chooserPath,
  parseChooserNext,
  waitlistPageHref,
} from "@/modules/catalog";
import {
  confirmWaitlistSignup,
  openWaitlistLink,
  stopWaitlistSignup,
  systemAccountRunner,
  type WaitlistAct,
} from "@/modules/customers";
import { routableLocale } from "@/modules/i18n";

/** Never cached, never prerendered: the `POST` changes one row. */
export const dynamic = "force-dynamic";
export const revalidate = 0;

const ActSchema = z.enum(["confirm", "stop"]);
const TokenSchema = z.string().max(1024).nullable().catch(null);

type LinkParams = { params: Promise<{ locale: string; act: string }> };

function seeOther(location: string): Response {
  return new Response(null, {
    status: 303,
    headers: { Location: location, "Cache-Control": "private, no-store" },
  });
}

/** The route's locale and act, or `null` for a 404. */
async function linkOf({
  params,
}: LinkParams): Promise<{ locale: LocaleCode; act: WaitlistAct } | null> {
  const route = await params;
  const locale = routableLocale(route.locale)?.code;
  const act = ActSchema.safeParse(route.act);
  if (locale === undefined || !isLocaleCode(locale) || !act.success) {
    return null;
  }
  return { locale, act: act.data };
}

const chooserHome = (locale: LocaleCode): string =>
  chooserPath(locale, parseChooserNext(locale, ""));

async function postedToken(request: Request): Promise<string | null> {
  try {
    return TokenSchema.parse(
      PostedFormSchema.parse(await request.formData())?.get("t") ?? null,
    );
  } catch {
    return null;
  }
}

/** The emailed link: no write, one `303` to the page with the button (`[locale]/waitlist/[act]`). */
export async function GET(
  request: Request,
  context: LinkParams,
): Promise<Response> {
  const link = await linkOf(context);
  if (link === null) return new Response(null, { status: 404 });
  const token = TokenSchema.parse(
    UrlQuerySchema.parse(new URL(request.url).searchParams).get("t"),
  );
  if (token === null) return seeOther(chooserHome(link.locale));
  return seeOther(
    `/${link.locale}/waitlist/${link.act}?${new URLSearchParams({ t: token }).toString()}`,
  );
}

/** The page's button: the one write. */
export async function POST(
  request: Request,
  context: LinkParams,
): Promise<Response> {
  const link = await linkOf(context);
  if (
    link === null ||
    request.headers.get("sec-fetch-site") === "cross-site" ||
    !sameOrigin(request)
  ) {
    return new Response(null, { status: 404 });
  }
  const { locale, act } = link;
  const id = openWaitlistLink(await postedToken(request), act);
  const place =
    id === null
      ? null
      : await systemAccountRunner(`waitlist.${act}`)((db) =>
          (act === "confirm" ? confirmWaitlistSignup : stopWaitlistSignup)(
            db,
            id,
            new Date(),
          ),
        );
  if (place === null || !isCountryIso2(place.iso2)) {
    return seeOther(chooserHome(locale));
  }
  logger.info({ country: place.iso2, act }, "waitlist.link_used");
  return seeOther(
    waitlistPageHref(
      parseChooserNext(locale, ""),
      place.iso2,
      act === "confirm" ? "confirmed" : "stopped",
    ),
  );
}
