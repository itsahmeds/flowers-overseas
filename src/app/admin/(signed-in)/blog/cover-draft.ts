/**
 * @purpose The blog editor's unsaved text across the cover picker: stashed in page memory on the way out, written back once on return (044 AC-18)
 * @spec 044
 *
 * TASK-568. "Attach a photo" and "Choose another photo" leave the editor for the picker
 * (`/admin/media?attach=blog`), and the editor comes back as a new page with the saved revision's
 * text. So the cover field's links stash the form's typed fields here first, and the editor takes
 * them once when it mounts again and writes them into its fields. The stash lives in this
 * module's memory, which a client-side navigation keeps and a reload clears: no Web Storage, no
 * cookie, nothing sent anywhere. The server's own fields are never stashed (the post id, the
 * revision it was read at, the cover the picker chose), and a stash taken at another revision is
 * dropped rather than written over newer text. Only the browser calls these.
 */

/** The fields the server writes into the form; the page's own values win over a stash. */
const SERVER_FIELDS: ReadonlySet<string> = new Set([
  "postId",
  "expectedUpdatedAt",
  "coverMediaId",
]);

export type CoverDraftFields = readonly (readonly [string, string])[];

interface CoverDraft {
  readonly updatedAt: string | null;
  readonly fields: CoverDraftFields;
}

const drafts = new Map<string, CoverDraft>();

function keyOf(postId: string | null): string {
  return postId ?? "new";
}

/** The form's typed text fields, in form order, without the server's own. */
export function coverDraftFields(
  entries: Iterable<readonly [string, FormDataEntryValue]>,
): CoverDraftFields {
  return [...entries].flatMap(([name, value]) =>
    typeof value === "string" && !SERVER_FIELDS.has(name)
      ? [[name, value] as const]
      : [],
  );
}

/** Stash the editor of `postId` (a new post when `null`), read at revision `updatedAt`. */
export function stashCoverDraft(
  postId: string | null,
  updatedAt: string | null,
  fields: CoverDraftFields,
): void {
  drafts.set(keyOf(postId), { updatedAt, fields });
}

/** The stash of `postId`, once, when it was taken at `updatedAt`; any stash of it is dropped. */
export function takeCoverDraft(
  postId: string | null,
  updatedAt: string | null,
): CoverDraftFields | undefined {
  const draft = drafts.get(keyOf(postId));
  drafts.delete(keyOf(postId));
  return draft?.updatedAt === updatedAt ? draft.fields : undefined;
}

/** Write each stashed value into the form control `find` returns for its name, if any. */
export function restoreCoverDraft(
  fields: CoverDraftFields,
  find: (name: string) => { value: string } | undefined,
): void {
  for (const [name, value] of fields) {
    const control = find(name);
    if (control !== undefined) control.value = value;
  }
}
