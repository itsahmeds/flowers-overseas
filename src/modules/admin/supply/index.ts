/**
 * Public barrel for `admin/supply` (spec 030b §14.4; TASK-443): the supply picture (pure), its
 * reads and the supply CSV. Server only; imported by `src/app/admin` and this module's tests,
 * nowhere else (AC-58).
 */
export {
  buildMatrix,
  type MappingLine,
  mappingLines,
  MONEY_FLAGS,
  PRODUCT_STATUSES,
  type ProductStatus,
  SALE_REASONS,
  type SaleReason,
  saleReason,
  type SupplyCell,
  type SupplyCoverage,
  type SupplyFacts,
  SUPPLY_FLAGS,
  type SupplyFlag,
  supplyFlags,
  type SupplyMatrix,
  type SupplyRow,
} from "./core";
export { supplyCsv, supplyCsvFilename } from "./csv";
export {
  computeRankSignals,
  defaultTier,
  type RankSignal,
  rankSignalOf,
  rankSignalsOf,
} from "./rank-signals";
export {
  partnerPriceHistory,
  type PriceChange,
  readSupply,
  SUPPLY_VIEW_ACTION,
  type SupplyCountry,
  supplyCountries,
  supplyFacts,
} from "./queries";
export {
  defaultCountry,
  exportSupplyCsv,
  parseSupplyQuery,
  partnerSupply,
  productSuppliers,
  SUPPLY_EXPORT_ACTION,
  SUPPLY_EXPORT_ENTITY,
  SupplyExportQuerySchema,
  supplyMatrix,
  type SupplyMatrixView,
  type SupplyQuery,
  SupplyQuerySchema,
} from "./service";
