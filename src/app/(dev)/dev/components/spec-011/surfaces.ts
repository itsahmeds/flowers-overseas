/**
 * The spec 011 signed-in fixture surfaces, by name (spec 011 AC-34, T-34; TASK-216).
 *
 * One list read by the fixture page (`./[surface]/page.tsx`) and by the axe, keyboard and visual
 * suites (`tests/a11y/spec-011.spec.ts`, `tests/visual/spec-011.spec.ts`), so a surface added here
 * is audited without a second edit. Plain data, no imports: the Playwright suites import it.
 *
 * AC-34's signed-in templates: the inbox list empty and with offers, the order as an offer and
 * accepted, and the photo step. `order-out-for-delivery` is the keyboard run's middle step
 * (accept → out for delivery → delivered with photo). The public pages and sign-in read no
 * database, so the suites audit their real routes instead.
 */
export const SPEC_011_SURFACES = [
  "inbox-empty",
  "inbox-offers",
  "order-offer",
  "order-accepted",
  "order-out-for-delivery",
  "photo-step",
] as const;

export type Spec011Surface = (typeof SPEC_011_SURFACES)[number];

/** The fixture page's path for a surface. */
export function spec011FixturePath(surface: Spec011Surface): string {
  return `/dev/components/spec-011/${surface}`;
}
