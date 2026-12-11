/**
 * **v3** (spec 004 §14 A-founder-2026-10-24a items 4.7 and 13; TASK-387; `home-*.dc.html`,
 * `.dest-chips`): the eyebrow, the heading and the line, then a wrap of chips (one sideways row on
 * a phone). Every destination by the same rule, from the registry: each chip links its own
 * country's guide where one exists in this locale (the visitor's choice made by clicking it, so a
 * direct link, item 3), in the one country order (`sortWeight`, then the name). No destination is
 * special-cased: the "featured destination's shop root" fallback and its "Poland first" order left
 * with the commerce structure (AC-73). Only a destination taking delivery dates
 * (`deliveryDatesOpen()`) is poppy and says "Delivering now"; a destination with no page is a
 * chip-shaped label with no link (never a dead control, A20).
 *
 * **The state, said once** (spec 043 §5.3 C, AC-9; TASK-291): while every destination shares one
 * state, it is the block's caption under the line and no chip carries it; when states differ,
 * every chip carries its own and there is no caption (`sharedStateKey()`).
 *
 * **At featured size** (spec 051 §2.5, AC-20; TASK-661; the `d051` block of `home-*.dc.html`):
 * the home names only the featured destinations (`featuredDestinations(locale)`, the shop set,
 * today the seven), in that list's order, then one text link to the hub stating the hub's own
 * count (`home.destinations.all`), on its own line under the chips. The home does not grow with
 * the registry: a guide-only destination never has a chip. With no featured destination the block
 * is the eyebrow, the heading, the line and the hub link only (no caption, no empty row).
 *
 * The id is `DESTINATIONS_ANCHOR`, the target older links into the home name.
 */
import { useTranslations } from "next-intl";
import type { ReactElement } from "react";

import { sharedStateKey } from "../../geo";

import { Chip } from "../primitives/Chip.tsx";
import { StateLine } from "../primitives/StateLine.tsx";
import {
  Display,
  Eyebrow,
  HEADING_EM,
  TextLink,
} from "../primitives/typography.tsx";

import {
  type DestinationStatusProvider,
  getDestinationStatusProvider,
} from "./destination-status-provider.ts";
import { HOME_BLEED, HOME_V3_SECTION } from "./HomeHero.tsx";

type LabelTranslator = (key: string) => string;

/** The id of the locale home's destinations section (the hub of every "where" question). */
export const DESTINATIONS_ANCHOR = "destinations";

const HEADING_ID = "destinations-heading";

/** The hub link under the chips: the hub's path and the number of destinations it lists. */
export interface DestinationsHubLink {
  readonly href: string;
  /** The hub's own count (`hubView(locale).destinations.length`, spec 007 AC-37). */
  readonly count: number;
}

export interface DestinationsGridProps {
  readonly locale: string;
  readonly headingLevel?: "h2" | "h3";
  readonly provider?: DestinationStatusProvider;
  /**
   * The featured destinations (`featuredDestinations(locale)`), in their order: the only chips
   * drawn. Absent, every destination the provider lists (a gallery or a seam test); the home
   * always passes it.
   */
  readonly featured?: readonly string[];
  /** The hub link under the chips; absent where the hub does not exist. */
  readonly hub?: DestinationsHubLink | undefined;
}

export function DestinationsGrid({
  locale,
  headingLevel = "h2",
  provider,
  featured,
  hub: hubLink,
}: DestinationsGridProps): ReactElement {
  const t = useTranslations() as unknown as LabelTranslator;
  const home = useTranslations("home");
  const hub = useTranslations("destinationsHub");
  const source = provider ?? getDestinationStatusProvider();
  // The provider owns the order (the one country order); the grid does not re-sort. The featured
  // list is in that same order, and when it is given it is the set and the order drawn.
  const listed = source.list(locale, (nameKey) => t(nameKey));
  const destinations =
    featured === undefined
      ? listed
      : featured.flatMap((iso2) =>
          listed.filter((destination) => destination.iso2 === iso2),
        );
  const shared = sharedStateKey(destinations);

  return (
    <section
      className={`bg-surface-raised ${HOME_V3_SECTION} ${HOME_BLEED}`}
      aria-labelledby={HEADING_ID}
      data-fo-destinations
      id={DESTINATIONS_ANCHOR}
    >
      <Eyebrow className="mb-[8px] text-xs">
        {home("destinations.eyebrow")}
      </Eyebrow>
      <Display as={headingLevel} id={HEADING_ID} size="2xl" className="m-0">
        {hub.rich("h1", HEADING_EM)}
      </Display>
      <p className="text-ink-muted m-0 mt-[6px] max-w-[70ch] text-sm">
        {home("destinations.body")}
      </p>
      {shared === undefined ? null : (
        <StateLine
          as="p"
          className="mt-[12px]"
          hook={{ "data-fo-destinations-state": "" }}
          live={destinations.some((destination) => destination.delivering)}
          text={t(shared)}
        />
      )}
      {/* The phone draws one row that scrolls (`.M .dest-chips`, spec 004 AC-49; TASK-232, QA-3
          D-12), named by the heading; from `md` the chips wrap. With no chip a link, the row
          takes the focus itself so the keyboard can scroll it. No featured destination: no row. */}
      {destinations.length === 0 ? null : (
        <ul
          aria-labelledby={HEADING_ID}
          className="m-0 mt-[18px] flex list-none gap-[10px] p-0 max-md:-mx-(--gutter-s) max-md:snap-x max-md:scroll-px-(--gutter-s) max-md:[scrollbar-width:none] max-md:overflow-x-auto max-md:overscroll-x-contain max-md:px-(--gutter-s) md:flex-wrap"
          data-fo-destination-chips
          {...(destinations.some(
            (destination) => destination.href !== undefined,
          )
            ? {}
            : { tabIndex: 0 })}
        >
          {destinations.map((destination) => (
            <li
              key={destination.iso2}
              className="flex-none snap-start"
              data-fo-destination={destination.iso2}
            >
              <Chip
                tone={destination.delivering ? "accent" : "neutral"}
                {...(destination.href === undefined
                  ? {}
                  : { href: destination.href })}
              >
                {t(destination.nameKey)}
                {shared === undefined ? (
                  <small
                    className={[
                      "text-fine font-normal",
                      destination.delivering
                        ? "text-on-accent"
                        : "text-ink-subtle",
                    ].join(" ")}
                  >
                    {t(destination.stateKey)}
                  </small>
                ) : null}
              </Chip>
            </li>
          ))}
        </ul>
      )}
      {hubLink === undefined ? null : (
        <p className="m-0 mt-[18px]" data-fo-destinations-all="">
          <TextLink
            arrow
            className="text-ui min-h-(--target-min)"
            href={hubLink.href}
          >
            {home("destinations.all", { count: hubLink.count })}
          </TextLink>
        </p>
      )}
    </section>
  );
}
