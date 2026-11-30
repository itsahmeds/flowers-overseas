/**
 * The business form's state between posts (spec 048 §2, §5.3; AC-9, AC-10, AC-14; TASK-480):
 * plain data, so `useActionState` carries it with JavaScript on and off. The form island imports
 * this file and nothing else of the module, so no schema, sink or mailer reaches the browser.
 *
 * `invalid`: field errors, every answer kept. `limited`: too many at once, or a body too large to
 * read (the same notice). `failed`: the enquiry could not be stored. `closed`: the form flag is
 * off. Each refused post counts one more `attempt`, which moves focus again.
 */
import type {
  BusinessEntries,
  BusinessErrorCode,
  BusinessField,
} from "./schemas.ts";
import type { SubmitBusinessOutcome } from "./submit.ts";

export type BusinessFormStatus =
  "idle" | "invalid" | "limited" | "failed" | "closed";

export interface BusinessFormState {
  readonly status: BusinessFormStatus;
  readonly attempt: number;
  readonly values: BusinessEntries;
  readonly errors: Partial<Record<BusinessField, BusinessErrorCode>>;
}

export const INITIAL_BUSINESS_STATE: BusinessFormState = Object.freeze({
  status: "idle",
  attempt: 0,
  values: {},
  errors: {},
});

/** The state a refused post re-renders with; `kept` are the answers to show again. */
export function refusedState(
  previous: BusinessFormState,
  outcome: Exclude<SubmitBusinessOutcome, { kind: "sent" }>,
  kept: BusinessEntries,
): BusinessFormState {
  const attempt = previous.attempt + 1;
  switch (outcome.kind) {
    case "invalid":
      return {
        status: "invalid",
        attempt,
        values: outcome.values,
        errors: outcome.errors,
      };
    case "too_large":
    case "limited":
      return { status: "limited", attempt, values: kept, errors: {} };
    case "failed":
    case "closed":
      return { status: outcome.kind, attempt, values: kept, errors: {} };
  }
}
