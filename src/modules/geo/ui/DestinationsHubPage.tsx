/**
 * The all-destinations hub (spec 007 §5.3's hub row, AC-17, AC-19, AC-20, AC-24; spec 051 §2.5,
 * §2.6, AC-19, A-orchestrator-2026-12-11a items 1 to 3;
 * `docs/design/wireframes/all-destinations-desktop.dc.html` and `-mobile`, the `d051` block;
 * TASK-092, TASK-662).
 *
 * The `d051` block order, top to bottom: breadcrumb (the back link on a phone) · on the cream band
 * the white letter with the eyebrow and the `<h1>` on its start side and **the region jump list**
 * on its end side (spec 051 replaced the 28 pills: four plain in-page anchors, each the region's
 * heading over its names in muted text; on a phone one row of four pill anchors under the phone
 * intro) · the lede (`destinationsHub.intro`) · one section per region in `countryRegions` order,
 * an `<h2>` and the region's destinations: a grid of ruled cells from `md` (two columns, the
 * board's three from `lg`, so a 28 px name never sits in a column under twelve of its own
 * characters, spec 004 AC-118), ruled rows on a phone. In a locale where no destination has a page
 * (`de`, `pl`) the whole-page empty state replaces the jump list and the regions.
 *
 * Two kinds of destination, and nothing between them:
 *
 *  - **with a guide in this locale**: the whole cell is one link, with the name, its state line,
 *    the guide's own authored teaser (`seoDescription`, so the hub never describes a country in
 *    words nobody reviewed) and the read-the-guide line; on a phone the name, the state and a
 *    chevron;
 *  - **without one**: the name and its state line as text. No `<a>`, no `href`, no disabled link
 *    (spec 004 AC-14 extended to this page).
 *
 * **The state is said per row** (A-orchestrator-2026-12-11a item 1): "Waiting list open" for a
 * guide-only destination, "Ordering opens soon" for a priced demo one, "Delivering now" for a live
 * corridor. There is no shared caption: the states differ by data.
 *
 * Which kind a destination is, and its state, is `hubView()`'s answer, not this component's, so a
 * `guidePublished` flip moves a destination between them with no template edit (AC-7).
 *
 * What is deliberately absent: no price (§13 Q2), no country count written into the copy (the
 * intro's number is `view.destinations.length`, through an ICU plural; AC-37), no map, no flag, no
 * photo, no "featured" section (founder ruling 2026-09-15 (c)), no search, no filter, no
 * waiting-list field and no client island: the page renders with JavaScript disabled (AC-24).
 */
import { useTranslations } from "next-intl";
import type { ReactElement } from "react";

import { formatList } from "../../i18n/index.ts";
import {
  Container,
  Display,
  Eyebrow,
  Icon,
  StateLine,
  Text,
} from "../../ui/index.ts";
import { DESTINATION_STATE_KEYS } from "../destination-state.ts";
import {
  type HubDestinationView,
  type HubRegionView,
  hubView,
} from "../hub.ts";

import { CorridorBreadcrumb } from "./CorridorBreadcrumb.tsx";
import { countryName, localeCode, registryLabel } from "./labels.ts";

export interface DestinationsHubPageProps {
  /** The locale the URL names. The view model is built here, from the catalogue this component
   * already holds — `DestinationsGrid`'s shape, so the route stays thin (`plan/01` §5). */
  readonly locale: string;
}

/** The in-page anchor of one region's section: the jump list's target. */
function regionAnchor(region: HubRegionView): string {
  return `hub-${region.region}`;
}

/** "Delivering now" carries the success dot; every other state the quiet one (`StateLine`). */
function isLive(destination: HubDestinationView): boolean {
  return destination.stateKey === DESTINATION_STATE_KEYS.deliveringNow;
}

/**
 * One destination of a region (`.d51-cell` from `md`, `.d51-row` below it). Same HTML at every
 * width: only CSS differs, so the phone and the desktop cannot list different things.
 */
