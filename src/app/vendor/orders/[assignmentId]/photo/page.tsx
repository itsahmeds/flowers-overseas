/**
 * @purpose GET {base}/orders/{assignmentId}/photo: the delivery photo step (AC-30)
 * @spec 011
 *
 * The photo step of the artboard (`florist-inbox-*`, "Photo step"), drawn by `./PhotoView.tsx`:
 * back to the order, the order in one line, the camera field (TASK-210's `PhotoStep`), and "Send
 * the photo", posted as `multipart/form-data` with no JavaScript to the photo route (TASK-215).
 * After a refused file the step shows its message (`?error=wrong_type|too_large`). Offered only
 * while the order is on its way ("Delivered, add the photo") or delivered without a photo ("Add
 * the photo"); otherwise back to the order. Another florist's assignment is a 404.
 */
import { randomUUID } from "node:crypto";

import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import type { ReactElement } from "react";

import { FLORIST_PATHS } from "@/config/florists";
import { toDbContext } from "@/lib/auth/florist";
import { SearchParamsSchema } from "@/lib/boundary";
import { floristOrderView } from "@/modules/orders";
import { floristActions } from "@/modules/orders/florist-actions";
import { floristTranslator } from "@/modules/partners/auth/copy";

import { commandContextOf, oneOf } from "../../../actions";
import { currentFloristContext } from "../../../request";
import { PHOTO_ERRORS, PhotoView } from "./PhotoView";

export async function generateMetadata(): Promise<Metadata> {
  const context = await currentFloristContext();
  const t = floristTranslator(context?.locale ?? "en");
  return { title: t("floristInbox.photo.send") };
}

export default async function FloristPhotoPage({
  params,
  searchParams,
}: {
  params: Promise<{ assignmentId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const { assignmentId } = await params;
  const error = oneOf(
    PHOTO_ERRORS,
    SearchParamsSchema.parse(await searchParams)["error"],
  );
  const context = await currentFloristContext();
  if (context === null) redirect(FLORIST_PATHS.signIn);
  setRequestLocale(context.locale);
  const view = await floristOrderView(
    { ...toDbContext(context, randomUUID()), role: "partner" },
    assignmentId,
    { locale: context.locale },
  );
  if (view === null) notFound();
  const actions = await floristActions(
    commandContextOf(context),
    view.assignmentId,
  );
  if (!actions.includes("delivered") && !actions.includes("addPhoto")) {
    redirect(FLORIST_PATHS.order(view.assignmentId));
  }
  return (
    <PhotoView
      t={floristTranslator(context.locale)}
      context={context}
      view={view}
      error={error}
    />
  );
}
