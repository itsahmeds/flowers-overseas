/**
 * @purpose The blog admin pages' shared server pieces: the status chips, a time in the viewer's zone, the result and rule messages
 * @spec 044
 *
 * Artboards `admin-blog-list-*` and `admin-blog-edit-*` (spec 044 §5.3; TASK-323). Chip tones of
 * the list board: awaiting approval and changes waiting `warn` (butter), published `ok` (leaf
 * wash), unpublished `bad` (blush), approved `plain`. Every word is `admin.blog.*`.
 */
import type { ReactElement } from "react";
import { z } from "zod";

import { MEDIA_STATES, adminT } from "@/modules/admin";
import {
  type BlogAdminStatus,
  blogAdminStatusOf,
  type BlogAdminStatusInput,
} from "@/modules/content/blog/admin-status";
import { isCoverEligible } from "@/modules/content/blog/cover";
import type { BlogCoverFacts } from "@/modules/content/blog/db/admin";
import {
  type BlogRuleResult,
  blogRuleMessageKey,
} from "@/modules/content/blog/rules/index";
import { formatDate } from "@/modules/i18n";
import { AdminChip, type AdminChipTone } from "@/modules/ui/admin/AdminData";

import type { BlogCoverFieldView } from "./cover-field";
import type { BlogEditorCopy } from "./editor-form";

const STATUS_TONE: Readonly<Record<BlogAdminStatus, AdminChipTone>> = {
  awaitingApproval: "warn",
  approved: "plain",
  published: "ok",
  unpublished: "bad",
};

/** The status chip, and "Changes waiting" beside a published post with a newer revision. */
export function BlogStatusChips({
  post,
}: {
  readonly post: BlogAdminStatusInput;
}): ReactElement {
  const view = blogAdminStatusOf(post);
  return (
    <span className="inline-flex flex-wrap gap-[6px]">
      <AdminChip tone={STATUS_TONE[view.status]}>
        {adminT(`admin.blog.status.${view.status}`)}
      </AdminChip>
      {view.changesWaiting ? (
        <AdminChip tone="warn">
          {adminT("admin.blog.status.changesWaiting")}
        </AdminChip>
      ) : null}
    </span>
  );
}

/** "21 Oct, 10:04" in the viewer's zone, or the dash of an empty cell. */
export function blogTime(iso: string | null, timeZone: string): string {
  return iso === null
    ? adminT("admin.blog.none")
    : formatDate(new Date(iso), "en", "dayMonthTime", timeZone);
}

/** One rule result in words (`admin.blog.rule.*`), with its id beside it. */
export function blogRuleText(result: BlogRuleResult): string {
  return adminT(
    blogRuleMessageKey(result.id) as Parameters<typeof adminT>[0],
    result.params,
  );
}

/** The outcomes a blog action names in the query (`?result=`). */
export const BLOG_RESULTS = [
  "created",
  "saved",
  "approved",
  "publishAsked",
  "published",
  "publishingOff",
  "changesPublished",
  "unpublished",
  "authorAdded",
  "nameConfirmed",
  "authorWithdrawn",
  "refused",
] as const;

export const BlogResultQuerySchema = z.object({
  result: z.enum(BLOG_RESULTS).optional().catch(undefined),
  refusal: z
    .string()
    .regex(/^[a-z_]{1,40}$/u)
    .optional()
    .catch(undefined),
});
export type BlogResultQuery = z.infer<typeof BlogResultQuerySchema>;

/** The cover the picker chose (`?cover=`), an asset id; anything else is ignored. */
export const BlogCoverQuerySchema = z.object({
  cover: z.uuid().optional().catch(undefined),
});

/** The result line of a redirect, or nothing. */
export function blogResultText(query: BlogResultQuery): string | undefined {
  if (query.result === undefined) return undefined;
  if (query.result === "refused") {
    return adminT("admin.blog.result.refused", {
      refusal: query.refusal ?? "",
    });
  }
  return adminT(`admin.blog.result.${query.result}`);
}

