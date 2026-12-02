/**
 * The florist "Your days" form posts (spec 024 §5.3, AC-30; TASK-498): what one post may say, and
 * what the screen says back. Zod at the boundary: the intent, the date and the number are parsed
 * here before any command runs; the florist's own partner comes from the session, never the form.
 *
 * `intent` names the command: `set` a date's number (`setFloristDayCapacity`), `usual` takes the
 * date back to the usual number (`clearFloristDayCapacity`), `off` and `on` add and remove a day
 * off (`addFloristDayOff` with reason `day_off`: the florist is not asked why, and an illness
 * would be health data), `default` changes the usual number (`setFloristDefaultCapacity`).
 * The admin Capacity tab posts the same form; only an admin's `off` may carry a `reason`.
 */
import { z } from "zod";

import type { CapacityCommandResult } from "./commands.ts";

const DateField = z.iso.date();
const NumberField = z.coerce.number().int();

/** The longest reason an admin may give for a day off on a date with orders. */
export const REASON_MAX = 500;

export const DayFormSchema = z.discriminatedUnion("intent", [
  z.object({
    intent: z.literal("set"),
    date: DateField,
    capacity: NumberField,
  }),
  z.object({ intent: z.literal("usual"), date: DateField }),
  z.object({
    intent: z.literal("off"),
    date: DateField,
    /** Admin only: why a day with orders becomes a day off (the audit row's reason). */
    reason: z
      .string()
      .trim()
      .max(REASON_MAX)
      .transform((value) => (value === "" ? undefined : value))
      .optional(),
  }),
  z.object({ intent: z.literal("on"), date: DateField }),
  z.object({ intent: z.literal("default"), capacity: NumberField }),
]);
export type DayForm = z.infer<typeof DayFormSchema>;

/** A post's fields as the schema reads them (strings only; a file field is dropped). */
export function dayFormOf(formData: FormData): DayForm | null {
  const fields = Object.fromEntries(
    [...formData.entries()].filter(([key, value]) => {
      return !key.startsWith("$") && typeof value === "string";
    }),
  );
  const parsed = DayFormSchema.safeParse(fields);
  return parsed.success ? parsed.data : null;
}

/** What the screen says after a post, before it is put into words. */
export type DayOutcome =
  | { readonly kind: "saved" }
  | { readonly kind: "invalid" }
  | { readonly kind: "error" }
  | {
      readonly kind: "belowCommitted" | "usualBelowCommitted";
      readonly committed: number;
    }
  | { readonly kind: "dayOffHasOrders" }
  /** An admin's day off on a date with orders, posted without a reason. */
  | { readonly kind: "reasonRequired" };

/** The outcome of a command's answer for the form that posted it. */
export function dayOutcomeOf(
  form: DayForm,
  result: CapacityCommandResult,
): DayOutcome {
  if (result.ok) return { kind: "saved" };
  switch (result.reason) {
    case "invalid":
      return { kind: "invalid" };
    case "CAPACITY_BELOW_COMMITTED":
      return {
        kind:
          form.intent === "default" ? "usualBelowCommitted" : "belowCommitted",
        committed: result.committed,
      };
    case "DAY_OFF_HAS_ORDERS":
      return { kind: "dayOffHasOrders" };
    case "reason_required":
      return { kind: "reasonRequired" };
    case "forbidden":
      return { kind: "error" };
  }
}

/** The state the edit form keeps: the outcome in the florist's words, and which form it is. */
export interface DayActionState {
  readonly status:
    "idle" | "saved" | "refused" | "invalid" | "reasonRequired" | "error";
  readonly message: string;
  /** After an admin's day off: the orders still with the florist, each with its reroute link. */
  readonly reroute?: readonly {
    readonly reference: string;
    readonly href: string;
  }[];
}

/** The state's status for an outcome. */
export function dayStatusOf(outcome: DayOutcome): DayActionState["status"] {
  switch (outcome.kind) {
    case "saved":
      return "saved";
    case "invalid":
      return "invalid";
    case "error":
      return "error";
    case "reasonRequired":
      return "reasonRequired";
    default:
      return "refused";
  }
}
