/**
 * @purpose The blog editor form's state, its reading into the commands' input, and the publish-run rule
 * @spec 044
 *
 * Pure (no database): `blogFormInput` reads the editor's fields into what `createPost`,
 * `saveRevision` and `setTags` parse (spec 044 §5.2; the commands' Zod schemas are the boundary);
 * `publishRunNeeded` is AC-15's "a run only when the existence diff is not empty" for one post.
 */
import { manifestAdmits, manifestInForce } from "@/lib/existence";
import type { BlogRefusal } from "@/modules/content/blog/db/commands";
import type {
  BlogRevisionFields,
  BlogRuleResult,
} from "@/modules/content/blog";

/** One refused rule, worded on the server, beside its field. */
export interface BlogFormError {
  /** The form field it belongs to (`bodyMd`, `honestyAllow`, …). */
  readonly field: string;
  readonly rule: string;
  readonly text: string;
}

/** What a refused save hands back to the form island; `null` before any save. */
export type BlogFormState = {
  readonly refusal: BlogRefusal;
  readonly errors: readonly BlogFormError[];
} | null;

/** The form field a rule result's field names (`honestyAllow.2` is the allow list's box). */
export function formFieldOf(result: BlogRuleResult): string {
  return result.field.split(".")[0] ?? result.field;
}

/** The rule an honesty-list entry answers (spec 041's allow list shape, §2.3). */
const ALLOW_RULE = "blog/claim";

/** The separator between an allowed sentence and its reason, one entry per line. */
export const ALLOW_SEPARATOR = " | ";

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/** "PL, de" → ["PL", "DE"]; "name_day, mothers_day" → as typed, in order, no blanks. */
function list(value: string, upper: boolean): string[] {
  return value
    .split(",")
    .map((item) => (upper ? item.trim().toUpperCase() : item.trim()))
    .filter((item) => item !== "");
}

/** One allow entry per line: the exact sentence, the separator, the one-line reason. */
export function allowEntries(
  value: string,
): BlogRevisionFields["honestyAllow"] {
  return value
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .map((line) => {
      const at = line.lastIndexOf(ALLOW_SEPARATOR.trim());
      const sentence = at === -1 ? line : line.slice(0, at).trim();
      const reason = at === -1 ? "" : line.slice(at + 1).trim();
      return { sentence, rule: ALLOW_RULE, reason };
    });
}

/** The allow list as the textarea shows it. */
export function allowText(entries: BlogRevisionFields["honestyAllow"]): string {
  return entries
    .map((entry) => `${entry.sentence}${ALLOW_SEPARATOR}${entry.reason}`)
    .join("\n");
}

export interface BlogFormInput {
  readonly postId: string | undefined;
  readonly slug: string;
  readonly authorId: string;
  readonly countries: readonly string[];
  readonly occasions: readonly string[];
  readonly expectedUpdatedAt: string | null;
  readonly revision: BlogRevisionFields;
}

export function blogFormInput(form: FormData): BlogFormInput {
  const postId = text(form, "postId");
  const cover = text(form, "coverMediaId");
  const updatedAt = text(form, "expectedUpdatedAt");
  return {
    postId: postId === "" ? undefined : postId,
    slug: text(form, "slug"),
    authorId: text(form, "authorId"),
    countries: list(text(form, "countries"), true),
    occasions: list(text(form, "occasions"), false),
    expectedUpdatedAt: updatedAt === "" ? null : updatedAt,
    revision: {
      title: text(form, "title"),
      excerpt: text(form, "excerpt"),
      seoTitle: text(form, "seoTitle"),
      seoDescription: text(form, "seoDescription"),
      bodyMd:
        typeof form.get("bodyMd") === "string"
          ? String(form.get("bodyMd"))
          : "",
      coverMediaId: cover === "" ? null : cover,
      coverAlt: cover === "" ? null : text(form, "coverAlt"),
      honestyAllow: allowEntries(text(form, "honestyAllow")),
    },
  };
}

/**
 * Whether a first publish needs a rebuild (AC-15): only where a manifest is running and it lacks
 * one of the post's addresses. Without a manifest every address is already servable.
 */
export function publishRunNeeded(
  paths: readonly string[],
  admits: (path: string) => boolean = manifestAdmits,
  inForce: () => boolean = manifestInForce,
): boolean {
  return inForce() && paths.some((path) => !admits(path));
}
