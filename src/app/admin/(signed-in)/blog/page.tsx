/**
 * @purpose GET /admin/blog: every post with its status chips, filtered by status and country tag
 * @spec 044
 *
 * Artboards `admin-blog-list-*` (spec 044 §5.3; TASK-323): `blog.edit` (admin, content). Columns
 * title, status, countries, author, first published, last change (the viewer's zone). The status
 * is derived from data (`blogAdminStatusOf`); `?status=` and `?country=` filter. New post is
 * absent until an author exists. SSR, `no-store`, `noindex` (spec 012).
 */
import Link from "next/link";
import type { ReactElement } from "react";
import { z } from "zod";

import { adminRequestId, adminT, requireAdminPage } from "@/modules/admin";
import {
  BLOG_ADMIN_STATUSES,
  blogAdminStatusOf,
} from "@/modules/content/blog/admin-status";
import {
  listBlogAuthors,
  listBlogPosts,
} from "@/modules/content/blog/db/admin";
import { AdminPageTitle } from "@/modules/ui/admin/AdminChrome";
import { AdminToast, adminButtonClass } from "@/modules/ui/admin/AdminControls";
import {
  AdminCell,
  AdminEmpty,
  AdminFilterBar,
  AdminFilterSelect,
  AdminFilterSubmit,
  AdminRow,
  AdminSecondLine,
  AdminTable,
  AdminTableLink,
} from "@/modules/ui/admin/AdminData";
import { AdminQuiet } from "@/modules/ui/admin/AdminRecord";

import { AdminFrame } from "../frame";
import {
  BlogResultQuerySchema,
  BlogStatusChips,
  blogResultText,
  blogTime,
} from "./view";

export const dynamic = "force-dynamic";

const FilterSchema = z.object({
  status: z.enum(BLOG_ADMIN_STATUSES).optional().catch(undefined),
  country: z
    .string()
    .regex(/^[A-Z]{2}$/u)
    .optional()
    .catch(undefined),
});

export default async function AdminBlogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const session = await requireAdminPage("blog.edit");
  const query = await searchParams;
  const filter = FilterSchema.parse(query);
  const actor = { userId: session.userId, requestId: await adminRequestId() };
  const [posts, authors] = await Promise.all([
    listBlogPosts(actor),
    listBlogAuthors(actor),
  ]);
  const rows = posts.filter(
    (post) =>
      (filter.status === undefined ||
        blogAdminStatusOf(post).status === filter.status) &&
      (filter.country === undefined || post.countries.includes(filter.country)),
  );
  const countries = [
    ...new Set(posts.flatMap((post) => post.countries)),
  ].sort();
  const result = blogResultText(BlogResultQuerySchema.parse(query));
  const canWrite = authors.some((author) => author.withdrawnAt === null);
  const newButton = canWrite ? (
    <Link href="/admin/blog/new" className={adminButtonClass("primary")}>
      {adminT("admin.blog.list.new")}
    </Link>
  ) : null;

  return (
    <AdminFrame session={session} current="blog">
      <div className="grid gap-[16px] md:gap-[20px]">
        <header className="flex flex-wrap items-end justify-between gap-[12px]">
          <div>
            <AdminPageTitle>{adminT("admin.blog.list.title")}</AdminPageTitle>
            <p className="text-ink-3 mt-[6px] text-[14px]">
              {adminT("admin.blog.list.lead")}
            </p>
          </div>
          <div className="flex flex-wrap gap-[8px]">
            <Link
              href="/admin/blog/authors"
              className={adminButtonClass("ghost")}
            >
              {adminT("admin.blog.authors.title")}
            </Link>
            {newButton}
          </div>
        </header>
        {result === undefined ? null : <AdminToast>{result}</AdminToast>}
        {!canWrite ? (
          <AdminEmpty title={adminT("admin.blog.list.noAuthorTitle")}>
            <p>{adminT("admin.blog.list.noAuthorBody")}</p>
          </AdminEmpty>
        ) : posts.length === 0 ? (
          <AdminEmpty title={adminT("admin.blog.list.emptyTitle")}>
            <p>{adminT("admin.blog.list.emptyBody")}</p>
            {newButton}
          </AdminEmpty>
        ) : (
          <>
            <AdminFilterBar>
              <AdminFilterSelect
                id="blog-status"
                name="status"
                label={adminT("admin.blog.list.statusFilter")}
                anyLabel={adminT("admin.blog.list.anyStatus")}
                options={BLOG_ADMIN_STATUSES.map((status) => ({
                  value: status,
                  label: adminT(`admin.blog.status.${status}`),
                }))}
                value={filter.status}
              />
              <AdminFilterSelect
                id="blog-country"
                name="country"
                label={adminT("admin.blog.list.countryFilter")}
                anyLabel={adminT("admin.blog.list.anyCountry")}
                options={countries.map((iso2) => ({
                  value: iso2,
                  label: iso2,
                }))}
                value={filter.country}
              />
              <AdminFilterSubmit>
                {adminT("admin.blog.list.apply")}
              </AdminFilterSubmit>
            </AdminFilterBar>
            {rows.length === 0 ? (
              <AdminQuiet>{adminT("admin.blog.list.noMatch")}</AdminQuiet>
            ) : (
              <div className="overflow-x-auto">
                <AdminTable
                  columns={[
                    { key: "title", label: adminT("admin.blog.column.title") },
                    {
                      key: "status",
                      label: adminT("admin.blog.column.status"),
                    },
                    {
                      key: "countries",
                      label: adminT("admin.blog.column.countries"),
                    },
                    {
                      key: "author",
                      label: adminT("admin.blog.column.author"),
                    },
                    {
                      key: "first",
                      label: adminT("admin.blog.column.firstPublished"),
                    },
                    {
                      key: "last",
                      label: adminT("admin.blog.column.lastChange"),
                    },
                  ]}
                >
                  {rows.map((post) => (
                    <AdminRow
                      key={post.postId}
                      muted={post.status === "unpublished"}
                    >
                      <AdminCell>
                        <AdminTableLink href={`/admin/blog/${post.postId}`}>
                          {post.title}
                        </AdminTableLink>
                      </AdminCell>
                      <AdminCell nowrap>
                        <BlogStatusChips post={post} />
                      </AdminCell>
                      <AdminCell>{post.countries.join(" · ")}</AdminCell>
                      <AdminCell nowrap>{post.authorName}</AdminCell>
                      <AdminCell nowrap>
                        {blogTime(post.firstPublishedAt, session.timeZone)}
                      </AdminCell>
                      <AdminCell nowrap>
                        {blogTime(post.lastChangeAt, session.timeZone)}
                      </AdminCell>
                    </AdminRow>
                  ))}
                </AdminTable>
              </div>
            )}
            <AdminSecondLine>
              {adminT("admin.blog.list.count", {
                count: rows.length,
                total: posts.length,
              })}
            </AdminSecondLine>
          </>
        )}
      </div>
    </AdminFrame>
  );
}
