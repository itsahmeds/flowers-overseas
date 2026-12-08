/**
 * @purpose POST: a product's core rank (product page) and a country's sort weight (country page)
 * @spec 004
 *
 * Thin (`plan/01` §5): `requirePermission("catalogue.edit")` is each action's first statement,
 * then the command (`setCoreRank`, `setCountrySortWeight`; spec 004 §14 A-founder-2026-10-24a
 * item 12; TASK-396), then a redirect back to the page with the outcome code. A refusal writes
 * nothing; the query carries outcome codes and counts only.
 */
"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { SkuSchema } from "@/config/catalogue/schemas";
import { FormFieldsSchema } from "@/lib/boundary";
import {
  adminRequestId,
  defaultCommerceOrderDeps,
  orderNumberOf,
  requirePermission,
  setCoreRank,
  setCountrySortWeight,
} from "@/modules/admin";

const Iso2Schema = z.string().regex(/^[A-Z]{2}$/u);

function text(formData: FormData, name: string): string | undefined {
  const value = FormFieldsSchema.parse(formData)[name];
  return typeof value === "string" ? value : undefined;
}

export async function setCoreRankAction(formData: FormData): Promise<void> {
  const session = await requirePermission("catalogue.edit");
  const actor = {
    userId: session.userId,
    requestId: await adminRequestId(),
    roles: session.roles,
  };
  const sku = text(formData, "sku");
  const result = await setCoreRank(
    actor,
    { sku, coreRank: orderNumberOf(text(formData, "coreRank")) },
    await defaultCommerceOrderDeps(),
  );
  const params = new URLSearchParams({
    tab: "details",
    core: result.ok ? "saved" : result.reason,
  });
  if (!result.ok && result.reason === "size") {
    params.set("coreSize", String(result.coreSize));
  }
  const page = SkuSchema.safeParse(sku);
  redirect(
    page.success
      ? `/admin/catalogue/products/${page.data}?${params.toString()}`
      : "/admin/catalogue/products",
  );
}

export async function setSortWeightAction(formData: FormData): Promise<void> {
  const session = await requirePermission("catalogue.edit");
  const actor = {
    userId: session.userId,
    requestId: await adminRequestId(),
    roles: session.roles,
  };
  const iso2 = text(formData, "iso2");
  const result = await setCountrySortWeight(
    actor,
    { iso2, sortWeight: orderNumberOf(text(formData, "sortWeight")) ?? 0 },
    await defaultCommerceOrderDeps(),
  );
  const page = Iso2Schema.safeParse(iso2);
  redirect(
    page.success
      ? `/admin/countries/${page.data}?order=${result.ok ? "saved" : result.reason}`
      : "/admin/countries",
  );
}
