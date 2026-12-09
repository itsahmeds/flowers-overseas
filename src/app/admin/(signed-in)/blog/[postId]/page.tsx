/**
 * @purpose GET /admin/blog/[postId]: one post's editor, link list, approval, publish, publish changes and unpublish
 * @spec 044
 *
 * Artboard `admin-blog-edit-*` (spec 044 §2.3 to §2.6, §5.3; TASK-323). `blog.edit` opens it; the
 * form saves the newest revision (a frozen one opens a new draft on save). The card beside it is
 * the next step: approve the exact text (`translation.attest` with the post's locale granted;
 * absent with its reason otherwise), Publish post (`blog.publish`), Publish changes when a newer
 * approved revision waits, and Unpublish (`blog.unpublish`, admin only; absent with its reason for
 * anyone else). A control the user cannot use is absent, never disabled. SSR, `no-store`,
 * `noindex` (spec 012).
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactElement } from "react";
import { z } from "zod";

import { adminRequestId, adminT, can, requireAdminPage } from "@/modules/admin";
import { blogPostPath, blogSource } from "@/modules/content";
import { blogRouteLocales } from "@/modules/content/blog";
import {
  blogCoverFacts,
  listBlogPosts,
  blogPostForEdit,
} from "@/modules/content/blog/db/admin";
import {
  type BlogLinkCandidate,
  blogLinkCandidates,
  siteBlogLinkTargets,
} from "@/modules/content/blog/links";
import {
  AdminButton,
  AdminToast,
  adminButtonClass,
} from "@/modules/ui/admin/AdminControls";
import { AdminCode, adminControlClass } from "@/modules/ui/admin/AdminData";
import {
  AdminBackLink,
  AdminCard,
  AdminRecordColumns,
  AdminRecordHead,
} from "@/modules/ui/admin/AdminRecord";

import { AdminFrame } from "../../frame";
import {
  approveBlogRevisionAction,
  publishBlogChangesAction,
  publishBlogPostAction,
  unpublishBlogPostAction,
} from "../actions";
import { BlogEditorForm } from "../editor-form";
import { allowText } from "../form";
import {
  BlogCoverQuerySchema,
  BlogResultQuerySchema,
  BlogStatusChips,
  blogCoverField,
  blogCoverPickerHref,
  blogEditorCopy,
  blogResultText,
  blogTime,
} from "../view";

export const dynamic = "force-dynamic";

const LINK_GROUPS: readonly BlogLinkCandidate["kind"][] = [
  "corridor",
  "occasion-hub",
  "category-hub",
  "info",
  "post",
];

/** The link list (§2.3): each page that exists now, as the line to paste into the text. */
function LinkList({
  candidates,
}: {
  readonly candidates: readonly BlogLinkCandidate[];
}): ReactElement {
  return (
    <details className="border-field-edge rounded-[8px] border p-[12px]">
      <summary className="cursor-pointer font-bold">
        {adminT("admin.blog.links.title")}
      </summary>
      <p className="text-ink-3 mt-[8px] text-[13px]">
        {adminT("admin.blog.links.hint")}
      </p>
      {LINK_GROUPS.map((kind) => {
        const group = candidates.filter((candidate) => candidate.kind === kind);
        return group.length === 0 ? null : (
          <section key={kind} className="mt-[12px]">
            <h3 className="text-[14px] font-bold">
              {adminT(`admin.blog.links.group.${kind}`)}
            </h3>
            <ul className="mt-[6px] grid gap-[4px] text-[13px]">
              {group.map((candidate) => (
                <li key={candidate.ref} className="flex flex-wrap gap-x-[12px]">
                  <AdminCode>
                    {adminT("admin.blog.links.line", { ref: candidate.ref })}
                  </AdminCode>
                  <span className="text-ink-3">{candidate.path}</span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </details>
  );
}

export default async function AdminBlogPostPage({
  params,
  searchParams,
}: {
  params: Promise<{ postId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const session = await requireAdminPage("blog.edit");
  const postId = z.uuid().safeParse((await params).postId);
  if (!postId.success) notFound();
  const actor = { userId: session.userId, requestId: await adminRequestId() };
  const [post, posts] = await Promise.all([
    blogPostForEdit(actor, postId.data),
    listBlogPosts(actor),
  ]);
  if (post === undefined) notFound();
  const query = await searchParams;
  const result = blogResultText(BlogResultQuerySchema.parse(query));
  // A cover chosen in the picker (`?cover=`) replaces the saved one until the next save.
  const coverMediaId =
    BlogCoverQuerySchema.parse(query).cover ?? post.revision.coverMediaId;
  const cover =
    coverMediaId === null
      ? null
      : blogCoverField(coverMediaId, await blogCoverFacts(actor, coverMediaId));
  const source = blogSource();
  const candidates = await blogLinkCandidates(
    post.locale,
    siteBlogLinkTargets((id, locale) => source.postPath(id, locale)),
    posts
      .filter((other) => other.postId !== post.postId)
      .map((other) => other.postId),
  );
  const revision = post.revision;
  const approved = revision.frozenAt !== null;
  const live = post.status === "published";
  const changesWaiting = live && revision.id !== post.publishedRevisionId;
  const language = adminT("admin.blog.language.en");
  const mayApprove =
    can(session.roles, "translation.attest") &&
    post.reviewerLocales.includes(post.locale);
  const hidden = (
    <>
      <input type="hidden" name="postId" value={post.postId} />
      <input type="hidden" name="revisionId" value={revision.id} />
    </>
  );

  const approval = approved ? (
    <p className="text-[14px]">
      {adminT("admin.blog.approval.done", {
        name: post.approval?.by ?? "",
        time: blogTime(
          post.approval?.at ?? revision.frozenAt,
          session.timeZone,
        ),
      })}
    </p>
  ) : mayApprove ? (
    <form action={approveBlogRevisionAction} className="grid gap-[10px]">
      {hidden}
      <input type="hidden" name="valueHash" value={revision.valueHash} />
      <p className="text-[14px]">
        {adminT("admin.blog.approval.statement", { language })}
      </p>
      <p className="text-ink-3 text-[13px]">
        {adminT("admin.blog.approval.signedAs", { name: session.displayName })}
      </p>
      <AdminButton tone="primary">
        {adminT("admin.blog.approval.button", { language })}
      </AdminButton>
    </form>
  ) : (
    <p className="text-ink-3 text-[14px]">
      {adminT("admin.blog.approval.absent", { language })}
    </p>
  );

  const publishing = !can(session.roles, "blog.publish") ? null : !live &&
    approved &&
    post.status === "draft" ? (
    <form action={publishBlogPostAction} className="grid gap-[10px]">
      {hidden}
      <input type="hidden" name="slug" value={post.slug} />
      <p className="text-ink-3 text-[13px]">
        {adminT("admin.blog.publish.hint")}
      </p>
      <AdminButton tone="primary">
        {adminT("admin.blog.publish.button")}
      </AdminButton>
    </form>
  ) : changesWaiting && approved ? (
    <form action={publishBlogChangesAction} className="grid gap-[10px]">
      {hidden}
      <p className="text-ink-3 text-[13px]">
        {adminT("admin.blog.publishChanges.hint")}
      </p>
      <AdminButton tone="primary">
        {adminT("admin.blog.publishChanges.button")}
      </AdminButton>
    </form>
  ) : null;

  const unpublish = !live ? null : can(session.roles, "blog.unpublish") ? (
    <form action={unpublishBlogPostAction} className="grid gap-[10px]">
      <input type="hidden" name="postId" value={post.postId} />
      <p className="text-ink-3 text-[13px]">
        {adminT("admin.blog.unpublish.hint")}
      </p>
      <label className="grid gap-[4px] text-[14px]" htmlFor="blog-reason">
        {adminT("admin.blog.unpublish.reason")}
        <input
          id="blog-reason"
          name="reason"
          required
          className={adminControlClass(false)}
        />
      </label>
      <label className="grid gap-[4px] text-[14px]" htmlFor="blog-typed-slug">
        {adminT("admin.blog.unpublish.typedSlug", { slug: post.slug })}
        <input
          id="blog-typed-slug"
          name="typedSlug"
          required
          className={adminControlClass(false)}
        />
      </label>
      <AdminButton tone="danger">
        {adminT("admin.blog.unpublish.button")}
      </AdminButton>
    </form>
  ) : (
    <p className="text-ink-3 text-[13px]">
      {adminT("admin.blog.unpublish.absent")}
    </p>
  );

  const aside = (
    <div className="grid gap-[16px]">
      <AdminCard title={adminT("admin.blog.approval.title")}>
        <div className="grid gap-[12px]">
          {approval}
          {publishing}
          <Link
            href={`/admin/blog/${post.postId}/preview`}
            className={adminButtonClass("ghost")}
          >
            {adminT("admin.blog.editor.preview")}
          </Link>
        </div>
      </AdminCard>
      {live ? (
        <AdminCard title={adminT("admin.blog.live.title")}>
          <div className="grid gap-[12px] text-[14px]">
            <p>
              {adminT("admin.blog.live.firstPublished", {
                time: blogTime(post.firstPublishedAt, session.timeZone),
              })}
            </p>
            <ul className="grid gap-[4px]">
              {blogRouteLocales(post.locale).map((locale) => (
                <li key={locale}>
                  <a href={blogPostPath(locale, post.slug)}>
                    {blogPostPath(locale, post.slug)}
                  </a>
                </li>
              ))}
            </ul>
            {unpublish}
          </div>
        </AdminCard>
      ) : null}
    </div>
  );

  return (
    <AdminFrame session={session} current="blog">
      <div className="grid gap-[16px] md:gap-[20px]">
        <AdminBackLink href="/admin/blog">
          {adminT("admin.blog.list.title")}
        </AdminBackLink>
        <AdminRecordHead
          title={revision.title}
          sub={
            <>
              <BlogStatusChips
                post={{
                  status: post.status,
                  latestRevisionId: revision.id,
                  latestApproved: approved,
                  publishedRevisionId: post.publishedRevisionId,
                }}
              />
              <span>
                {adminT("admin.blog.editor.revision", {
                  number: revision.number,
                  approved: approved ? "yes" : "no",
                })}
              </span>
              <span>{adminT("admin.blog.editor.shownAt")}</span>
            </>
          }
        />
        {result === undefined ? null : <AdminToast>{result}</AdminToast>}
        {changesWaiting ? (
          <p className="text-[14px]">{adminT("admin.blog.editor.newDraft")}</p>
        ) : null}
        <AdminRecordColumns
          main={
            <div className="grid gap-[16px]">
              <BlogEditorForm
                copy={blogEditorCopy()}
                values={{
                  postId: post.postId,
                  // A frozen revision is never edited: the save opens a new draft (§2.2).
                  expectedUpdatedAt: approved ? null : revision.updatedAt,
                  slug: post.slug,
                  slugLocked: post.firstPublishedAt !== null,
                  title: revision.title,
                  excerpt: revision.excerpt,
                  bodyMd: revision.bodyMd,
                  seoTitle: revision.seoTitle,
                  seoDescription: revision.seoDescription,
                  countries: post.countries.join(", "),
                  occasions: post.occasions.join(", "),
                  honestyAllow: allowText(revision.honestyAllow),
                  cover,
                  coverAlt: revision.coverAlt ?? "",
                  coverAttachHref: blogCoverPickerHref(post.postId),
                }}
              />
              <LinkList candidates={candidates} />
            </div>
          }
          aside={aside}
        />
      </div>
    </AdminFrame>
  );
}
