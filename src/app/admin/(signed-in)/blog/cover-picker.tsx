/**
 * @purpose The cover picker of `/admin/media?attach=blog`: the photos a blog cover may be, each returning to the post's editor (044 AC-18)
 * @spec 044
 *
 * Spec 044 §2.9, AC-18 (TASK-563). The editor's "Attach a photo" and "Choose another photo" go to
 * `/admin/media?attach=blog&post=<id>` (`blogCoverPickerHref`). Only the assets a cover may be are
 * offered (`blogCoverChoices`: approved, public, a place or our brand, derived); each card goes
 * back to the editor with `?cover=<id>`, which shows it in the cover field until the post is
 * saved. Each card is the cover field's thumbnail and chips (`./cover-field.tsx`).
 */
import Link from "next/link";
import type { ReactElement } from "react";

import { adminT } from "@/modules/admin";
import type { BlogCoverChoice } from "@/modules/content/blog/db/admin";
import { AdminPageTitle } from "@/modules/ui/admin/AdminChrome";
import { AdminChip, AdminEmpty } from "@/modules/ui/admin/AdminData";
import { AdminBackLink } from "@/modules/ui/admin/AdminRecord";

import { BlogCoverThumb } from "./cover-field";
import { blogCoverField, blogCoverReturnHref } from "./view";

export function BlogCoverPicker({
  postId,
  choices,
}: {
  /** The post the cover is for; `null` for a new post. */
  readonly postId: string | null;
  readonly choices: readonly BlogCoverChoice[];
}): ReactElement {
  return (
    <div className="grid gap-[16px] md:gap-[20px]">
      <AdminBackLink href={`/admin/blog/${postId ?? "new"}`}>
        {adminT("admin.blog.cover.picker.back")}
      </AdminBackLink>
      <header>
        <AdminPageTitle>
          {adminT("admin.blog.cover.picker.title")}
        </AdminPageTitle>
        <p className="text-ink-3 mt-[6px] text-[14px]">
          {adminT("admin.blog.cover.picker.intro")}
        </p>
      </header>
      {choices.length === 0 ? (
        <AdminEmpty title={adminT("admin.blog.cover.picker.empty")}>
          <Link
            href="/admin/media?upload=1"
            className="text-link font-bold underline"
          >
            {adminT("admin.media.upload.open")}
          </Link>
        </AdminEmpty>
      ) : (
        <ul className="grid grid-cols-1 gap-[12px] md:grid-cols-2 xl:grid-cols-3">
          {choices.map((choice) => {
            const view = blogCoverField(choice.mediaId, choice);
            return (
              <li key={choice.mediaId}>
                <Link
                  href={blogCoverReturnHref(postId, choice.mediaId)}
                  aria-label={adminT("admin.blog.cover.picker.choice", {
                    start: choice.mediaId.slice(0, 4),
                    end: choice.mediaId.slice(-4),
                  })}
                  className="bg-card focus-visible:outline-ink grid grid-cols-[112px_minmax(0,1fr)] items-start gap-[12px] rounded-[10px] p-[10px] shadow-[inset_0_0_0_1px_var(--color-field-edge)] focus-visible:outline-2 md:grid-cols-[168px_minmax(0,1fr)] md:gap-[14px]"
                >
                  <BlogCoverThumb cover={view} alt="" gone="" />
                  <span className="grid min-w-0 content-start gap-[6px]">
                    <span className="flex flex-wrap items-center gap-x-[12px] gap-y-[8px]">
                      {view.chips.map((chip) => (
                        <AdminChip key={chip.label} tone={chip.tone}>
                          {chip.label}
                        </AdminChip>
                      ))}
                    </span>
                    <span className="text-ink-3 text-[13px]">
                      {view.idLabel}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
