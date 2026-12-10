"use client";

/**
 * @purpose The review page's reply form: keeps a refused reply's text and shows the reply's own error (022a AC-16, AC-17)
 * @spec 022a
 *
 * TASK-597 (ADM-10). The box stops at `maxLength` characters, the database's cap on a review's
 * text. A reply the server still refuses (only spaces) comes back through `useActionState` with
 * the text as typed, which the box shows again with the error under it; the moderation forms'
 * `result=refused` banner is not used. Without JavaScript the form posts normally and the page
 * renders the same state. Every word arrives in `copy`.
 */
import { type ReactElement, useActionState } from "react";

import { AdminFieldNotes, adminFieldAria } from "@/modules/ui/admin/AdminData";

import { type ReplyFormState, replyReviewAction } from "../actions";

export interface ReplyFormCopy {
  readonly body: string;
  readonly label: string;
  readonly hint: string;
  readonly refused: string;
  readonly submit: string;
}

const ID = "reply-text";

export function ReviewReplyForm({
  reviewId,
  initial,
  maxLength,
  copy,
  buttonClass,
}: {
  readonly reviewId: string;
  readonly initial: ReplyFormState;
  readonly maxLength: number;
  readonly copy: ReplyFormCopy;
  readonly buttonClass: string;
}): ReactElement {
  const [state, action] = useActionState(replyReviewAction, initial);
  const error = state.refused ? copy.refused : undefined;
  return (
    <form action={action} className="grid gap-[8px]">
      <input name="reviewId" type="hidden" value={reviewId} />
      <p className="text-ink-3 m-0 text-[13px]">{copy.body}</p>
      <label className="sr-only" htmlFor={ID}>
        {copy.label}
      </label>
      <textarea
        {...adminFieldAria(ID, copy.hint, error)}
        className={`rounded-[8px] border p-[8px] text-[14px] ${
          error === undefined ? "border-rule" : "border-danger"
        }`}
        defaultValue={state.text}
        id={ID}
        maxLength={maxLength}
        name="text"
        required
        rows={4}
      />
      <div aria-live="polite">
        <AdminFieldNotes id={ID} error={error} />
      </div>
      <AdminFieldNotes id={ID} hint={copy.hint} />
      <button className={buttonClass} type="submit">
        {copy.submit}
      </button>
    </form>
  );
}
