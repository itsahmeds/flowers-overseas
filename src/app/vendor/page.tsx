/**
 * @purpose GET {base}: the florist inbox list (signed in; no session goes to sign-in)
 * @spec 011
 *
 * The signed-in member's assignments in three groups, drawn by `./InboxView.tsx` (TASK-210's
 * `InboxList` inside TASK-212's signed-in frame; artboard `florist-inbox-*`). The data is
 * `listFloristAssignments()` under the member's partner context (AC-23, AC-24); the memberships
 * are read from the database on this request (AC-20). The refresh island keeps an open inbox
 * fresh (AC-26); a member of a `demo` partner outside production gets the test-order control
 * (AC-33). The member's language reaches next-intl through `setRequestLocale`, so TASK-210's
 * components read the same language as the frame. A member of a `paused` shop gets the paused
 * notice under the title (spec 026a AC-6, artboard "Live site · a paused shop").
 */
import { randomUUID } from "node:crypto";

import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import type { ReactElement } from "react";

import { FLORIST_PATHS } from "@/config/florists";
import { isDemoMember, toDbContext } from "@/lib/auth/florist";
import { appEnvironment } from "@/lib/env.schema";
import { listFloristAssignments } from "@/modules/orders";
import { demoRefusedIn } from "@/modules/orders/demo";
import { floristTranslator } from "@/modules/partners/auth/copy";

import { InboxView } from "./InboxView";
import { currentFloristContext } from "./request";

export async function generateMetadata(): Promise<Metadata> {
  const context = await currentFloristContext();
  const t = floristTranslator(context?.locale ?? "en");
  return { title: t("floristInbox.orders") };
}

export default async function FloristInboxPage(): Promise<ReactElement> {
  const context = await currentFloristContext();
  if (context === null) redirect(FLORIST_PATHS.signIn);
  setRequestLocale(context.locale);
  const items = await listFloristAssignments(
    { ...toDbContext(context, randomUUID()), role: "partner" },
    { locale: context.locale },
  );
  return (
    <InboxView
      t={floristTranslator(context.locale)}
      context={context}
      items={items}
      testOrder={
        isDemoMember(context) && !demoRefusedIn(appEnvironment(process.env))
      }
    />
  );
}
