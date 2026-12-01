/**
 * `search.rank_signals` (spec 045 §2.5, §5.2 "`src/jobs`", §11; AC-18; TASK-405): the margin band
 * of every priced product per destination, kept in `product_rank_signal`.
 *
 *  - `{}`: hourly from the minute tick, every country that is not disabled, each in its own system
 *    transaction, so one country's failure never holds back another's;
 *  - `{ countryIso }`: one country, enqueued 60 s after a change that can move a band (a price
 *    superseded, a florist's mapping saved, a florist's status or coverage changed), keyed by the
 *    country so a burst of edits gives one run.
 *
 * Per country, under a transaction-level advisory lock on the country (two runs at once serialise,
 * and the second finds the first's hashes and writes nothing): the bands (`computeRankSignals`,
 * through spec 030b's `mappingMarginRow`), then one upsert of the rows whose `inputs_hash` changed
 * and one delete of the rows whose product is no longer priced there. After the commit, when any
 * band moved (a missing row reads as band 0), `invalidate(['catalog:{iso2}'])` once.
 *
 * Log `search.rank_signals` with the country and counts; never a band, a share or a money value.
 * The third consecutive failure for a country raises `alert=search.rank_signals_failed` (sub-key
 * the country), once until a run for it succeeds again.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { invalidate as invalidateTags } from "../lib/cache";
import { type DbTransaction, withSystemContext } from "../lib/db";
import { type Logger, logger as defaultLogger } from "../lib/logger";
import {
  computeRankSignals,
  type RankSignal,
  supplyCountries,
} from "../modules/admin/supply";
import { CacheEntitySchema, cacheTagsFor } from "../modules/catalog";
import { type AlertInput, type AlertName, raiseAlert } from "../modules/ops";

export const RANK_SIGNALS_JOB = "search.rank_signals";
/** §11: the alert after this many consecutive failures of one country. */
export const RANK_SIGNALS_ALERT_AFTER = 3;
export const RANK_SIGNALS_FAILED_ALERT =
  "search.rank_signals_failed" satisfies AlertName;
/** §5.2: an enqueued run waits this long, so a burst of edits is one run. */
export const RANK_SIGNALS_DELAY_SECONDS = 60;

/** What one country's run did: counts only. */
export interface RankSignalsCountryRun {
  readonly iso2: string;
  readonly products: number;
  readonly rowsWritten: number;
  readonly bandsChanged: number;
}

export interface RankSignalsDeps {
  readonly transaction: <T>(fn: (db: DbTransaction) => Promise<T>) => Promise<T>;
  readonly invalidate: (tags: readonly string[]) => Promise<unknown>;
  readonly raise: (name: AlertName, input: AlertInput) => Promise<unknown>;
  readonly log: Pick<Logger, "info" | "error">;
  readonly now: () => Date;
}

const ExistingRow = z.object({
  product_id: z.uuid(),
  margin_band: z.coerce.number().int(),
  inputs_hash: z.string(),
});

/** The diff of computed bands against stored rows: what to write and how many bands moved. */
export function rankSignalChanges(
  signals: readonly RankSignal[],
  stored: ReadonlyMap<string, { band: number; hash: string }>,
): {
  readonly upserts: readonly RankSignal[];
  readonly deletes: readonly string[];
  readonly bandsChanged: number;
} {
  const computed = new Set(signals.map((signal) => signal.productId));
  const upserts = signals.filter(
    (signal) => stored.get(signal.productId)?.hash !== signal.inputsHash,
  );
  const deletes = [...stored.keys()].filter((id) => !computed.has(id));
  const bandsChanged =
    upserts.filter(
      (signal) => (stored.get(signal.productId)?.band ?? 0) !== signal.band,
    ).length +
    deletes.filter((id) => (stored.get(id)?.band ?? 0) !== 0).length;
  return { upserts, deletes, bandsChanged };
}

async function storedRows(
  db: DbTransaction,
  iso2: string,
): Promise<Map<string, { band: number; hash: string }>> {
  const rows = await db.execute(sql`
    SELECT r.product_id, r.margin_band, r.inputs_hash
      FROM product_rank_signal r JOIN country c ON c.id = r.country_id
     WHERE c.iso2 = ${iso2}`);
  return new Map(
    [...rows].map((row) => {
      const parsed = ExistingRow.parse(row);
      return [
        parsed.product_id,
        { band: parsed.margin_band, hash: parsed.inputs_hash },
      ];
    }),
  );
}

