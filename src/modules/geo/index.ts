/**
 * The only import path into the geo module (spec 007 §5.2; TASK-087).
 *
 * Corridor content, and later countries, cities, postcodes, holidays, cutoffs and the occasion
 * calendar. Owned by: spec 007 (corridor content), spec 002 (data), spec 009 (cutoffs).
 *
 * TASK-087 opened it with the corridor content model: the schema every authored guide parses
 * under, the view model a corridor page renders, and the projection spec 002's
 * `country_locale_content` inherits. The provider objects themselves are **not** exported — a
 * caller that could name `staticCountryContentProvider` could swap the corpus at runtime, which
 * is what the seam of `content/provider.ts` exists to prevent (spec 007 AC-4).
 *
 * TASK-123 added `delivery/` (spec 009 §2): the cutoff, the holiday list and the date grid the
 * product page renders — the four things spec 005's `availability.ts` declared as a seam and
 * refused to implement.
 *
 * TASK-089 added `occasions/` (spec 007 §13 Q7): `occasionDate` for the six `plan/03` §9 rule
 * types and the per-destination calendar; spec 009 consumes them and adds `plan/13` B15's seventh.
 */
export {
  CountryLocaleContentSchema,
  CountryOperationsSchema,
  FaqItemSchema,
  BODY_WORD_MIN,
  FAQ_MAX,
  FAQ_MIN,
  INTRO_WORD_MAX,
  INTRO_WORD_MIN,
  RELATED_MAX,
  RELATED_MIN,
  SEO_DESCRIPTION_MAX,
  SEO_TITLE_MAX,
  corridorStates,
  type CorridorState,
  type CountryLocaleContent,
  type CountryOperations,
  type FaqItem,
} from "./content/schemas.ts";
export {
  CORRIDOR_CONTENT_DIR,
  corridorContentPath,
  parseCorridorContent,
  parseCorridorContentOrThrow,
  type ContentParseIssue,
  type ContentParseResult,
} from "./content/parse.ts";
export {
  COUNTRY_LOCALE_CONTENT_NATURAL_KEY_COLUMNS,
  COUNTRY_LOCALE_CONTENT_ROW_COLUMNS,
  toCountryLocaleContentRow,
  type CountryLocaleContentRow,
} from "./content/projections.ts";
export {
  corridorContentView,
  listCorridorContent,
  relatedCorridorViews,
  type CorridorContentView,
} from "./content/view.ts";
export type { CountryContentProvider } from "./content/provider.ts";
// The committed guide files as the deployment serves them: the translations queue reads them
// beside the review ledger (spec 012b §2.9; TASK-303).
export { corridorCorpus, type CorridorSourceFile } from "./content/corpus.ts";
// The state word a list prints for a destination (spec 051 A-orchestrator-2026-12-11a item 1).
export {
  DESTINATION_STATE_KEYS,
  destinationStateKey,
} from "./destination-state.ts";
// Occasion calendar (TASK-089).
export {
  type DatedOccasion,
  type IsoDate,
  MAX_YEAR,
  MIN_YEAR,
  NEXT_OCCASIONS_HORIZON_MONTHS,
  type OccasionCalendarRow,
  type OccasionRuleKind,
  committedOccasionCalendar,
  easterSunday,
  nextOccasions,
  nextOccurrenceDates,
  observedUndatedOccasions,
  occasionDate,
  occasionDates,
  orthodoxEasterSunday,
  upcomingOccasions,
} from "./occasions/index.ts";
// The delivery calendar (spec 009 §2, §5.2; TASK-123): spec 005's `CutoffEvaluator` implemented,
// the grid the product page renders in the destination's own zone, and the three picker states.
// `./delivery/schemas.ts` and the holiday provider object stay out of the barrel — see its header.
export {
  CALENDAR_REASON_KEYS,
  COUNTRY_HOLIDAY_NATURAL_KEY_COLUMNS,
  COUNTRY_HOLIDAY_ROW_COLUMNS,
  DELIVERY_WINDOW_DAYS,
  DELIVERY_WINDOW_MAX_DAYS,
  NEXT_AVAILABLE_HORIZON_DAYS,
  ALL_BOOKED_NOTICE_KEY,
  FULLY_BOOKED_REASON,
  NOT_ORDERABLE_REASON,
  PICKER_NOTICE_KEYS,
  type DeliveryCalendarDay,
  type DeliveryCapacityDay,
  type OrderByLine,
  type CalendarContext,
  type CountryHoliday,
  type CountryHolidayRow,
  type CutoffReading,
  type DeliveryCalendarOptions,
  type DeliveryDate,
  type DeliveryReasonKey,
  type DeliveryWindow,
  type DeliveryPlanInput,
  type DeliveryWindowInput,
  type HolidayProvider,
  type PickerState,
  type PickerStateTerms,
  checkoutDeliveryWindow,
  checkoutEntries,
  checkoutEntryFor,
  type CheckoutDeployment,
  type CheckoutEntry,
  cutoffAt,
  deliveryCalendar,
  deliveryReasonKeys,
  deliveryWindow,
  pickerState,
  pickerStateFrom,
  pickerStates,
  reasonFor,
  toCountryHolidayRow,
  // The delivery countdown's facts (spec 004 §14 A-founder-2026-10-24a item 10; TASK-393).
  DELIVERY_SLOT_COUNT,
  type DeliverySlot,
  type DeliverySlots,
  nextDeliverySlots,
  // Zone arithmetic (spec 016 §5.2 routing windows; TASK-327).
  addDays,
  instantAt,
  minuteOfDay,
  zonedDate,
  zonedMinuteOfDay,
  // Monthly flowers' dates (spec 049 §5.2; TASK-481).
  type PlanScheduleInput,
  type PlanScheduleResult,
  type StandardDateSources,
  daysBetween,
  holidayCoverageUntil,
  isClosedHoliday,
  isStandardDate,
  monthlyTarget,
  nextStandardDate,
  planSchedule,
} from "./delivery/index.ts";
// The corridor page: existence rule, states, view model and blocks (spec 007 §5.2; TASK-091).
export {
  CORRIDOR_CALENDAR_MONTHS,
  CORRIDOR_STATE_TERMS,
  type CorridorStateTerms,
  type CorridorCrumb,
  type CorridorFactsView,
  type CorridorLiveSlots,
  type CorridorShopChip,
  type CorridorOccasionView,
  type CorridorPageParams,
  type CorridorRelatedView,
  type CorridorUndatedOccasionView,
  type CorridorView,
  type CorridorViewOptions,
  type CorridorWaitlistSlot,
  HUB_LINK_ID,
  corridorAlternatePaths,
  corridorIso2ForSlug,
  corridorPageExists,
  corridorSlug,
  corridorState,
  corridorStateFrom,
  corridorStateKey,
  corridorStateKeyFor,
  corridorView,
  destinationsHubHref,
  listCorridorPages,
  sharedStateKey,
} from "./corridor.ts";
export {
  type MarkdownBlock,
  type MarkdownSpan,
  markdownBlocks,
} from "./content/markdown.ts";
// The `ActivePartnersProvider` **interface** only: the provider object and the injection hook stay
// module-internal for `content/provider.ts`'s reason — a caller able to name them could make the
// site claim to deliver somewhere (spec 007 §13 Q3, AC-8).
export type { ActivePartnersProvider } from "./partners.ts";
export { CorridorPage, type CorridorPageProps } from "./ui/CorridorPage.tsx";
// Spec 007's delivery-facts block, narrowed to the three values it renders from, so spec 009's
// product page reuses it unchanged rather than re-implementing it (TASK-126 E-1 (a)). The route
// mounts it; `ui/product` cannot import it, because `geo/ui` imports the `ui` barrel.
export { DeliveryFacts, type DeliveryFactsProps } from "./ui/CorridorFacts.tsx";
// The all-destinations hub: the one link predicate, the hub's view model and its page (TASK-092).
export {
  type HubDestinationView,
  type HubRegionView,
  type HubView,
  corridorLinkHref,
  hubView,
} from "./hub.ts";
export {
  DestinationsHubPage,
  type DestinationsHubPageProps,
} from "./ui/DestinationsHubPage.tsx";
// Country go-live's rules (spec 012b §2.8, AC-25; TASK-300): the three boundaries of §5.2, the
// preflight's reasons, the status graph and the fiscal inputs. The database half (the facts, the
// two commands) is `src/modules/admin/countries.ts`.
export {
  CountryStatusFlipSchema,
  GoLiveFiscalFieldsSchema,
  PreflightResultSchema,
  VatRateBpSchema,
  confirmsCode,
  coreRangeOverride,
  coreRangeVerdict,
  evaluatePreflight,
  fiscalInputsFor,
  flipRefusal,
  preflightReasons,
  supplyModels,
  type CoreFlorists,
  type CoreRangeVerdict,
  type CountryStatusFlip,
  type FlipRefusal,
  type GoLiveFiscalFields,
  type PreflightFacts,
  type PreflightReason,
  type PreflightResult,
  type SupplyModel,
} from "./go-live.ts";
// The country calendar (spec 024 §5.2; TASK-496): peak and closed days as data, and the
// provider spec 005's `dateSurcharges()` reads peak surcharges through.
export {
  CalendarDayInputSchema,
  CountryCalendarDaySchema,
  PeakSuggestionSchema,
  calendarDayKinds,
  type CalendarDayInput,
  type CalendarDayKind,
  type CountryCalendarDay,
  type OrderBy,
  type PeakSuggestion,
} from "./calendar-days/schemas.ts";
export {
  type CalendarDayProvider,
  calendarDayProvider,
} from "./calendar-days/provider.ts";
// What the calendar reads besides committed data, and capacity over a transaction (spec 024
// §5.2, §5.4; TASK-497).
export {
  CAPACITY_FLAG_KEY,
  type CapacityExecutor,
  type CapacityMode,
  type CapacityQuery,
  type CalendarFacts,
  type CalendarFactsDeps,
  capacityFlagOn,
  dayCapacityIn,
  deliveryFacts,
  peakReadinessFactsIn,
} from "./delivery/facts.ts";
// Spec 024 §5.2 (TASK-499): the peak readiness digest's facts (A3).
export type {
  PeakReadinessFacts,
  ReadinessFlorist,
} from "./db/capacity-jobs.ts";
// A destination's capacity per date (spec 024 §5.2; TASK-496).
export {
  DayCapacitySchema,
  dayCapacityFrom,
  dayCapacityStates,
  type DayCapacity,
  type UnavoidableSurcharge,
  unavoidableSurcharge,
} from "./delivery/capacity.ts";