function RegionDestination({
  destination,
  country,
  state,
  readGuide,
}: {
  readonly destination: HubDestinationView;
  readonly country: string;
  readonly state: string;
  readonly readGuide: string;
}): ReactElement {
  // The phone's ruled row (64 px, the name over its state, a chevron on the end side when the row
  // links) becomes the desktop's ruled cell (a rule above, the name in the display face at 28 px,
  // the state, the teaser and "Read the guide" stacked; the cells of a grid row share its height).
  const cell =
    "border-rule flex min-h-[64px] items-center justify-between gap-[12px] border-b py-[12px] md:block md:h-full md:min-h-(--target-min) md:border-t md:border-b-0 md:pt-[20px] md:pb-[28px]";
  const nameId = `hub-destination-${destination.iso2.toLowerCase()}`;
  const linked = destination.href !== undefined;
  const body = (
    <span className="grid min-w-0 gap-[2px] md:gap-[8px]">
      <Display
        as="span"
        size="xl"
        className={`text-[21px] leading-[1.2] md:text-[28px] md:leading-[1.1] ${linked ? "decoration-1 underline-offset-[5px] group-hover:underline" : "text-ink-muted"}`}
        {...(linked ? { id: nameId } : {})}
      >
        {country}
      </Display>
      <StateLine
        className="max-md:text-fine"
        hook={{ "data-fo-hub-state": destination.stateKey }}
        live={isLive(destination)}
        text={state}
      />
      {linked && destination.teaser !== undefined ? (
        <Text
          as="span"
          size="sm"
          tone="muted"
          className="leading-[1.5] max-md:hidden"
        >
          {destination.teaser}
        </Text>
      ) : null}
      {linked ? (
        <span className="link mt-[4px] text-sm max-md:hidden">{readGuide}</span>
      ) : null}
    </span>
  );
  if (!linked) {
    return (
      <li data-fo-hub-destination={destination.iso2} data-fo-hub-linked="false">
        <div className={cell}>{body}</div>
      </li>
    );
  }
  return (
    <li data-fo-hub-destination={destination.iso2} data-fo-hub-linked="true">
      <a
        aria-labelledby={nameId}
        className={`${cell} group text-ink [text-decoration:none]`}
        data-fo-hub-row={destination.iso2}
        href={destination.href}
      >
        {body}
        <Icon
          className="text-ink-subtle flex-none md:hidden"
          name="chevron-end"
          size={18}
        />
      </a>
    </li>
  );
}

/** The empty state's row (`de`, `pl`): the name and the no-guide line, never a link. */
function EmptyStateDestination({
  destination,
  country,
  noGuide,
}: {
  readonly destination: HubDestinationView;
  readonly country: string;
  readonly noGuide: string;
}): ReactElement {
  return (
    <li
      className="border-rule md:py-lg grid grid-cols-1 items-baseline gap-[6px] border-b py-[20px] md:grid-cols-[220px_minmax(0,1fr)] md:gap-x-[32px]"
      data-fo-hub-destination={destination.iso2}
      data-fo-hub-linked="false"
    >
      <Display as="span" size="xl" className="text-ink-muted md:text-[30px]">
        {country}
      </Display>
      <Text as="span" size="md" tone="muted">
        {noGuide}
      </Text>
    </li>
  );
}

