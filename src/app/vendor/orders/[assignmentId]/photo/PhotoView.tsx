/**
 * @purpose The delivery photo step's body, shared by the page and its fixture
 * @spec 011
 *
 * What `GET {base}/orders/{assignmentId}/photo` draws once the order is read (artboard
 * `florist-inbox-*`, "Photo step"): the camera field (TASK-210's `PhotoStep`) and "Send the
 * photo", posted as `multipart/form-data` with no JavaScript to the photo route (TASK-215).
 * `./page.tsx` reads the data and decides the step is offered; spec 011's axe, keyboard and visual
 * suites render this same view over a fixture at `/dev/components/spec-011/{surface}` (AC-34,
 * TASK-216), because the preview has no database.
 */
import type { ReactElement } from "react";

import { FLORIST_PATHS } from "@/config/florists";
import type { FloristContext } from "@/lib/auth/florist";
import {
  type FloristOrderView,
  InboxDock,
  PhotoStep,
} from "@/modules/partners";
import type { FloristTranslator } from "@/modules/partners/auth/copy";
import { Button } from "@/modules/ui";

import { SignedInFrame } from "../../../chrome";

export const PHOTO_ERRORS = ["wrong_type", "too_large"] as const;
export type PhotoError = (typeof PHOTO_ERRORS)[number];

/** Appendix A's two photo messages. */
const ERROR_KEYS = {
  wrong_type: "floristInbox.photo.wrongType",
  too_large: "floristInbox.photo.tooLarge",
} as const;

export function PhotoView({
  t,
  context,
  view,
  error,
}: {
  readonly t: FloristTranslator;
  readonly context: FloristContext;
  readonly view: FloristOrderView;
  /** A refused file's `?error=`. */
  readonly error: PhotoError | undefined;
}): ReactElement {
  const id = view.assignmentId;
  return (
    <SignedInFrame t={t} context={context} back={FLORIST_PATHS.photo(id)}>
      <form
        method="post"
        action={FLORIST_PATHS.photoFile(id)}
        encType="multipart/form-data"
      >
        <main className="@container grid content-start gap-[24px] px-[20px] pt-[20px] pb-[28px] md:mx-auto md:w-full md:max-w-[720px] md:px-[56px] md:pt-[36px] md:pb-[64px]">
          <PhotoStep
            view={view}
            locale={context.locale}
            backHref={FLORIST_PATHS.order(id)}
            fieldId="delivery-photo"
            {...(error === undefined ? {} : { error: t(ERROR_KEYS[error]) })}
          />
        </main>
        <InboxDock>
          <Button type="submit" className="min-h-[56px] px-[16px]">
            {t("floristInbox.photo.send")}
          </Button>
        </InboxDock>
      </form>
    </SignedInFrame>
  );
}
