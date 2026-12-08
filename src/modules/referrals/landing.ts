/**
 * The invite landing's answer (spec 050 §2.3, §5.2, §5.4, §6, §8 "Cookie basis"; AC-9, AC-12;
 * TASK-486): `GET /{locale}/invite/{code}` always answers 302 to the clean locale home with
 * `no-store, private`, `noindex, nofollow` and `no-referrer`. Only an active code with the
 * programme on adds the two cookies: `fo_ref` (the code, `HttpOnly`) and `fo_ref_n` (the digit
 * the saved-offer note reads). Every other case answers the same status, `Location` and headers
 * with no `Set-Cookie`. The code is never logged.
 */
import { REFERRALS_CONFIG } from "@/config/referrals";
import { logger } from "@/lib/logger";
import { TRANSACTIONAL_ROBOTS_HEADERS } from "@/modules/seo";

const DAY_SECONDS = 86_400;

/** What the landing reads; the route hands in the database, tests hand in fakes. */
export interface LandingDeps {
  readonly programmeOn: () => Promise<boolean>;
  /** The stored code for `text`, or null for a malformed, unknown or disabled one. */
  readonly activeCode: (text: string) => Promise<string | null>;
  /** `referral_programme.cookie_days`. */
  readonly cookieDays: () => Promise<number>;
}

/** The headers every answer carries, cookies or not. */
export function landingHeaders(locale: string): Headers {
  return new Headers({
    Location: `/${locale}`,
    "Cache-Control": "no-store, private",
    ...TRANSACTIONAL_ROBOTS_HEADERS,
    "Referrer-Policy": "no-referrer",
  });
}

/** The two `Set-Cookie` values for `code` (§2.3; `src/config/cookies.ts`). */
export function landingCookies(code: string, days: number): readonly string[] {
  const attributes = `Max-Age=${String(days * DAY_SECONDS)}; Path=/; Secure; SameSite=Lax`;
  return [
    `${REFERRALS_CONFIG.cookies.code}=${code}; ${attributes}; HttpOnly`,
    `${REFERRALS_CONFIG.cookies.note}=1; ${attributes}`,
  ];
}

/** The landing's response for `code` under `locale` (a routable locale). */
export async function inviteLanding(
  locale: string,
  code: string,
  deps: LandingDeps,
): Promise<Response> {
  const headers = landingHeaders(locale);
  try {
    if (await deps.programmeOn()) {
      const stored = await deps.activeCode(code);
      if (stored !== null) {
        for (const cookie of landingCookies(stored, await deps.cookieDays())) {
          headers.append("Set-Cookie", cookie);
        }
      }
    }
  } catch (error) {
    // The friend still lands on the home; the offer can be typed at checkout (§13 Q9).
    headers.delete("Set-Cookie");
    logger.error(
      { err: error instanceof Error ? error.name : "unknown" },
      "referrals.landing_failed",
    );
  }
  return new Response(null, { status: 302, headers });
}
