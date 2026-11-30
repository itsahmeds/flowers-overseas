/**
 * @purpose GET /admin/blog/authors: who may be named on a post, their agreement, their own-name confirmation, add and withdraw
 * @spec 044
 *
 * Artboards `admin-blog-authors-*` (spec 044 §2.2, §2.6, §5.3; TASK-323). `blog.edit` reads the
 * list; adding and withdrawing are `blog.authors` (admin only), absent for anyone else. The
 * own-name confirmation is the person's own act: only the signed-in user whose record it is sees
 * the button, so an admin can never give it for someone else. No email is shown or sent here.
 */
import type { ReactElement } from "react";

import { adminRequestId, adminT, can, requireAdminPage } from "@/modules/admin";
import {
  blogAuthorCandidates,
  listBlogAuthors,
} from "@/modules/content/blog/db/admin";
import { AdminPageTitle } from "@/modules/ui/admin/AdminChrome";
import { AdminButton, AdminToast } from "@/modules/ui/admin/AdminControls";
import {
  AdminCell,
  AdminRow,
  AdminTable,
  adminControlClass,
} from "@/modules/ui/admin/AdminData";
import {
  AdminBackLink,
  AdminCard,
  AdminQuiet,
} from "@/modules/ui/admin/AdminRecord";

import { AdminFrame } from "../../frame";
import {
  confirmOwnNameAction,
  createBlogAuthorAction,
  withdrawBlogAuthorAction,
} from "../actions";
import { BlogResultQuerySchema, blogResultText, blogTime } from "../view";

export const dynamic = "force-dynamic";

export default async function AdminBlogAuthorsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const session = await requireAdminPage("blog.edit");
  const actor = { userId: session.userId, requestId: await adminRequestId() };
  const manager = can(session.roles, "blog.authors");
  const [authors, candidates] = await Promise.all([
    listBlogAuthors(actor),
    manager ? blogAuthorCandidates(actor) : Promise.resolve([]),
  ]);
  const result = blogResultText(
    BlogResultQuerySchema.parse(await searchParams),
  );
  const own = authors.find(
    (author) =>
      author.userId === session.userId &&
      author.withdrawnAt === null &&
      author.ownNameConfirmedAt === null,
  );

  return (
    <AdminFrame session={session} current="blog">
      <div className="grid gap-[16px] md:gap-[20px]">
        <AdminBackLink href="/admin/blog">
          {adminT("admin.blog.list.title")}
        </AdminBackLink>
        <header>
          <AdminPageTitle>{adminT("admin.blog.authors.title")}</AdminPageTitle>
          <p className="text-ink-3 mt-[6px] text-[14px]">
            {adminT("admin.blog.authors.lead")}
          </p>
        </header>
        {result === undefined ? null : <AdminToast>{result}</AdminToast>}
        {own === undefined ? null : (
          <AdminCard
            title={adminT("admin.blog.authors.confirmTitle", {
              name: own.displayName,
            })}
          >
            <form action={confirmOwnNameAction} className="grid gap-[10px]">
              <input type="hidden" name="authorId" value={own.authorId} />
              <p className="text-[14px]">
                {adminT("admin.blog.authors.confirmBody", {
                  name: own.displayName,
                })}
              </p>
              <AdminButton tone="primary">
                {adminT("admin.blog.authors.confirmButton")}
              </AdminButton>
            </form>
          </AdminCard>
        )}
        {authors.length === 0 ? (
          <AdminQuiet>{adminT("admin.blog.authors.empty")}</AdminQuiet>
        ) : (
          <div className="overflow-x-auto">
            <AdminTable
              columns={[
                {
                  key: "name",
                  label: adminT("admin.blog.authors.column.name"),
                },
                {
                  key: "agreed",
                  label: adminT("admin.blog.authors.column.agreed"),
                },
                {
                  key: "ownName",
                  label: adminT("admin.blog.authors.column.ownName"),
                },
                {
                  key: "published",
                  label: adminT("admin.blog.authors.column.published"),
                  align: "end",
                },
                ...(manager
                  ? [
                      {
                        key: "withdraw",
                        label: adminT("admin.blog.authors.withdraw"),
                      },
                    ]
                  : []),
              ]}
            >
              {authors.map((author) => (
                <AdminRow
                  key={author.authorId}
                  muted={author.withdrawnAt !== null}
                >
                  <AdminCell>{author.displayName}</AdminCell>
                  <AdminCell nowrap>
                    {blogTime(author.consentedAt, session.timeZone)}
                  </AdminCell>
                  <AdminCell>
                    {author.withdrawnAt !== null
                      ? adminT("admin.blog.authors.withdrawn", {
                          time: blogTime(author.withdrawnAt, session.timeZone),
                        })
                      : author.ownNameConfirmedAt === null
                        ? adminT("admin.blog.authors.waiting")
                        : adminT("admin.blog.authors.confirmed", {
                            time: blogTime(
                              author.ownNameConfirmedAt,
                              session.timeZone,
                            ),
                          })}
                  </AdminCell>
                  <AdminCell align="end">{author.publishedPosts}</AdminCell>
                  {manager ? (
                    <AdminCell>
                      {author.withdrawnAt === null ? (
                        <form action={withdrawBlogAuthorAction}>
                          <input
                            type="hidden"
                            name="authorId"
                            value={author.authorId}
                          />
                          <AdminButton tone="danger">
                            {adminT("admin.blog.authors.withdraw")}
                          </AdminButton>
                        </form>
                      ) : null}
                    </AdminCell>
                  ) : null}
                </AdminRow>
              ))}
            </AdminTable>
          </div>
        )}
        {manager ? (
          <p className="text-ink-3 text-[13px]">
            {adminT("admin.blog.authors.withdrawHint")}
          </p>
        ) : null}
        {manager ? (
          <AdminCard title={adminT("admin.blog.authors.add")}>
            {candidates.length === 0 ? (
              <AdminQuiet>
                {adminT("admin.blog.authors.noCandidate")}
              </AdminQuiet>
            ) : (
              <form action={createBlogAuthorAction} className="grid gap-[12px]">
                <label
                  className="grid gap-[4px] text-[14px]"
                  htmlFor="blog-author-person"
                >
                  {adminT("admin.blog.authors.person")}
                  <select
                    id="blog-author-person"
                    name="authorUserId"
                    className={adminControlClass(false)}
                  >
                    {candidates.map((candidate) => (
                      <option key={candidate.userId} value={candidate.userId}>
                        {candidate.displayName}
                      </option>
                    ))}
                  </select>
                </label>
                <label
                  className="grid gap-[4px] text-[14px]"
                  htmlFor="blog-author-agreed"
                >
                  {adminT("admin.blog.authors.agreedOn")}
                  <input
                    id="blog-author-agreed"
                    name="consentedOn"
                    type="date"
                    required
                    className={adminControlClass(false)}
                  />
                </label>
                <p className="text-ink-3 text-[13px]">
                  {adminT("admin.blog.authors.addHint")}
                </p>
                <AdminButton tone="primary">
                  {adminT("admin.blog.authors.addButton")}
                </AdminButton>
              </form>
            )}
          </AdminCard>
        ) : null}
      </div>
    </AdminFrame>
  );
}
