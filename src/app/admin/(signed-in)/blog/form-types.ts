/**
 * @purpose The blog form island's state types and field names, importing nothing, so the island reaches no server module
 * @spec 044
 */

/** One refused rule, worded on the server, beside its field. */
export interface BlogFormError {
  /** The form field it belongs to (`bodyMd`, `honestyAllow`, …). */
  readonly field: string;
  readonly rule: string;
  readonly text: string;
}

/** What a refused save hands back to the form island; `null` before any save. */
export type BlogFormState = {
  /** The command's refusal code (`rules`, `conflict`, `slug_taken`, …). */
  readonly refusal: string;
  readonly errors: readonly BlogFormError[];
} | null;

/** The field the cover's "Remove the cover" button posts; `blogFormInput` then saves no cover. */
export const COVER_REMOVE_FIELD = "coverRemove";
