/**
 * The spec 018 fixture surfaces, by name (spec 018 AC-33, T-32; TASK-343, TASK-346).
 *
 * One list read by the fixture page (`./[locale]/[surface]/page.tsx`) and by the axe and keyboard
 * suite (`tests/a11y/spec-018.spec.ts`), so a surface added here is audited without a second
 * edit. Plain data, no imports: the Playwright suite imports it.
 *
 *  - `launch`: the states AC-33 names for the launch slice (the confirmation block, and tracking
 *    being made with the florist line, with the photo, closed with a refund line, cancelled by the
 *    buyer, cancelled by us with the refund line).
 *  - `account`: the pages the amended AC-33 names for task 4 and 5 (§14 A-founder-2026-10-22):
 *    sign-in signed out and sent, the order list, order detail, details, saved recipients,
 *    reminders, privacy and the guest privacy request.
 *
 * The lookup, the not-working page and the reminders unsubscribe page read no order and no flag,
 * so the suite audits the real routes for those instead of a fixture.
 */
export const SPEC_018_LAUNCH_SURFACES = [
  "confirmation",
  "tracking-being-made",
  "tracking-photo",
  "tracking-closed-refund",
  "tracking-cancelled-buyer",
  "tracking-cancelled-us",
] as const;

export const SPEC_018_ACCOUNT_SURFACES = [
  "account-sign-in",
  "account-sent",
  "account-orders",
  "order-detail",
  "details",
  "recipients",
  "reminders",
  "privacy",
  "privacy-request",
] as const;

export const SPEC_018_SURFACES = [
  ...SPEC_018_LAUNCH_SURFACES,
  ...SPEC_018_ACCOUNT_SURFACES,
] as const;

export type Spec018Surface = (typeof SPEC_018_SURFACES)[number];

/** The fixture page's path for `surface` in `locale`. */
export function spec018FixturePath(locale: string, surface: string): string {
  return `/dev/components/spec-018/${locale}/${surface}`;
}
