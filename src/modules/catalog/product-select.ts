/**
 * `POST /api/product/select`: the product page's no-JavaScript "Use this date" (spec 009 §14
 * A-orchestrator-2026-12-10d clause 2, AC-39; TASK-627).
 *
 * The buy form now holds the card message, so the size-and-date update posts instead of `GET`
 * and this route turns the post into the address the `GET` used to build: **303** to the product
 * page for the posted `locale`, `countryIso` and `sku`, with the well-formed `tier` and `date`
 * as its only parameters (`productSearchParams()`, the parameter route's own reader). Every other
 * field of the body, the card message included, is read by nobody and dropped: it reaches no URL,
 * no log and no storage. A body that names no product page goes to the locale's home, else `/`.
 * Every answer is `no-store`; `GET` and every other method answer 405.
 */
import { z } from "zod";

import { isCountryIso2 } from "@/config/countries";
import { isLocaleCode } from "@/config/locales";
import { PRODUCT_QUERY_KEYS } from "@/config/url-keys";

import { productAlternatePaths, productSearchParams } from "./product";

const NO_STORE = { "Cache-Control": "no-store" } as const;

/** The body fields the answer is built from; every other field is ignored. */
const SelectFieldsSchema = z.object({
  locale: z.string().refine(isLocaleCode).optional(),
  countryIso: z.string().refine(isCountryIso2).optional(),
  sku: z.string().max(64).optional(),
  tier: z.string().max(64).optional(),
  date: z.string().max(64).optional(),
});

/** The posted form's string fields, or none for a body that is not a form. */
async function postedFields(
  request: Request,
): Promise<z.infer<typeof SelectFieldsSchema>> {
  try {
    const form = await request.formData();
    const pick = (name: string): string | undefined => {
      const value = form.get(name);
      return typeof value === "string" ? value : undefined;
    };
    const parsed = SelectFieldsSchema.safeParse({
      locale: pick("locale"),
      countryIso: pick("countryIso"),
      sku: pick("sku"),
      tier: pick(PRODUCT_QUERY_KEYS[0]),
      date: pick(PRODUCT_QUERY_KEYS[1]),
    });
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

/**
 * The product page's address with the selection as its query: `tier` and `date` when each is
 * well formed (whether the page honours them is `productView()`'s fallback, as for any link).
 */
export function productSelectLocation(
  path: string,
  query: { readonly tier?: string; readonly date?: string },
): string {
  const { selection } = productSearchParams(query);
  const params = new URLSearchParams();
  const [tierKey, dateKey] = PRODUCT_QUERY_KEYS;
  if (selection.tierKey !== undefined) params.set(tierKey, selection.tierKey);
  if (selection.date !== undefined) params.set(dateKey, selection.date);
  const search = params.toString();
  return search === "" ? path : `${path}?${search}`;
}

/** `POST /api/product/select`: 303 to the product page with the posted size and date. */
export async function productSelectResponse(
  request: Request,
): Promise<Response> {
  if (request.method !== "POST") {
    return new Response(null, {
      status: 405,
      headers: { ...NO_STORE, Allow: "POST" },
    });
  }
  const fields = await postedFields(request);
  const paths =
    fields.sku === undefined || fields.countryIso === undefined
      ? {}
      : await productAlternatePaths({
          sku: fields.sku,
          countryIso: fields.countryIso,
        }).catch(() => ({}) as Readonly<Record<string, string>>);
  const path = fields.locale === undefined ? undefined : paths[fields.locale];
  const location =
    path === undefined
      ? fields.locale === undefined
        ? "/"
        : `/${fields.locale}`
      : productSelectLocation(path, {
          ...(fields.tier === undefined ? {} : { tier: fields.tier }),
          ...(fields.date === undefined ? {} : { date: fields.date }),
        });
  return new Response(null, {
    status: 303,
    headers: { ...NO_STORE, Location: location },
  });
}
