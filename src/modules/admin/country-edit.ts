/**
 * The country editor's commands (spec 012b §2.9 "Country operations and corridor flags", §5.2
 * `updateCountryOperations` / `setCorridorFlags`, AC-24; TASK-305).
 *
 *  - `updateCountryOperations`: the IANA zone, same-day cutoff, delivery days and Sunday rule,
 *    validated by `CountryOperationsSchema`, the schema the seed and `countries.ts` parse with,
 *    so a refusal carries that schema's own message.
 *  - `setCorridorFlags`: `guidePublished`, refused when the destination it would leave breaks
 *    spec 007's refinement in `CountryConfigSchema` (a corridor page needs `live` or a published
 *    guide), with that refinement's message.
 *
 * Each needs `country.edit` (admin, ops) and a reason, writes one row inside `withAdminContext`
 * (the audit trigger records before and after), and calls `invalidate()` once with the §5.4
 * country facts set (`country:{iso2}`, `corridor:{iso2}`, `catalog:{iso2}`), whose
 * `country:` tag re-reads the served registry first (`src/modules/geo/db/runtime.ts`).
 *
 * `corridorPagePublished` has no column (the cutover kept it in `countries.ts`): its switch is a
 * carry-forward in `docs/tasks/TASK-305.md`.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import {
  CountryConfigSchema,
  type CountryIso2,
  CountryOperationsSchema,
  type CountryStatus,
  countryConfig,
  countryStatuses,
  isCountryIso2,
} from "@/config/countries";
import { applyCommand, commandOutcome } from "@/lib/command-tags";
import type { DbActor } from "@/lib/db";

import { type AdminRole, can } from "./permissions";
import { type AdminRunner, adminRunner } from "./users";

/** The audit actions (lowercase and dotted, `audit_log_action_check`). */
export const COUNTRY_EDIT_ACTIONS = Object.freeze({
  operations: "country.operations.set",
  corridor: "country.corridor.set",
} as const);

/** The path of spec 007's refinement in `CountryConfigSchema`: a corridor page needs a reason. */
const CORRIDOR_REFINEMENT_PATH = "corridorPagePublished";

const Iso2Schema = z
  .string()
  .regex(/^[A-Z]{2}$/u)
  .refine(isCountryIso2);
const ReasonSchema = z.string().trim().min(1).max(500);

/** §5.2 `CountryOperationsEditSchema`: the seed's operations schema, a destination, a reason. */
export const CountryOperationsEditSchema = z.strictObject({
  iso2: Iso2Schema,
  operations: CountryOperationsSchema,
  reason: ReasonSchema,
});

/** §5.2 `CorridorFlagsEditSchema`. */
export const CorridorFlagsEditSchema = z.strictObject({
  iso2: Iso2Schema,
  guidePublished: z.boolean(),
  reason: ReasonSchema,
});

export type CountryEditResult =
  | { readonly ok: true; readonly iso2: string; readonly changed: boolean }
  | { readonly ok: false; readonly reason: "forbidden" | "notFound" }
  | {
      readonly ok: false;
      readonly reason: "invalid";
      /** The schema's own messages, by field path (`operations.ianaZone`). */
      readonly issues: readonly {
        readonly path: string;
        readonly message: string;
      }[];
    };

export interface CountryEditActor extends DbActor {
  readonly roles: readonly AdminRole[];
}

export interface CountryEditDeps {
  readonly run: AdminRunner;
  readonly invalidate: (tags: readonly string[]) => Promise<unknown>;
}

function invalid(error: z.ZodError): CountryEditResult {
  return {
    ok: false,
    reason: "invalid",
    issues: error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    })),
  };
}

const RowSchema = z.object({
  id: z.uuid(),
  status: z.enum(countryStatuses),
  iana_zone: z.string(),
  same_day_cutoff_local: z.string().nullable(),
  delivery_days: z.array(z.string()),
  sunday_delivery: z.string(),
  guide_published: z.boolean(),
});

const ROW_SELECT = sql`SELECT id, status, iana_zone,
    to_char(same_day_cutoff_local, 'HH24:MI') AS same_day_cutoff_local,
    delivery_days, sunday_delivery, guide_published
  FROM public.country`;

