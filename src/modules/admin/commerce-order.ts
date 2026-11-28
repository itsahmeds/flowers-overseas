/**
 * The two orders of the commerce structure, edited in the admin (spec 004 §14
 * A-founder-2026-10-24a item 12 and "Data model"; spec 012b §14 A-founder-2026-10-24a pointer;
 * TASK-396):
 *
 *  - `setCoreRank`: a product's `core_rank` (1 to 20; empty takes it out of the core range), on
 *    the product page. Refused when the core list would leave `CORE_RANGE_SIZE` (8 to 12) or when
 *    another product holds the rank;
 *  - `setCountrySortWeight`: a country's `sort_weight`, on the country page (the picker's and the
 *    menus' order; lower first, then the name).
 *
 * Both need `catalogue.edit` and refuse without it before a transaction opens, so a refusal writes
 * nothing. Each runs in one admin transaction carrying its audit action, so spec 012's
 * `audit_row_change()` writes the audit row (before and after), and after the commit calls
 * `invalidate()` once: the product's pages and every country-less page for a rank, the country's
 * registry row (re-read before any page renders) and every country-less page for a weight.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { applyCommand, commandOutcome } from "@/lib/command-tags";
import type { DbActor } from "@/lib/db";
import { isCoreRangeSize } from "@/modules/catalog";

import { type AdminRole, can } from "./permissions";
import { type AdminRunner, adminRunner } from "./users";

/** The audit actions (lowercase and dotted, `audit_log_action_check`). */
export const COMMERCE_ORDER_ACTIONS = Object.freeze({
  coreRank: "catalogue.core_rank_set",
  sortWeight: "country.sort_weight_set",
} as const);

const SkuSchema = z.string().regex(/^FO-[A-Z]{2}-\d{3}$/u);

/** `product_core_rank_check`: 1 to 20, or null for "not core". */
export const CoreRankSetSchema = z.strictObject({
  sku: SkuSchema,
  coreRank: z.number().int().min(1).max(20).nullable(),
});

/** `country.sort_weight` is an integer; the admin keeps it to a small, readable range. */
export const SortWeightSetSchema = z.strictObject({
  iso2: z.string().regex(/^[A-Z]{2}$/u),
  sortWeight: z.number().int().min(-1000).max(1000),
});

export interface CommerceOrderActor extends DbActor {
  readonly roles: readonly AdminRole[];
}

export interface CommerceOrderDeps {
  readonly run: AdminRunner;
  readonly invalidate: (tags: readonly string[]) => Promise<unknown>;
}

export type CoreRankResult =
  | { readonly ok: true; readonly sku: string; readonly coreSize: number }
  | {
      readonly ok: false;
      readonly reason: "forbidden" | "invalid" | "notFound" | "rankTaken";
    }
  | { readonly ok: false; readonly reason: "size"; readonly coreSize: number };

export type SortWeightResult =
  | { readonly ok: true; readonly iso2: string }
  | {
      readonly ok: false;
      readonly reason: "forbidden" | "invalid" | "notFound";
    };

const CoreRowSchema = z.object({
  sku: z.string(),
  core_rank: z.coerce.number().int().nullable(),
});

/**
 * How many products the core list holds after `sku` takes `rank`: the other ranked products, plus
 * one when the rank is set. Pure, so the size rule is tested without a database.
 */
export function coreSizeAfter(
  ranked: readonly { sku: string; coreRank: number | null }[],
  sku: string,
  rank: number | null,
): number {
  const others = ranked.filter(
    (row) => row.sku !== sku && row.coreRank !== null,
  ).length;
  return others + (rank === null ? 0 : 1);
}

/**
 * A form's number field as the schemas read it: empty is `null`, a whole number is that number,
 * anything else stays text so the schema refuses it.
 */
export function orderNumberOf(
  value: string | undefined,
): number | string | null {
  const trimmed = (value ?? "").trim();
  if (trimmed === "") return null;
  return /^-?\d+$/u.test(trimmed) ? Number(trimmed) : trimmed;
}

export async function setCoreRank(
  actor: CommerceOrderActor,
  input: unknown,
  deps: CommerceOrderDeps,
): Promise<CoreRankResult> {
  if (!can(actor.roles, "catalogue.edit")) {
    return { ok: false, reason: "forbidden" };
  }
  const parsed = CoreRankSetSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const { sku, coreRank } = parsed.data;

  const result = await deps.run(
    {
      ...actor,
      action: COMMERCE_ORDER_ACTIONS.coreRank,
      reason: `${sku} core rank set to ${coreRank === null ? "none" : String(coreRank)}`,
    },
    async (db): Promise<CoreRankResult> => {
      // Every ranked product and the target, locked, so two saves cannot both pass the size rule.
      const rows = (
        await db.execute(sql`
          SELECT sku, core_rank FROM public.product
           WHERE core_rank IS NOT NULL OR sku = ${sku}
           FOR UPDATE`)
      ).map((row) => {
        const parsedRow = CoreRowSchema.parse(row);
        return { sku: parsedRow.sku, coreRank: parsedRow.core_rank };
      });
      if (!rows.some((row) => row.sku === sku)) {
        return { ok: false, reason: "notFound" };
      }
      if (
        coreRank !== null &&
        rows.some((row) => row.sku !== sku && row.coreRank === coreRank)
      ) {
        return { ok: false, reason: "rankTaken" };
      }
      const coreSize = coreSizeAfter(rows, sku, coreRank);
      if (!isCoreRangeSize(coreSize)) {
        return { ok: false, reason: "size", coreSize };
      }
      await db.execute(
        sql`UPDATE public.product SET core_rank = ${coreRank} WHERE sku = ${sku}`,
      );
      return { ok: true, sku, coreSize };
    },
  );
  if (!result.ok) return result;
  return applyCommand(
    commandOutcome(result, { kind: "coreList", sku: result.sku }),
    deps.invalidate,
  );
}

export async function setCountrySortWeight(
  actor: CommerceOrderActor,
  input: unknown,
  deps: CommerceOrderDeps,
): Promise<SortWeightResult> {
  if (!can(actor.roles, "catalogue.edit")) {
    return { ok: false, reason: "forbidden" };
  }
  const parsed = SortWeightSetSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const { iso2, sortWeight } = parsed.data;

  const result = await deps.run(
    {
      ...actor,
      action: COMMERCE_ORDER_ACTIONS.sortWeight,
      reason: `${iso2} sort weight set to ${String(sortWeight)}`,
    },
    async (db): Promise<SortWeightResult> => {
      const updated = await db.execute(sql`
        UPDATE public.country SET sort_weight = ${sortWeight}
         WHERE iso2 = ${iso2}
        RETURNING iso2`);
      return updated.length === 0
        ? { ok: false, reason: "notFound" }
        : { ok: true, iso2 };
    },
  );
  if (!result.ok) return result;
  return applyCommand(
    commandOutcome(result, { kind: "countryOrder", iso2: result.iso2 }),
    deps.invalidate,
  );
}

/** The application's dependencies: the admin runner and the cache. */
export async function defaultCommerceOrderDeps(): Promise<CommerceOrderDeps> {
  const { invalidate } = await import("@/lib/cache");
  return { run: adminRunner, invalidate };
}
