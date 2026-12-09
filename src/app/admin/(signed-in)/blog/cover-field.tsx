/**
 * @purpose The blog editor's cover field: the chosen photo with its chips, Choose another, Remove, and its alt text (044 AC-18)
 * @spec 044
 *
 * Artboard `admin-blog-edit-*`, band "Cover field" (spec 044 §2.9, AC-18; TASK-563). Empty, the
 * field is "No cover" and "Attach a photo". Filled, a 3∶2 thumbnail (a square at 390), the
 * review, depicts and source chips, the asset id, the AI hint when the cover would carry
 * `media.provenance.aiIllustration` on the site, "Choose another photo" and "Remove the cover";
 * under it the alt text, shown whenever a cover is attached. `blog/cover-asset` and
 * `blog/cover-alt` sit under their own field. The words and chips arrive worded from the server
 * (`blogCoverField` in `./view.tsx`); nothing here reaches the database.
 */
import Image from "next/image";
import Link from "next/link";
import type { ReactElement } from "react";

import {
  AdminChip,
  type AdminChipTone,
  AdminField,
  AdminFieldNotes,
  adminControlClass,
  adminFieldAria,
} from "@/modules/ui/admin/AdminData";

import { COVER_REMOVE_FIELD } from "./form-types";

/** One attached cover as the field shows it. */
export interface BlogCoverFieldView {
  readonly mediaId: string;
  /** "media 4c1e…9a07". */
  readonly idLabel: string;
  /** The admin thumbnail (`/admin/api/media/[id]/thumb`); `null` when the asset no longer exists. */
  readonly thumb: string | null;
  readonly chips: readonly {
    readonly label: string;
    readonly tone: AdminChipTone;
  }[];
  /** Whether the site shows the AI note under this cover. */
  readonly aiNote: boolean;
}

export interface BlogCoverCopy {
  readonly label: string;
  readonly hint: string;
  readonly none: string;
  readonly attach: string;
  readonly choose: string;
  readonly remove: string;
  readonly gone: string;
  readonly aiNote: string;
  readonly altLabel: string;
  readonly altHint: string;
}

/** The field label of the sheet (`.ad-f label`), as a legend: the field holds no single control. */
const LEGEND =
  "text-ink-3 mb-[4px] p-0 text-[12px] font-bold tracking-[0.08em] uppercase";
/** `.ad-a`, as `AdminTableLink` draws it. */
const PICK_LINK =
  "text-link inline-flex min-h-[24px] items-center text-[14px] font-bold underline underline-offset-[3px]";
/** `.ad-a` on a button. */
const LINK_BUTTON =
  "text-link inline-flex min-h-[24px] cursor-pointer items-center border-0 bg-transparent p-0 text-[14px] font-bold underline underline-offset-[3px]";
/** "No cover": the empty field box (`.ad-in.wide.blank`). */
const EMPTY =
  "border-field-edge bg-card text-ink-3 flex min-h-[36px] w-full items-center rounded-[8px] border-[1.5px] px-[10px] text-[14px]";
const ID = "blog-coverMediaId";
const ALT_ID = "blog-coverAlt";

/** The 3∶2 thumbnail (a square at 390), or the grey slot of an asset that is gone. */
export function BlogCoverThumb({
  cover,
  alt,
  gone,
}: {
  readonly cover: BlogCoverFieldView;
  readonly alt: string;
  readonly gone: string;
}): ReactElement {
  const box =
    "relative flex aspect-square items-end overflow-hidden rounded-[8px] p-[8px] text-[12px] md:aspect-[3/2]";
  return cover.thumb === null ? (
    <span className={`${box} bg-paper-3 text-ink-3`}>{gone}</span>
  ) : (
    <span className={`${box} bg-photo`}>
      <Image
        src={cover.thumb}
        alt={alt}
        fill
        unoptimized
        sizes="168px"
        className="object-cover"
      />
    </span>
  );
}

