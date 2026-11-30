/**
 * A post's status as the admin shows it (spec 044 §5.3 `/admin/blog`; artboard
 * `admin-blog-list-*` "Status chip from data"; TASK-323): derived from the post's stored status
 * and its newest revision, never stored.
 *
 *  - `awaitingApproval`: a draft post whose newest revision is not approved. Every saved revision
 *    has passed the hard rules (a refused save writes nothing), so it waits only for approval.
 *  - `approved`: a draft post whose newest revision is approved; Publish post is next.
 *  - `published`, with `changesWaiting` when a newer revision than the served one exists.
 *  - `unpublished`.
 */
export type BlogAdminStatus =
  "awaitingApproval" | "approved" | "published" | "unpublished";

export const BLOG_ADMIN_STATUSES: readonly BlogAdminStatus[] = [
  "awaitingApproval",
  "approved",
  "published",
  "unpublished",
];

export interface BlogAdminStatusInput {
  readonly status: "draft" | "published" | "unpublished";
  readonly latestRevisionId: string;
  readonly latestApproved: boolean;
  readonly publishedRevisionId: string | null;
}

export interface BlogAdminStatusView {
  readonly status: BlogAdminStatus;
  readonly changesWaiting: boolean;
}

export function blogAdminStatusOf(
  post: BlogAdminStatusInput,
): BlogAdminStatusView {
  if (post.status === "unpublished") {
    return { status: "unpublished", changesWaiting: false };
  }
  if (post.status === "published") {
    return {
      status: "published",
      changesWaiting: post.latestRevisionId !== post.publishedRevisionId,
    };
  }
  return {
    status: post.latestApproved ? "approved" : "awaitingApproval",
    changesWaiting: false,
  };
}
