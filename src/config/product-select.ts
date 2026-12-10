/**
 * Where the product page's "Use this date" posts (spec 009 §14 A-orchestrator-2026-12-10d clause 2;
 * TASK-627): a thin route that answers 303 to the product URL with `?tier=` and `?date=` only.
 *
 * The buy form holds the card message, so none of its submits may be a `GET` (the message would
 * land in the URL). Data an indexable page may import: the product page sets this as its form's
 * `action`; `src/app/api/product/select/route.ts` serves it with `productSelectResponse()`.
 */
export const PRODUCT_SELECT_PATH = "/api/product/select";
