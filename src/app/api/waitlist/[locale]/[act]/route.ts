/**
 * `GET /api/waitlist/{locale}/{confirm|stop}?t={token}`: the waitlist email's two links (spec 004
 * §14 A-founder-2026-10-24a item 3 "The waitlist", Q-24j; AC-86; TASK-395).
 *
 * The token is a signed `waitlist` link naming the row and the act, never the address. `confirm`
 * sets `confirmed_at` once (the double opt-in); `stop` sets `unsubscribed_at`, and the 7-day sweep
 * deletes the row. Either answers one `303` to the not-live page of the row's country with
 * `waitlist=confirmed` or `waitlist=stopped`; a link that does not open (forged, expired, swept,
 * already stopped) answers the chooser page of the locale. Uncached, under `/api/` (disallowed in
 * `robots.txt`); the log line carries the row's country and the act only.
 *
 * @purpose The waitlist email's confirm and stop links
 * @spec 004
 */
import { z } from "zod";

import { UrlQuerySchema } from "@/lib/boundary";
import { isCountryIso2 } from "@/config/countries";
import { isLocaleCode } from "@/config/locales";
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
} from "@/modules/customers";
import { routableLocale } from "@/modules/i18n";

/** Never cached, never prerendered: it changes one row. */
export const dynamic = "force-dynamic";
export const revalidate = 0;

const ActSchema = z.enum(["confirm", "stop"]);
const TokenSchema = z.string().max(1024).nullable().catch(null);

function seeOther(location: string): Response {
  return new Response(null, {
    status: 303,
    headers: { Location: location, "Cache-Control": "private, no-store" },
  });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ locale: string; act: string }> },
): Promise<Response> {
  const route = await params;
  const locale = routableLocale(route.locale)?.code;
  const act = ActSchema.safeParse(route.act);
  if (locale === undefined || !isLocaleCode(locale) || !act.success) {
    return new Response(null, { status: 404 });
  }
  const home = parseChooserNext(locale, "");
  const id = openWaitlistLink(
    TokenSchema.parse(
      UrlQuerySchema.parse(new URL(request.url).searchParams).get("t"),
    ),
    act.data,
  );
  const place =
    id === null
      ? null
      : await systemAccountRunner(`waitlist.${act.data}`)((db) =>
          (act.data === "confirm" ? confirmWaitlistSignup : stopWaitlistSignup)(
            db,
            id,
            new Date(),
          ),
        );
  if (place === null || !isCountryIso2(place.iso2)) {
    return seeOther(chooserPath(locale, home));
  }
  logger.info({ country: place.iso2, act: act.data }, "waitlist.link_used");
  return seeOther(
    waitlistPageHref(
      home,
      place.iso2,
      act.data === "confirm" ? "confirmed" : "stopped",
    ),
  );
}
