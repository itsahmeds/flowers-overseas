/**
 * @purpose The guest privacy request: the email form, and the export or erase choice behind T15
 * @spec 018
 *
 * `/{locale}/account/privacy-request` (`account-privacy-*` "Guest"; spec 018 §5.3 task 5, §14
 * C.13; AC-31, AC-25 as amended; TASK-345). No session needed. Without `?t=`: the form, and after
 * any submission the same sentence. With a `?t=` that opens (signed `privacy`, 24 hours): the
 * choice. A `?t=` that does not open: the form with the expired line. With `account.open` off: 404.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactElement } from "react";
import { z } from "zod";

import { openPrivacyLink } from "@/modules/customers";
import { transactionalMetadata } from "@/modules/seo";

import { accountLocale, accountOpen } from "../_parts/account-request";
import { GuestPrivacyView } from "./GuestPrivacyView";

export const dynamic = "force-dynamic";

interface GuestPrivacyParams {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const QuerySchema = z.object({
  t: z.string().max(1024).nullable().catch(null).default(null),
  erase: z.enum(["confirm"]).nullable().catch(null).default(null),
  state: z
    .enum(["sent", "expired", "export_pending", "erase_received"])
    .nullable()
    .catch(null)
    .default(null),
});

export async function generateMetadata({
  params,
}: GuestPrivacyParams): Promise<Metadata> {
  const locale = accountLocale((await params).locale);
  if (locale === null) return {};
  const t = await getTranslations({ locale, namespace: "account" });
  return transactionalMetadata("trackOrder", t("privacyRequest.title"));
}

export default async function GuestPrivacyRoute({
  params,
  searchParams,
}: GuestPrivacyParams): Promise<ReactElement> {
  const locale = accountLocale((await params).locale);
  if (locale === null) notFound();
  setRequestLocale(locale);
  if (!(await accountOpen(locale))) notFound();
  const query = QuerySchema.parse(await searchParams);
  const opens = query.t !== null && openPrivacyLink(query.t) !== null;
  const state = query.t !== null && !opens ? "expired" : query.state;
  return (
    <GuestPrivacyView
      confirming={opens && query.erase === "confirm"}
      locale={locale}
      state={state}
      token={opens ? query.t : null}
    />
  );
}
