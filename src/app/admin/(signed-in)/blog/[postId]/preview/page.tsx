/**
 * @purpose GET /admin/blog/[postId]/preview: the newest revision rendered with the public post template, behind the admin session
 * @spec 044
 *
 * Spec 044 §2.3 "Preview", AC-19 (TASK-323): the only place a draft renders. `blog.edit`; inside
 * the admin shell, so `noindex`, `no-store` and the Cloudflare bypass are the admin's (spec 012);
 * a banner says it is a preview. The public template (`BlogPostPage`) and its view model
 * (`postPageView`) are used unchanged, fed the draft as if it were published today.
 */
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import type { ReactElement } from "react";
import { z } from "zod";

import { adminRequestId, adminT, requireAdminPage } from "@/modules/admin";
import { blogPostForEdit } from "@/modules/content/blog/db/admin";
import { BlogPostPage } from "@/modules/content/blog/ui/BlogPostPage";
import { blogViewDeps, postPageView } from "@/modules/content/blog/view";
import { launchLocaleCodes } from "@/modules/i18n";
import { AdminBackLink, AdminBanner } from "@/modules/ui/admin/AdminRecord";

import { AdminFrame } from "../../../frame";

export const dynamic = "force-dynamic";

export default async function AdminBlogPreviewPage({
  params,
}: {
  params: Promise<{ postId: string }>;
}): Promise<ReactElement> {
  const session = await requireAdminPage("blog.edit");
  const postId = z.uuid().safeParse((await params).postId);
  if (!postId.success) notFound();
  const post = await blogPostForEdit(
    { userId: session.userId, requestId: await adminRequestId() },
    postId.data,
  );
  if (post === undefined) notFound();
  setRequestLocale(post.locale);
  const now = new Date().toISOString();
  const view = await postPageView(
    {
      postId: post.postId,
      revisionId: post.revision.id,
      locale: post.locale,
      slug: post.slug,
      title: post.revision.title,
      excerpt: post.revision.excerpt,
      seoTitle: post.revision.seoTitle,
      seoDescription: post.revision.seoDescription,
      bodyMd: post.revision.bodyMd,
      coverMediaId: post.revision.coverMediaId,
      coverAlt: post.revision.coverAlt,
      coverAsset: post.revision.coverAsset,
      authorId: post.authorId,
      authorName: post.authorName,
      countries: post.countries,
      occasions: post.occasions,
      firstPublishedAt: post.firstPublishedAt ?? now,
      revisionPublishedAt: now,
      reviewed: false,
    },
    post.locale,
    blogViewDeps(launchLocaleCodes()),
  );
  return (
    <AdminFrame session={session} current="blog">
      <div className="grid gap-[16px]">
        <AdminBackLink href={`/admin/blog/${post.postId}`}>
          {adminT("admin.blog.preview.back")}
        </AdminBackLink>
        <AdminBanner tone="warn">
          {adminT("admin.blog.preview.banner")}
        </AdminBanner>
        <BlogPostPage view={view} />
      </div>
    </AdminFrame>
  );
}
