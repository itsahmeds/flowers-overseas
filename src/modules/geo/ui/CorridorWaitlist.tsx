/**
 * The waiting-list block of a guide-only guide (spec 051 §2.4, §5.3, AC-16;
 * `docs/design/wireframes/corridor-country-{desktop,mobile}.dc.html`, the `d051` block
 * `.d51-wl`; TASK-663).
 *
 * A full-bleed cream band (`--color-paper-2`) on the corridor sections' 4fr:7fr grid: the
 * `corridor.waitlist.heading` `<h2>` on the start side; on the end side `corridor.waitlist.body`
 * with the destination's "in" form, then the existing `WaitlistForm`, **unchanged**: one email
 * field, one unticked box labelled `waitlist.consent` with the privacy link, `waitlist.submit`, a
 * hidden `country`, posting to the waitlist route with an empty `next`. The route re-decides the
 * country itself (`notLiveTarget()`), stores the row, sends the double opt-in and answers 303 to the
 * not-live page with the outcome, so this block never shows a result or an error: it is cached
 * HTML, the same for everyone. No cookie, no `Vary`, no script.
 *
 * It renders only from `view.waitlist`, which the route fills where, and only where, the route
 * would accept the post and the locale's privacy notice exists (`CorridorWaitlistSlot`). Its
 * `id` is the first screen's jump-link target.
 */
import { useTranslations } from "next-intl";
import type { ReactElement } from "react";

import { WaitlistForm } from "../../ui/index.ts";
import type { CorridorView, CorridorWaitlistSlot } from "../corridor.ts";

import { CORRIDOR_H2 } from "./CorridorSection.tsx";
import { registryLabel } from "./labels.ts";

/** The block's in-page anchor: the first screen's `corridor.waitlist.jump` points here. */
export const CORRIDOR_WAITLIST_ANCHOR = "waitlist";

export interface CorridorWaitlistProps {
  readonly view: Pick<CorridorView, "iso2" | "inKey">;
  readonly waitlist: CorridorWaitlistSlot;
  /** The destination's name in the reader's language: the consent sentence names it. */
  readonly country: string;
}

export function CorridorWaitlist({
  view,
  waitlist,
  country,
}: CorridorWaitlistProps): ReactElement {
  const t = useTranslations();
  const c = useTranslations("corridor");
  return (
    <section
      aria-labelledby="corridor-waitlist"
      className="bg-paper-2 mt-[56px] scroll-mt-[24px] py-[48px] shadow-[0_0_0_100vmax_var(--color-paper-2)] [clip-path:inset(0_-100vmax)] md:mt-(--section-fluid) md:py-[72px]"
      data-fo-corridor-waitlist={view.iso2}
      id={CORRIDOR_WAITLIST_ANCHOR}
    >
      <div className="grid items-start gap-[16px] lg:grid-cols-[5fr_7fr] lg:gap-[48px] xl:grid-cols-[4fr_7fr] xl:gap-[72px]">
        <h2 className={CORRIDOR_H2} id="corridor-waitlist">
          {c("waitlist.heading")}
        </h2>
        <div className="grid max-w-[560px] min-w-0 gap-[22px]">
          <p className="text-ink-muted text-body m-0">
            {c("waitlist.body", {
              inCountry: registryLabel(t, view.inKey),
            })}
          </p>
          <WaitlistForm
            action={waitlist.action}
            consent={t("waitlist.consent", { country })}
            country={view.iso2.toLowerCase()}
            emailLabel={t("footer.reminders.emailLabel")}
            privacy={{
              label: t("footer.link.privacy"),
              href: waitlist.privacyHref,
            }}
            submitLabel={t("waitlist.submit")}
          />
        </div>
      </div>
    </section>
  );
}
