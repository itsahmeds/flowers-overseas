/**
 * @purpose /admin/blog actions: save, approve, publish, publish changes, unpublish, authors; each guarded first
 * @spec 044
 *
 * Thin (`plan/01` §5; spec 044 §5.2): every action's first statement is `requirePermission(…)`
 * with §5.2's row (`blog.edit`, `blog.publish`, `blog.unpublish`, `blog.authors`; approval is
 * spec 012b's `translation.attest`, whose locale grant `attest()` checks), then one command of
 * `src/modules/content/blog/db/commands.ts`, each one audited admin transaction, then the tags it
 * returns are purged (§5.4) and a redirect names the outcome. A first publish asks spec 012b for a
 * publish run only when the post's address is not in the running build (AC-15). A refused save
 * returns its rule results to the form island and writes nothing.
 */
"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { FormFieldsSchema } from "@/lib/boundary";
import { invalidate } from "@/lib/cache";
import { PublishError } from "@/lib/publish";
import {
  enqueuePublishJob,
  requestPublishFromAdmin,
} from "@/lib/publish-runtime";
import { adminRequestId, requirePermission } from "@/modules/admin";
import { blogPostPath } from "@/modules/content";
import { type BlogRuleResult, blogRouteLocales } from "@/modules/content/blog";
import { unpublishedBlogPaths } from "@/modules/content/blog/db/admin";
import {
  type BlogRefusal,
  approveRevision,
  confirmOwnName,
  createAuthor,
  createPost,
  publishChanges,
  publishPost,
  saveRevision,
  setTags,
  unpublishPost,
  withdrawAuthor,
} from "@/modules/content/blog/db/commands";

import { blogFormInput, formFieldOf, publishRunNeeded } from "./form";
import type { BlogFormState } from "./form-types";
import { blogRuleText } from "./view";

const BASE = "/admin/blog";
const IdSchema = z.uuid();

function text(form: FormData, name: string): string {
  const value = FormFieldsSchema.parse(form)[name];
  return typeof value === "string" ? value.trim() : "";
}

function idOf(form: FormData, name: string): string {
  const parsed = IdSchema.safeParse(FormFieldsSchema.parse(form)[name]?.trim());
  return parsed.success ? parsed.data : "";
}

async function actorOf(userId: string) {
  return { userId, requestId: await adminRequestId() };
}

function refusedTo(path: string, refusal: BlogRefusal): never {
  redirect(`${path}?${new URLSearchParams({ result: "refused", refusal })}`);
}

/** A refused save, each rule worded beside its field. */
function refusedState(result: {
  readonly refusal: BlogRefusal;
  readonly results?: readonly BlogRuleResult[];
}): BlogFormState {
  return {
    refusal: result.refusal,
    errors: (result.results ?? []).map((item) => ({
      field: formFieldOf(item),
      rule: item.id,
      text: blogRuleText(item),
    })),
  };
}

/** Save a post: create it, or save its draft revision and its tags (`blog.edit`). */
export async function saveBlogPostAction(
  _previous: BlogFormState,
  form: FormData,
): Promise<BlogFormState> {
  const session = await requirePermission("blog.edit");
  const actor = await actorOf(session.userId);
  const input = blogFormInput(form);
  if (input.postId === undefined) {
    const created = await createPost({
      ...actor,
      locale: "en",
      slug: input.slug,
      authorId: input.authorId,
      countries: [...input.countries],
      occasions: [...input.occasions],
      revision: input.revision,
    });
    if (!created.result.ok) return refusedState(created.result);
    redirect(`${BASE}/${created.result.postId}?result=created`);
  }
  const saved = await saveRevision({
    ...actor,
    postId: input.postId,
    slug: input.slug,
    revision: input.revision,
    expectedUpdatedAt: input.expectedUpdatedAt,
  });
  if (!saved.result.ok) return refusedState(saved.result);
  const tagged = await setTags({
    ...actor,
    postId: input.postId,
    countries: [...input.countries],
    occasions: [...input.occasions],
  });
  if (!tagged.result.ok) return refusedState(tagged.result);
  await invalidate(tagged.tags);
  redirect(`${BASE}/${input.postId}?result=saved`);
}

/** Approve the newest revision's exact text (`translation.attest`; `attest()` checks the grant). */
export async function approveBlogRevisionAction(form: FormData): Promise<void> {
  const session = await requirePermission("translation.attest");
  const postId = idOf(form, "postId");
  const outcome = await approveRevision({
    ...(await actorOf(session.userId)),
    revisionId: idOf(form, "revisionId"),
    valueHash: text(form, "valueHash"),
  });
  if (!outcome.result.ok)
    refusedTo(`${BASE}/${postId}`, outcome.result.refusal);
  redirect(`${BASE}/${postId}?result=approved`);
}