export function BlogCoverField({
  cover,
  alt,
  attachHref,
  onPick,
  copy,
  error,
  altError,
}: {
  /** The attached cover, or `null` for "No cover". */
  readonly cover: BlogCoverFieldView | null;
  readonly alt: string;
  /** Where "Attach a photo" and "Choose another photo" go: the picker. */
  readonly attachHref: string;
  /** Called as either link leaves for the picker: the editor stashes its unsaved text. */
  readonly onPick?: () => void;
  readonly copy: BlogCoverCopy;
  readonly error: string | undefined;
  readonly altError: string | undefined;
}): ReactElement {
  const hint = cover === null ? copy.hint : undefined;
  // A client-side navigation (`Link`), so the stash in page memory survives the round trip.
  const pick = (text: string): ReactElement => (
    <Link
      href={attachHref}
      {...(onPick === undefined ? {} : { onClick: onPick })}
      className={PICK_LINK}
    >
      {text}
    </Link>
  );
  return (
    <>
      <input type="hidden" name="coverMediaId" value={cover?.mediaId ?? ""} />
      <fieldset
        id={ID}
        className="col-span-full m-0 grid min-w-0 content-start gap-[4px] border-0 p-0"
        {...adminFieldAria(ID, hint, error)}
      >
        <legend className={LEGEND}>{copy.label}</legend>
        {cover === null ? (
          <>
            <p className={EMPTY}>{copy.none}</p>
            <AdminFieldNotes id={ID} hint={hint} />
            <span>{pick(copy.attach)}</span>
          </>
        ) : (
          <>
            <div
              className={`bg-card grid grid-cols-[112px_minmax(0,1fr)] items-start gap-[12px] rounded-[10px] p-[10px] md:grid-cols-[168px_minmax(0,1fr)] md:gap-[14px] ${
                error === undefined
                  ? "shadow-[inset_0_0_0_1px_var(--color-field-edge)]"
                  : "shadow-[inset_0_0_0_2px_var(--color-danger)]"
              }`}
            >
              <BlogCoverThumb cover={cover} alt={alt} gone={copy.gone} />
              <div className="grid min-w-0 content-start gap-[6px] text-[14px]">
                {cover.chips.length === 0 ? null : (
                  <span className="flex flex-wrap items-center gap-x-[12px] gap-y-[8px]">
                    {cover.chips.map((chip) => (
                      <AdminChip key={chip.label} tone={chip.tone}>
                        {chip.label}
                      </AdminChip>
                    ))}
                  </span>
                )}
                <span className="text-ink-3 text-[13px]">{cover.idLabel}</span>
                {cover.aiNote ? (
                  <span className="text-ink-3 text-[13px]">{copy.aiNote}</span>
                ) : null}
                <span className="flex flex-wrap gap-x-[16px] gap-y-[4px]">
                  {pick(copy.choose)}
                  <button
                    type="submit"
                    name={COVER_REMOVE_FIELD}
                    value="yes"
                    className={LINK_BUTTON}
                  >
                    {copy.remove}
                  </button>
                </span>
              </div>
            </div>
            <AdminFieldNotes id={ID} error={error} />
          </>
        )}
      </fieldset>
      {cover === null ? null : (
        // The board draws this field's hint above its error (`.ad-hint` then `.ad-ferr`), so the
        // notes follow the textarea in that order rather than `AdminField`'s error-first one.
        <AdminField id={ALT_ID} label={copy.altLabel} full>
          <textarea
            {...adminFieldAria(ALT_ID, copy.altHint, altError)}
            id={ALT_ID}
            name="coverAlt"
            rows={2}
            defaultValue={alt}
            className={`${adminControlClass(altError !== undefined)} min-h-[72px] py-[8px]`}
          />
          <AdminFieldNotes id={ALT_ID} hint={copy.altHint} />
          <AdminFieldNotes id={ALT_ID} error={altError} />
        </AdminField>
      )}
    </>
  );
}