const FIELD_NAMES = [
  "title",
  "slug",
  "excerpt",
  "bodyMd",
  "seoTitle",
  "seoDescription",
  "countries",
  "occasions",
  "author",
  "honestyAllow",
] as const;

/** The form island's words, every one `admin.blog.field.*` or `admin.blog.editor.*`. */
export function blogEditorCopy(): BlogEditorCopy {
  return {
    fields: Object.fromEntries(
      FIELD_NAMES.map((name) => [
        name,
        {
          label: adminT(`admin.blog.field.${name}.label`),
          hint: adminT(`admin.blog.field.${name}.hint`),
        },
      ]),
    ) as BlogEditorCopy["fields"],
    cover: {
      label: adminT("admin.blog.field.coverMediaId.label"),
      hint: adminT("admin.blog.field.coverMediaId.hint"),
      none: adminT("admin.blog.cover.none"),
      attach: adminT("admin.blog.cover.attach"),
      choose: adminT("admin.blog.cover.choose"),
      remove: adminT("admin.blog.cover.remove"),
      gone: adminT("admin.blog.cover.gone"),
      aiNote: adminT("admin.blog.cover.aiNote"),
      altLabel: adminT("admin.blog.field.coverAlt.label"),
      altHint: adminT("admin.blog.field.coverAlt.hint"),
    },
    slugLocked: adminT("admin.blog.editor.slugLocked"),
    save: adminT("admin.blog.editor.save"),
    saveHint: adminT("admin.blog.editor.saveHint"),
    refused: adminT("admin.blog.editor.refused"),
  };
}

const COVER_STATE_TONE: Readonly<
  Record<(typeof MEDIA_STATES)[number], AdminChipTone>
> = { approved: "ok", pending: "warn", rejected: "bad" };
const COVER_DEPICTS = ["context", "brand", "product"] as const;

/** Where the cover picker sends the editor of `postId` (a new post when `null`), and back. */
export function blogCoverPickerHref(postId: string | null): string {
  return `/admin/media?${new URLSearchParams({
    attach: "blog",
    ...(postId === null ? {} : { post: postId }),
  })}`;
}

/** The editor of `postId` (a new post when `null`) with `mediaId` chosen as its cover. */
export function blogCoverReturnHref(
  postId: string | null,
  mediaId: string,
): string {
  return `/admin/blog/${postId ?? "new"}?${new URLSearchParams({ cover: mediaId })}`;
}

/**
 * The cover field of an attached asset (spec 044 §2.9, AC-18), worded: its review chip, what it
 * depicts, an AI chip when its source is `ai`, the short id, and the AI hint only when the site
 * would show the note (an eligible cover whose source is `ai`). `facts` absent: the asset is gone.
 */
export function blogCoverField(
  mediaId: string,
  facts: BlogCoverFacts | undefined,
): BlogCoverFieldView {
  const idLabel = adminT("admin.blog.cover.mediaId", {
    start: mediaId.slice(0, 4),
    end: mediaId.slice(-4),
  });
  if (facts === undefined) {
    return { mediaId, idLabel, thumb: null, chips: [], aiNote: false };
  }
  const state = z.enum(MEDIA_STATES).safeParse(facts.reviewState);
  const depicts = z.enum(COVER_DEPICTS).safeParse(facts.depicts);
  const ai = facts.source === "ai";
  return {
    mediaId,
    idLabel,
    thumb: `/admin/api/media/${mediaId}/original`,
    chips: [
      state.success
        ? {
            label: adminT(`admin.media.state.${state.data}`),
            tone: COVER_STATE_TONE[state.data],
          }
        : { label: facts.reviewState, tone: "plain" as const },
      {
        label: depicts.success
          ? adminT(`admin.blog.cover.depicts.${depicts.data}`)
          : facts.depicts,
        tone: "plain" as const,
      },
      {
        label: adminT(
          ai ? "admin.blog.cover.source.ai" : "admin.blog.cover.source.photo",
        ),
        tone: ai ? ("sky" as const) : ("plain" as const),
      },
    ],
    aiNote: ai && isCoverEligible(facts),
  };
}
