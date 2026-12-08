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

import { adminT } from "@/modules/admin";
import {
  type BlogAdminStatus,
  blogAdminStatusOf,
  type BlogAdminStatusInput,
} from "@/modules/content/blog/admin-status";
import {
  type BlogRuleResult,
  blogRuleMessageKey,
} from "@/modules/content/blog/rules/index";
import { formatDate } from "@/modules/i18n";
import { AdminChip, type AdminChipTone } from "@/modules/ui/admin/AdminData";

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
    slugLocked: adminT("admin.blog.editor.slugLocked"),
    save: adminT("admin.blog.editor.save"),
    saveHint: adminT("admin.blog.editor.saveHint"),
    refused: adminT("admin.blog.editor.refused"),
  };
}
