/**
 * @purpose Zod schemas for raw request input: a posted form, a page's query, a body's bytes (AC-53)
 * @spec 001
 *
 * Spec 001 §14 A20, AC-53 (TASK-544): every raw input is parsed with Zod where it enters. These
 * are the shapes shared by many boundaries; each caller's own schema (a command's input schema,
 * `oneOf` over a closed list) still decides what a value means.
 */
import { z } from "zod";

/** One query value as Next hands it: a string, a list for a repeated key, or absent. */
const QueryValueSchema = z.union([z.string(), z.array(z.string())]).optional();

/** A page's or layout's `searchParams`, or a `URLSearchParams` read as entries. */
export const SearchParamsSchema = z.record(z.string(), QueryValueSchema);

/**
 * A URL's query (`url.searchParams`), kept as `URLSearchParams` so each key read stays a named
 * `.get("key")` for spec 001 AC-55's URL-key scan; the caller's own schema parses each value.
 */
export const UrlQuerySchema = z.instanceof(URLSearchParams);

/** The text fields of a posted form, each key's first value; Next's `$ACTION_…` keys and files dropped. */
export const FormFieldsSchema = z.instanceof(FormData).transform(textFields);

/** A posted form as `FormData`, or `null` when the post is not one; the caller's schema reads it. */
export const PostedFormSchema = z.instanceof(FormData).nullable().catch(null);

/** Every text value of each key, in order: the shape of `getAll` (checkbox lists). */
export const FormListsSchema = z.instanceof(FormData).transform(textLists);

/** A multipart upload: its text fields (as `FormFieldsSchema`) and its file parts, the first of each name. */
export const UploadFormSchema = z.instanceof(FormData).transform((form) => ({
  fields: textFields(form),
  files: fileParts(form),
}));

export type UploadForm = z.infer<typeof UploadFormSchema>;

/** A locale bound into a server action (`action.bind(null, locale)`): a short string, else "". */
export const BoundLocaleSchema = z.string().max(16).catch("");

/** A bound token or reference (a signed link's token, an order reference): a short string, else "". */
export const BoundTokenSchema = z.string().max(512).catch("");

/** The `attempt` count of a form's previous `useActionState` state; 0 when it is not one. */
export const FormAttemptSchema = z
  .object({ attempt: z.number().int().min(0) })
  .transform((state) => state.attempt)
  .catch(0);

/** A body read as text and handed on whole: the library or checker it goes to reads its content. */
export const TextBodySchema = z.string();

/** A body read as text and parsed as JSON; a caller pipes the result into its own schema. */
export const JsonTextSchema = z.string().transform((text, ctx): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    ctx.addIssue({ code: "custom", message: "not JSON" });
    return z.NEVER;
  }
});

/** A `application/x-www-form-urlencoded` body read as text: its fields, the last of a repeated key. */
export const UrlEncodedSchema = z
  .string()
  .transform((text) => Object.fromEntries(new URLSearchParams(text)));

/** A body or file read as bytes. */
export const BytesSchema = z
  .instanceof(ArrayBuffer)
  .transform((buffer) => new Uint8Array(buffer));

function textLists(
  form: FormData,
): Readonly<Record<string, readonly string[]>> {
  const lists: Record<string, string[]> = {};
  for (const [key, value] of form.entries()) {
    if (key.startsWith("$") || typeof value !== "string") continue;
    (lists[key] ??= []).push(value);
  }
  return lists;
}

function textFields(form: FormData): Readonly<Record<string, string>> {
  const fields: Record<string, string> = {};
  for (const [key, values] of Object.entries(textLists(form))) {
    const first = values[0];
    if (first !== undefined) fields[key] = first;
  }
  return fields;
}

function fileParts(form: FormData): Readonly<Record<string, File>> {
  const files: Record<string, File> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value !== "string") files[key] ??= value;
  }
  return files;
}