async function writeRows(
  db: DbTransaction,
  iso2: string,
  upserts: readonly RankSignal[],
  deletes: readonly string[],
): Promise<void> {
  if (upserts.length > 0) {
    const rows = JSON.stringify(
      upserts.map((signal) => ({
        product_id: signal.productId,
        margin_band: signal.band,
        inputs_hash: signal.inputsHash,
      })),
    );
    await db.execute(sql`
      INSERT INTO product_rank_signal (product_id, country_id, margin_band, inputs_hash, computed_at)
      SELECT x.product_id, c.id, x.margin_band, x.inputs_hash, now()
        FROM json_to_recordset(${rows}::json)
             AS x(product_id uuid, margin_band smallint, inputs_hash text)
       CROSS JOIN country c
       WHERE c.iso2 = ${iso2}
      ON CONFLICT (product_id, country_id) DO UPDATE
        SET margin_band = EXCLUDED.margin_band,
            inputs_hash = EXCLUDED.inputs_hash,
            computed_at = EXCLUDED.computed_at`);
  }
  if (deletes.length > 0) {
    await db.execute(sql`
      DELETE FROM product_rank_signal r USING country c
       WHERE c.id = r.country_id AND c.iso2 = ${iso2}
         AND r.product_id IN (SELECT value::uuid FROM json_array_elements_text(${JSON.stringify(deletes)}::json))`);
  }
}

/** One country: lock, compute, write what changed; then one `invalidate` when a band moved. */
export async function runRankSignalsForCountry(
  iso2: string,
  deps: RankSignalsDeps,
): Promise<RankSignalsCountryRun> {
  const started = deps.now().getTime();
  const today = deps.now().toISOString().slice(0, 10);
  const run = await deps.transaction(async (db) => {
    await db.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${RANK_SIGNALS_JOB}), hashtext(${iso2}))`,
    );
    const signals = await computeRankSignals(db, iso2, today);
    const changes = rankSignalChanges(signals, await storedRows(db, iso2));
    await writeRows(db, iso2, changes.upserts, changes.deletes);
    return {
      iso2,
      products: signals.length,
      rowsWritten: changes.upserts.length + changes.deletes.length,
      bandsChanged: changes.bandsChanged,
    };
  });
  if (run.bandsChanged > 0) {
    await deps.invalidate(
      cacheTagsFor(CacheEntitySchema.parse({ kind: "catalog", countryIso: iso2 })),
    );
  }
  deps.log.info(
    {
      event: RANK_SIGNALS_JOB,
      country: iso2,
      products: run.products,
      rows_written: run.rowsWritten,
      bands_changed: run.bandsChanged,
      duration_ms: deps.now().getTime() - started,
    },
    "search rank signals",
  );
  return run;
}

/**
 * The runner with its memory of consecutive failures per country (the worker is one process,
 * single replica; a restart forgets, as the insights flush's counter does).
 */
export function rankSignalsRunner(deps: RankSignalsDeps): {
  run(countries: readonly string[]): Promise<RankSignalsCountryRun[]>;
} {
  const failures = new Map<string, number>();
  return {
    async run(countries) {
      const done: RankSignalsCountryRun[] = [];
      let failed = 0;
      for (const iso2 of countries) {
        try {
          done.push(await runRankSignalsForCountry(iso2, deps));
          failures.delete(iso2);
        } catch (error) {
          failed += 1;
          const count = (failures.get(iso2) ?? 0) + 1;
          failures.set(iso2, count);
          deps.log.error(
            {
              event: `${RANK_SIGNALS_JOB}_failed`,
              country: iso2,
              failures: count,
              error_class: error instanceof Error ? error.name : "Error",
            },
            "search rank signals failed",
          );
          if (count === RANK_SIGNALS_ALERT_AFTER) {
            await deps.raise(RANK_SIGNALS_FAILED_ALERT, {
              subKey: iso2.toLowerCase(),
              context: { country: iso2, failed: count },
            });
          }
        }
      }
      if (failed > 0) {
        throw new Error(`${RANK_SIGNALS_JOB}: ${String(failed)} country run(s) failed`);
      }
      return done;
    },
  };
}

const productionDeps: RankSignalsDeps = {
  transaction: (fn) => withSystemContext(RANK_SIGNALS_JOB, fn),
  invalidate: (tags) => invalidateTags([...tags]),
  raise: (name, input) => raiseAlert(name, input),
  log: defaultLogger,
  now: () => new Date(),
};

const productionRunner = rankSignalsRunner(productionDeps);

/** The job: one country, or every country that is not disabled. */
export async function runRankSignalsJob(payload: {
  readonly countryIso?: string;
}): Promise<RankSignalsCountryRun[]> {
  const countries =
    payload.countryIso === undefined
      ? (
          await withSystemContext(RANK_SIGNALS_JOB, (db) => supplyCountries(db))
        ).map((country) => country.iso2)
      : [payload.countryIso];
  return productionRunner.run(countries);
}
