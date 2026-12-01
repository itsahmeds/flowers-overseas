/**
 * @purpose The slug a blank `slug_{l}` cell takes on a create row: the slug rule's own ASCII fold of the name (012b AC-46)
 * @spec 012b
 *
 * Spec 012b §14.7 (TASK-319): `Bukiet róż` → `bukiet-roz`. One fold for the dataset, the gates and
 * the upload: this re-exports `seed/copy.ts`'s `asciiFoldSlug` rather than copying its table. A
 * derived slug is checked like a typed one and is never given a suffix.
 */
export { asciiFoldSlug } from "../../../../seed/copy.ts";
