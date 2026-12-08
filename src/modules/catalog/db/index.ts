/**
 * The database-backed catalogue providers (spec 005 §2 "The no-database seam", §5.2 `db/`, §12
 * task 11, AC-27, AC-28; TASK-070).
 *
 * `dbCatalogueProvider`, `dbPriceProvider` and `dbFxRateProvider` implement the **unchanged**
 * interfaces of `../providers.ts` and pass the same contract suite as the static ones, run against
 * a migrated and seeded Postgres (`tests/integration/catalog-db-providers.test.ts`). They live in
 * `db/`, the module's database adapter directory, which `pnpm check:no-db` leaves out of its scan
 * of `src/modules/catalog` (spec 012b §12): the rest of the module stays database-free (AC-2), and
 * nothing outside the module can reach them (the barrel exports no provider).
 *
 * Selected by `../providers.ts` (TASK-294's cutover, spec 012b AC-3) in `production`, `staging`
 * and `preview` once the deployment carries the build login (`cmsSourceFor()`); the FX provider
 * waits for TASK-071's `fx.refresh` to write rates (`./fx.ts`).
 */
import type { CatalogProviders } from "../providers";

import { createDbCatalogueProvider } from "./catalogue";
import { createDbFxRateProvider } from "./fx";
import { createDbMediaProvider } from "./media";
import { createDbPriceProvider } from "./price";
import { createDbRankSignalProvider } from "./rank-signal";
import { type CatalogDbOptions, DEFAULT_CATALOG_DB_OPTIONS } from "./read";
import { createDbSaleabilityProvider } from "./saleable";

export type { CatalogDbOptions, CatalogDbRead, CatalogReadScope } from "./read";

/** The three database providers over one set of options (a test passes its own runner and scope). */
export function createDbCatalogProviders(
  options: CatalogDbOptions,
): Pick<CatalogProviders, "catalogue" | "price" | "fx"> {
  return {
    catalogue: createDbCatalogueProvider(options),
    price: createDbPriceProvider(options),
    fx: createDbFxRateProvider(options),
  };
}

const production = createDbCatalogProviders(DEFAULT_CATALOG_DB_OPTIONS);

/** Products and tiers from Postgres; categories, occasions and add-ons from the repository. */
export const dbCatalogueProvider = production.catalogue;
/** `country_price` and `addon_country_price`, active and superseded. */
export const dbPriceProvider = production.price;
/** `fx_rate`, every `as_of`. */
export const dbFxRateProvider = production.fx;
/** The `saleable_offer` view (spec 012b AC-39; TASK-294). */
export const dbSaleabilityProvider = createDbSaleabilityProvider(
  DEFAULT_CATALOG_DB_OPTIONS,
);
export { createDbSaleabilityProvider } from "./saleable";
/** The seed photos with the approved uploads (spec 012b §2.7; TASK-524). */
export const dbMediaProvider = createDbMediaProvider(
  DEFAULT_CATALOG_DB_OPTIONS,
);
export { createDbMediaProvider } from "./media";
/** The stored margin bands, honouring `ranking.margin_preference` (spec 045; TASK-405). */
export const dbRankSignalProvider = createDbRankSignalProvider(
  DEFAULT_CATALOG_DB_OPTIONS,
);
export { createDbRankSignalProvider } from "./rank-signal";
