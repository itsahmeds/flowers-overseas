/**
 * @purpose GET /admin/blog/new: a new post, written as its first draft revision
 * @spec 044
 *
 * Artboard `admin-blog-edit-*` "Writing" (spec 044 §2.3, §5.3; TASK-323): `blog.edit`. The author
 * is chosen from the authors who are not withdrawn; without one the page says to add an author
 * first. Saving runs every rule (`createPost`). SSR, `no-store`, `noindex` (spec 012).
 */
import type { ReactElement } from "react";

import { adminRequestId, adminT, requireAdminPage } from "@/modules/admin";
import {
  blogCoverFacts,
  listBlogAuthors,
} from "@/modules/content/blog/db/admin";
import { AdminPageTitle } from "@/modules/ui/admin/AdminChrome";
import { AdminEmpty } from "@/modules/ui/admin/AdminData";
import { AdminBackLink } from "@/modules/ui/admin/AdminRecord";

import { AdminFrame } from "../../frame";
import { BlogEditorForm } from "../editor-form";
import {
  BlogCoverQuerySchema,
  blogCoverField,
  blogCoverPickerHref,
  blogEditorCopy,
} from "../view";

export const dynamic = "force-dynamic";

export default async function AdminBlogNewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const session = await requireAdminPage("blog.edit");
  const actor = { userId: session.userId, requestId: await adminRequestId() };
  const authors = (await listBlogAuthors(actor)).filter(
    (author) => author.withdrawnAt === null,
  );
  // A cover chosen in the picker (`?cover=`) before the first save.
  const coverMediaId = BlogCoverQuerySchema.parse(await searchParams).cover;
  const cover =
    coverMediaId === undefined
      ? null
      : blogCoverField(coverMediaId, await blogCoverFacts(actor, coverMediaId));
  return (
    <AdminFrame session={session} current="blog">
      <div className="grid gap-[16px] md:gap-[20px]">
        <AdminBackLink href="/admin/blog">
          {adminT("admin.blog.list.title")}
        </AdminBackLink>
        <AdminPageTitle>{adminT("admin.blog.editor.newTitle")}</AdminPageTitle>
        {authors.length === 0 ? (
          <AdminEmpty title={adminT("admin.blog.list.noAuthorTitle")}>
            <p>{adminT("admin.blog.list.noAuthorBody")}</p>
          </AdminEmpty>
        ) : (
          <BlogEditorForm
            copy={blogEditorCopy()}
            authors={authors.map((author) => ({
              id: author.authorId,
              name: author.displayName,
            }))}
            values={{
              postId: null,
              expectedUpdatedAt: null,
              slug: "",
              slugLocked: false,
              title: "",
              excerpt: "",
              bodyMd: "",
              seoTitle: "",
              seoDescription: "",
              countries: "",
              occasions: "",
              honestyAllow: "",
              cover,
              coverAlt: "",
              coverAttachHref: blogCoverPickerHref(null),
            }}
          />
        )}
      </div>
    </AdminFrame>
  );
}