/** Publish post (`blog.publish`): the pointer, then one spec 012b run when the build lacks it. */
export async function publishBlogPostAction(form: FormData): Promise<void> {
  const session = await requirePermission("blog.publish");
  const actor = await actorOf(session.userId);
  const postId = idOf(form, "postId");
  const outcome = await publishPost({
    ...actor,
    postId,
    revisionId: idOf(form, "revisionId"),
  });
  if (!outcome.result.ok)
    refusedTo(`${BASE}/${postId}`, outcome.result.refusal);
  const slug = text(form, "slug");
  const paths = blogRouteLocales("en").map((locale) =>
    blogPostPath(locale, slug),
  );
  if (!publishRunNeeded(paths)) {
    await invalidate(outcome.tags);
    redirect(`${BASE}/${postId}?result=published`);
  }
  try {
    await requestPublishFromAdmin({
      reason: `blog post ${postId} published`,
      userId: session.userId,
      exempt: await unpublishedBlogPaths(actor),
      enqueue: (runId, addedUrls) =>
        enqueuePublishJob(runId, addedUrls, actor.requestId),
    });
  } catch (error) {
    if (!(error instanceof PublishError)) throw error;
    redirect(`${BASE}/${postId}?result=publishingOff`);
  }
  redirect(`${BASE}/${postId}?result=publishAsked`);
}

/** Publish changes (`blog.publish`): the pointer and the three tags, no rebuild (AC-15). */
export async function publishBlogChangesAction(form: FormData): Promise<void> {
  const session = await requirePermission("blog.publish");
  const postId = idOf(form, "postId");
  const outcome = await publishChanges({
    ...(await actorOf(session.userId)),
    postId,
    revisionId: idOf(form, "revisionId"),
  });
  if (!outcome.result.ok)
    refusedTo(`${BASE}/${postId}`, outcome.result.refusal);
  await invalidate(outcome.tags);
  redirect(`${BASE}/${postId}?result=changesPublished`);
}

/** Unpublish (`blog.unpublish`, admin only): a reason and the slug typed again (AC-16). */
export async function unpublishBlogPostAction(form: FormData): Promise<void> {
  const session = await requirePermission("blog.unpublish");
  const postId = idOf(form, "postId");
  const outcome = await unpublishPost({
    ...(await actorOf(session.userId)),
    postId,
    reason: text(form, "reason"),
    typedSlug: text(form, "typedSlug"),
  });
  if (!outcome.result.ok)
    refusedTo(`${BASE}/${postId}`, outcome.result.refusal);
  await invalidate(outcome.tags);
  redirect(`${BASE}/${postId}?result=unpublished`);
}

const AUTHORS = `${BASE}/authors`;

/** Add an author (`blog.authors`): the person and the day they agreed to be named (§2.2). */
export async function createBlogAuthorAction(form: FormData): Promise<void> {
  const session = await requirePermission("blog.authors");
  const day = z.iso.date().safeParse(text(form, "consentedOn"));
  const outcome = await createAuthor({
    ...(await actorOf(session.userId)),
    authorUserId: idOf(form, "authorUserId"),
    consentedAt: day.success ? `${day.data}T00:00:00Z` : "",
  });
  if (!outcome.result.ok) refusedTo(AUTHORS, outcome.result.refusal);
  redirect(`${AUTHORS}?result=authorAdded`);
}

/** The person named confirms their own name, signed in as themselves (§2.2). */
export async function confirmOwnNameAction(form: FormData): Promise<void> {
  const session = await requirePermission("blog.edit");
  const outcome = await confirmOwnName({
    ...(await actorOf(session.userId)),
    authorId: idOf(form, "authorId"),
  });
  if (!outcome.result.ok) refusedTo(AUTHORS, outcome.result.refusal);
  redirect(`${AUTHORS}?result=nameConfirmed`);
}

/** Withdraw an author (`blog.authors`): their published posts come down in one transaction. */
export async function withdrawBlogAuthorAction(form: FormData): Promise<void> {
  const session = await requirePermission("blog.authors");
  const outcome = await withdrawAuthor({
    ...(await actorOf(session.userId)),
    authorId: idOf(form, "authorId"),
  });
  if (!outcome.result.ok) refusedTo(AUTHORS, outcome.result.refusal);
  await invalidate(outcome.tags);
  redirect(`${AUTHORS}?result=authorWithdrawn`);
}
