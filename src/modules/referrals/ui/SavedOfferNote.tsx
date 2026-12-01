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

/** `.gr-son`: fixed at the bottom inline end, so it shifts nothing. */
const BOX =
  "bg-card rounded-field text-ui text-ink fixed end-[16px] bottom-[16px] z-[60] flex max-w-[380px] items-start gap-[12px] py-[16px] ps-[20px] pe-[12px] leading-(--line-height-tight) shadow-(--shadow-md) before:w-[4px] before:flex-none before:self-stretch before:rounded-full before:bg-(--color-sky) max-md:start-[16px] md:end-[24px] md:bottom-[24px]";

/** Its Close: a 44 px round target. */
const BUTTON =
  "text-ink-2 -my-[10px] grid size-(--target-min) flex-none cursor-pointer place-items-center rounded-full border-0 bg-transparent";

export function SavedOfferNote(): ReactElement {
  const t = useTranslations("referral.savedNote");
  return (
    <SavedOfferNoteLoader
      box={BOX}
      button={BUTTON}
      close={t("close")}
      text={t("text")}
    />
  );
}
