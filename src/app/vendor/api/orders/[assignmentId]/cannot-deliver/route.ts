/**
 * @purpose POST: the florist says they cannot deliver an accepted order, with a reason (AC-39, AC-40)
 * @spec 011
 *
 * A same-origin form post from the reason step (`reason=…`), by a signed-in member:
 * `reportCannotDeliver` (spec 011 §14 A-orchestrator-2026-12-10h; TASK-629), then `303` back to
 * the order, which now shows the after-step (withdrawn, or the thank-you line). A post with no
 * reason, or one outside both closed lists, writes nothing and goes back to the reason step with
 * `?error=reason`. A refusal (the state moved, a repeated post, the other state's reason) is the
 * order page with its notice; another florist's assignment is the 404 of the order page.
 */
import { FLORIST_PATHS } from "@/config/florists";
import { sameOrigin } from "@/lib/auth/surface";
import {
  CannotDeliverInputSchema,
  FloristActionError,
  reportCannotDeliver,
} from "@/modules/orders/florist-actions";

import {
  CANNOT_DELIVER_ERROR,
  commandContextOf,
  noticeOf,
  readSmallForm,
  seeOther,
  withQuery,
} from "../../../../actions";
import { currentFloristContext } from "../../../../request";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ assignmentId: string }> },
): Promise<Response> {
  const { assignmentId } = await params;
  const order = FLORIST_PATHS.order(assignmentId);
  if (!sameOrigin(request)) return seeOther(FLORIST_PATHS.base);
  const context = await currentFloristContext();
  if (context === null) return seeOther(FLORIST_PATHS.signIn);
  const input = CannotDeliverInputSchema.safeParse(
    await readSmallForm(request),
  );
  if (!input.success) {
    return seeOther(
      withQuery(
        FLORIST_PATHS.cannotDeliver(assignmentId),
        "error",
        CANNOT_DELIVER_ERROR,
      ),
    );
  }
  try {
    await reportCannotDeliver(
      commandContextOf(context),
      assignmentId,
      input.data,
    );
  } catch (error) {
    if (!(error instanceof FloristActionError)) throw error;
    return seeOther(withQuery(order, "notice", noticeOf(error.code)));
  }
  return seeOther(order);
}