export function DestinationsHubPage({
  locale,
}: DestinationsHubPageProps): ReactElement {
  const t = useTranslations();
  const hub = useTranslations("destinationsHub");
  const footer = useTranslations("footer");
  const view = hubView(locale, (nameKey) => registryLabel(t, nameKey));
  // The intro's country count is this view's own list (spec 007 §14 A-orchestrator-2026-11-01b,
  // AC-37; spec 051 AC-19; TASK-431): the rows below and the number above are one array, so a hub
  // row added by a data flip changes both in the same render, with no copy or code change.
  const count = view.destinations.length;
  const named = (destination: HubDestinationView): string =>
    countryName(t, destination.nameKey);

  return (
    <Container as="main" id="main" data-fo-destinations-hub={view.locale}>
      <div className="pb-(--section-fluid)">
        {/* The first screen (`d051`): from `md` up, on the cream band, one white letter holding
            the eyebrow and the `<h1>` on its start side and the region jump list on its end side.
            Below `md`: the back link, the `<h1>`, the phone intro and the jump list as one row of
            pill anchors. No photograph: the LCP element is the `<h1>` (A23 clause 7). */}
        <section
          aria-labelledby="destinations-h1"
          className="md:bg-paper-2 flow-root md:pb-[24px] md:shadow-[0_0_0_100vmax_var(--color-paper-2)] md:[clip-path:inset(0_-100vmax)]"
          data-fo-hub-band
          data-register="cream"
        >
          <CorridorBreadcrumb crumbs={view.breadcrumb} />
          <div className="md:bg-card md:rounded-letter md:shadow-letter grid grid-cols-1 items-start gap-[12px] pt-[4px] md:mt-[24px] md:grid-cols-12 md:gap-x-[32px] md:px-[52px] md:pt-[48px] md:pb-[44px]">
            <div className="grid justify-items-start gap-[12px] md:col-span-12 md:gap-[18px] lg:col-span-6">
              <Eyebrow className="max-md:hidden">
                {footer("link.destinations")}
              </Eyebrow>
              <Display as="h1" id="destinations-h1" size="display">
                {/* The value marks the home heading's italic phrase (spec 004 §14
                    A-founder-2026-10-14d; TASK-231). This page's heading is not on that list, so
                    the marker renders as plain words here. */}
                {hub.rich("h1", { em: (chunks) => chunks })}
              </Display>
              <Text
                as="p"
                size="sm"
                tone="subtle"
                className="md:hidden"
                id="destinations-phone-intro"
              >
                {hub("phoneIntro", { count })}
              </Text>
            </div>
            {view.empty ? null : (
              // The region jump list (`.d51-jumps`, `.d51-mjump`): plain anchors to each region's
              // section, no script. From `md` four ruled rows, the heading over the region's
              // names; below `md` one horizontal row of pills, the heading alone.
              <ul
                className="md:border-rule flex list-none gap-[8px] p-0 py-[4px] max-md:-mx-(--gutter-s) max-md:[scrollbar-width:none] max-md:overflow-x-auto max-md:overscroll-x-contain max-md:px-(--gutter-s) md:col-span-12 md:grid md:gap-0 md:border-t md:py-0 lg:col-span-6"
                data-fo-hub-jumps
              >
                {view.regions.map((region) => (
                  <li className="flex-none" key={region.region}>
                    <a
                      className="bg-card text-ink md:border-rule inline-flex min-h-(--target-min) items-center rounded-full px-[16px] text-sm font-bold whitespace-nowrap shadow-[inset_0_0_0_1px_var(--color-rule)] [text-decoration:none] md:grid md:gap-[2px] md:rounded-none md:border-b md:bg-transparent md:px-0 md:py-[14px] md:font-normal md:whitespace-normal md:shadow-none"
                      data-fo-hub-jump={region.region}
                      href={`#${regionAnchor(region)}`}
                    >
                      <span className="md:display flex items-center justify-between gap-[12px] md:text-[24px] md:leading-[1.2]">
                        {registryLabel(t, region.headingKey)}
                        <Icon
                          className="text-link flex-none rotate-90 max-md:hidden rtl:-rotate-90"
                          name="arrow-end"
                          size={20}
                        />
                      </span>
                      <span className="text-ink-subtle text-sm max-md:hidden">
                        {region.destinations.map(named).join(" · ")}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* The lede, directly under the first screen (A24 clause 2: over two lines, it moves). */}
        <div className="pt-[32px] max-md:hidden md:pt-[28px]" data-fo-hub-lede>
          <Text size="lg" tone="muted" className="max-w-(--measure-lede)">
            {hub("intro", { count })}
          </Text>
        </div>

        {/* The whole-page empty state: every destination as text, named in one sentence and then
            listed with its no-guide line. It is a page, not a 404 — the URL is in the locale's own
            navigation (the artboards' "Empty states" block). */}
        {view.empty ? (
          <section data-fo-hub-empty>
            <Text measure>
              {hub("emptyBody", {
                destinations: formatList(
                  view.destinations.map(named),
                  localeCode(view.locale),
                ),
              })}
            </Text>
            <ul className="border-rule mt-lg list-none border-t p-0">
              {view.destinations.map((destination) => (
                <EmptyStateDestination
                  country={named(destination)}
                  destination={destination}
                  key={destination.iso2}
                  noGuide={hub("noGuide", { country: named(destination) })}
                />
              ))}
            </ul>
          </section>
        ) : null}

        {view.regions.map((region, index) => (
          <section
            aria-labelledby={`hub-region-${region.region}`}
            className={`scroll-mt-[24px] pt-[36px] ${index === 0 ? "md:pt-[56px]" : "md:pt-[72px]"}`}
            data-fo-hub-region={region.region}
            id={regionAnchor(region)}
            key={region.region}
          >
            <Display
              as="h2"
              size="2xl"
              id={`hub-region-${region.region}`}
              className="mb-[10px] text-[26px] leading-[1.15] md:mb-[22px] md:text-[38px]"
            >
              {registryLabel(t, region.headingKey)}
            </Display>
            <ul className="border-rule list-none border-t p-0 md:grid md:grid-cols-2 md:gap-x-[32px] md:border-t-0 lg:grid-cols-3">
              {region.destinations.map((destination) => (
                <RegionDestination
                  country={named(destination)}
                  destination={destination}
                  key={destination.iso2}
                  readGuide={hub("readGuide")}
                  state={registryLabel(t, destination.stateKey)}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Container>
  );
}
