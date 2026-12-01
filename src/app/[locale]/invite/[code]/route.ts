/**
 * @purpose `GET /{locale}/invite/{code}`: the friend's offer link, a 302 home with two cookies
 * @spec 050
 *
 * Spec 050 §2.3, §5.4, §6; AC-9 (TASK-486). A no-store route handler; the answer is
 * `inviteLanding`'s (`modules/referrals/landing.ts`). Only `GET` is exported, so any other method
 * answers 405. `robots.txt` disallows `/*\/invite/`; the code segment is redacted in Sentry.
 */
import { notFound } from "next/navigation";

import { routableLocale } from "@/modules/i18n";
import { withExecutor } from "@/modules/orders";
import {
  inviteLanding,
  landingCode,
  loadProgramme,
  referralsProgrammeOn,
} from "@/modules/referrals";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ locale: string; code: string }> },
): Promise<Response> {
  const { locale, code } = await params;
  const routable = routableLocale(locale)?.code;
  if (routable === undefined) notFound();
  return inviteLanding(routable, code, {
    programmeOn: referralsProgrammeOn,
    activeCode: (text) =>
      withExecutor(undefined, "referrals.landing", (executor) =>
        landingCode(executor, text),
      ),
    cookieDays: async () =>
      (
        await withExecutor(undefined, "referrals.landing", loadProgramme)
      ).cookieDays,
  });
}