async function finish(
  result: CountryEditResult,
  deps: CountryEditDeps,
): Promise<CountryEditResult> {
  if (!result.ok || !result.changed) return result;
  return applyCommand(
    commandOutcome(result, { kind: "countryFacts", iso2: result.iso2 }),
    deps.invalidate,
  );
}

/** Save a destination's operations (AC-24). */
export async function updateCountryOperations(
  actor: CountryEditActor,
  input: unknown,
  deps: CountryEditDeps,
): Promise<CountryEditResult> {
  if (!can(actor.roles, "country.edit"))
    return { ok: false, reason: "forbidden" };
  const parsed = CountryOperationsEditSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { iso2, operations, reason } = parsed.data;
  const days = operations.deliveryDays.map(String);
  const result = await deps.run(
    { ...actor, action: COUNTRY_EDIT_ACTIONS.operations, reason },
    async (db): Promise<CountryEditResult> => {
      const [raw] = await db.execute(
        sql`${ROW_SELECT} WHERE iso2 = ${iso2} FOR UPDATE`,
      );
      if (raw === undefined) return { ok: false, reason: "notFound" };
      const row = RowSchema.parse(raw);
      const changed =
        row.iana_zone !== operations.ianaZone ||
        row.same_day_cutoff_local !== operations.sameDayCutoffLocal ||
        row.delivery_days.join(",") !== days.join(",") ||
        row.sunday_delivery !== operations.sundayDelivery;
      if (changed) {
        await db.execute(
          sql`UPDATE public.country
              SET iana_zone = ${operations.ianaZone},
                  same_day_cutoff_local = ${operations.sameDayCutoffLocal}::time,
                  delivery_days = ${`{${days.join(",")}}`}::text[],
                  sunday_delivery = ${operations.sundayDelivery}
              WHERE id = ${row.id}::uuid`,
        );
      }
      return { ok: true, iso2, changed };
    },
  );
  return finish(result, deps);
}

/**
 * Spec 007's corridor refinement for the destination as it would be: the served entry with the
 * given status and guide switch, judged by `CountryConfigSchema`'s corridor rule only (the
 * schema's other rules are about fields this save does not touch). Empty when the switch may
 * stand; the edit page reads it too, to leave out a guide control the save would refuse.
 */
export function corridorIssues(
  iso2: CountryIso2,
  status: CountryStatus,
  guidePublished: boolean,
): z.core.$ZodIssue[] {
  const next = CountryConfigSchema.safeParse({
    ...countryConfig(iso2),
    status,
    guidePublished,
  });
  return next.success
    ? []
    : next.error.issues.filter(
        (issue) => issue.path[0] === CORRIDOR_REFINEMENT_PATH,
      );
}

/** Switch a destination's guide (AC-24), under spec 007's corridor refinement. */
export async function setCorridorFlags(
  actor: CountryEditActor,
  input: unknown,
  deps: CountryEditDeps,
): Promise<CountryEditResult> {
  if (!can(actor.roles, "country.edit"))
    return { ok: false, reason: "forbidden" };
  const parsed = CorridorFlagsEditSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { iso2, guidePublished, reason } = parsed.data;
  if (!isCountryIso2(iso2)) return { ok: false, reason: "notFound" };
  const result = await deps.run(
    { ...actor, action: COUNTRY_EDIT_ACTIONS.corridor, reason },
    async (db): Promise<CountryEditResult> => {
      const [raw] = await db.execute(
        sql`${ROW_SELECT} WHERE iso2 = ${iso2} FOR UPDATE`,
      );
      if (raw === undefined) return { ok: false, reason: "notFound" };
      const row = RowSchema.parse(raw);
      const corridor = corridorIssues(iso2, row.status, guidePublished);
      if (corridor.length > 0) return invalid(new z.ZodError(corridor));
      if (row.guide_published === guidePublished) {
        return { ok: true, iso2, changed: false };
      }
      await db.execute(
        sql`UPDATE public.country SET guide_published = ${guidePublished}
            WHERE id = ${row.id}::uuid`,
      );
      return { ok: true, iso2, changed: true };
    },
  );
  return finish(result, deps);
}

/** The application's dependencies of the two saves. */
export async function defaultCountryEditDeps(): Promise<CountryEditDeps> {
  const { invalidate } = await import("@/lib/cache");
  return { run: adminRunner, invalidate };
}
