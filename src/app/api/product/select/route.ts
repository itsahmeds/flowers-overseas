/**
 * `POST /api/product/select` (spec 009 §14 A-orchestrator-2026-12-10d clause 2; TASK-627): the
 * product page's no-JavaScript "Use this date". Thin by design (`plan/01` §5): the contract is
 * `productSelectResponse` in `src/modules/catalog/product-select.ts`. `GET` answers 405.
 */
import { productSelectResponse } from "@/modules/catalog";

/** Never cached, never prerendered: it answers each post with its own redirect. */
export const dynamic = "force-dynamic";
export const revalidate = 0;

export function POST(request: Request): Promise<Response> {
  return productSelectResponse(request);
}

export function GET(request: Request): Promise<Response> {
  return productSelectResponse(request);
}
