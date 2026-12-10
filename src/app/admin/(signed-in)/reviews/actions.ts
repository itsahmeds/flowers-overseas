/**
 * @purpose /admin/reviews actions: publish, publish without text, remove, reply (022a AC-16, AC-17, AC-30)
 * @spec 022a
 *
 * Thin (`plan/01` §5): `requirePermission('reviews.moderate')` is the first statement (a forged
 * post without it answers 403 and writes nothing), then `ModerationAction` from the posted fields
 * (a reason outside the closed list, a removal without its note, a removal reason on "publish
 * without text": refused, nothing written), then `moderateReview` on an admin-context transaction
 * whose audit action is `reviews.<action>`, so spec 012's trigger records it. After the commit:
 * `invalidate()` with the review's three tags, and the florist's rating refresh. The redirect names
 * the outcome as a code; the URL carries the review's uuid only. The reply has its own action
 * (`replyReviewAction`), which hands a refused reply back to its form instead of redirecting.
 */
"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { FormFieldsSchema } from "@/lib/boundary";
import { invalidate } from "@/lib/cache";
import { logger } from "@/lib/logger";
import type { AdminSession } from "@/lib/auth/admin";
import { adminRequestId, requirePermission } from "@/modules/admin";
import { withExecutor } from "@/modules/orders";
import {
  type ModerationAction,
  moderateReview,
  ModerationActionSchema,
  reviewTags,
} from "@/modules/reviews";

async function enqueueRatingRefresh(partnerId: string): Promise<void> {
  try {
    const { enqueue, ensureQueue, withBoss } = await import("@/jobs/runtime");
    await withBoss(async (boss) => {
      await ensureQueue(boss, "partners.rating_refresh");
      await enqueue(
        boss,
        "partners.rating_refresh",
        { partnerId },
        { requestId: "system:review.moderated", singletonKey: partnerId },
      );
    });
  } catch (error) {
    logger.warn(
      {
        partner_id: partnerId,
        error_class: error instanceof Error ? error.name : "Error",
      },
      "partner.rating_enqueue_failed",
    );
  }
}

/** The reply form's state (TASK-597, ADM-10): the text as posted, and whether it was refused. */
export interface ReplyFormState {
  readonly text: string;
  readonly refused: boolean;
}

/** Writes one moderation decision, then invalidates and redirects with `result=done`. */
async function applyModeration(
  session: AdminSession,
  reviewId: string,
  action: ModerationAction,
): Promise<never> {
  const { withAdminContext } = await import("@/lib/db");
  const outcome = await withAdminContext(
    {
      action: `reviews.${action.action}`,
      userId: session.userId,
      requestId: await adminRequestId(),
    },
    (db) =>
      withExecutor({ db }, "reviews.moderate", (executor) =>
        moderateReview(executor, reviewId, action, session.userId, new Date()),
      ),
  );
  if (outcome.kind === "not_found") {
    redirect(`/admin/reviews/${reviewId}?result=not_found`);
  }
  logger.info(
    {
      review_id: reviewId,
      action: action.action,
      reason: "reason" in action ? action.reason : null,
    },
    "review.moderated",
  );
  await invalidate(reviewTags(outcome.scope));
  if (outcome.scope.partnerId !== null) {
    await enqueueRatingRefresh(outcome.scope.partnerId);
  }
  redirect(`/admin/reviews/${reviewId}?result=done`);
}

export async function moderateReviewAction(formData: FormData): Promise<void> {
  const session = await requirePermission("reviews.moderate");
  const posted = FormFieldsSchema.parse(formData);
  const id = z.uuid().safeParse(posted["reviewId"]);
  if (!id.success) redirect("/admin/reviews");
  const fields = Object.fromEntries(
    Object.entries(posted).filter(
      ([key, value]) =>
        ["action", "reason", "note", "text"].includes(key) && value !== "",
    ),
  );
  const parsed = ModerationActionSchema.safeParse(fields);
  if (!parsed.success) redirect(`/admin/reviews/${id.data}?result=refused`);
  await applyModeration(session, id.data, parsed.data);
}

/**
 * The reply form (`useActionState`, TASK-597, ADM-10). A reply the schema refuses (only spaces, or
 * over `REVIEW_TEXT_MAX_CHARACTERS`) comes back as state with the text as typed, so the form keeps
 * it and shows the reply's own error; nothing is written and nothing travels in the URL. Line
 * breaks are posted as CRLF and counted as one character, as the box's `maxLength` counts them.
 */
export async function replyReviewAction(
  _previous: ReplyFormState,
  formData: FormData,
): Promise<ReplyFormState> {
  const session = await requirePermission("reviews.moderate");
  const posted = FormFieldsSchema.parse(formData);
  const id = z.uuid().safeParse(posted["reviewId"]);
  if (!id.success) redirect("/admin/reviews");
  const text = (posted["text"] ?? "").replaceAll("\r\n", "\n");
  const parsed = ModerationActionSchema.safeParse({ action: "reply", text });
  if (!parsed.success) return { text, refused: true };
  return applyModeration(session, id.data, parsed.data);
}
