/**
 * @purpose The saved-offer note's server half: its two words, handed to the lazy loader
 * @spec 050
 *
 * Spec 050 §5.3 "Public pages", §5.4; AC-11 (TASK-486). The same props for every visitor, so the
 * cached HTML is identical with and without `fo_ref` and `fo_ref_n`; the island decides in the
 * browser, after the paint, from `fo_ref_n` alone.
 */
import { useTranslations } from "next-intl";
import type { ReactElement } from "react";

import { SavedOfferNoteLoader } from "./SavedOfferNoteLoader";

export function SavedOfferNote(): ReactElement {
  const t = useTranslations("referral.savedNote");
  return <SavedOfferNoteLoader close={t("close")} text={t("text")} />;
}
