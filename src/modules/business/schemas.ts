/**
 * The business enquiry's boundary schemas (spec 048 §2 "The enquiry form", §5.2; AC-8, AC-9,
 * AC-10, AC-11; TASK-479).
 *
 * `BusinessEnquiryInputSchema` reads one post: every field of §2 with its bounds, `.strict()`, so
 * a field the form does not have refuses the post. Free text is NFC-normalised and trimmed; the
 * email is lower-cased; the phone is kept as typed (the founder calls it). Destinations are the
 * seeded destination codes plus `other`, passed in, because countries are data. The first date
 * may be no earlier than yesterday in UTC, a floor lenient enough that no visitor's time zone is
 * ever wrong; nothing computes with it.
 */
import { z } from "zod";

import {
  BUSINESS_ENQUIRY,
  BUSINESS_NEEDS,
  BUSINESS_OTHER_DESTINATION,
  BUSINESS_VOLUME_BANDS,
} from "@/config/business";
import { countGraphemes } from "@/modules/i18n";

/** The form's fields, in its order; `destinations` and `needs` may repeat. */
export const BUSINESS_FIELDS = [
  "companyName",
  "contactName",
  "email",
  "phone",
  "companyCountry",
  "destinations",
  "volumeBand",
  "needs",
  "firstDate",
  "message",
] as const;
export type BusinessField = (typeof BUSINESS_FIELDS)[number];

/** The fields a post may repeat (checkbox groups). */
export const BUSINESS_LIST_FIELDS: readonly BusinessField[] = [
  "destinations",
  "needs",
];

/** The honeypot's name: hidden from people, read before the schema. */
export const HONEYPOT_FIELD = "hp";

/** The error codes a field can carry; `business.form.error` renders each. */
export const BUSINESS_ERROR_CODES = [
  "required",
  "tooLong",
  "email",
  "phone",
  "choose",
  "date",
] as const;
export type BusinessErrorCode = (typeof BUSINESS_ERROR_CODES)[number];

const clean = (value: string): string => value.normalize("NFC").trim();

function text(max: number) {
  return z
    .string()
    .transform(clean)
    .pipe(
      z
        .string()
        .min(1, "required")
        .refine((value) => countGraphemes(value, "en") <= max, "tooLong"),
    );
}

function optional<T extends z.ZodType<unknown, string>>(schema: T) {
  return z
    .string()
    .optional()
    .transform((value) =>
      value === undefined || clean(value) === "" ? undefined : value,
    )
    .pipe(schema.optional());
}

/** Yesterday in UTC as `YYYY-MM-DD`: the earliest first date the form takes. */
export function earliestFirstDate(now: Date): string {
  return new Date(now.getTime() - 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

export interface BusinessInputContext {
  /** The seeded destination codes the form offers (`activeCountries()`). */
  readonly destinations: readonly string[];
  /** Every company country the form offers. */
  readonly companyCountries: readonly string[];
  readonly now: Date;
}

/** One post, parsed; `hp` is read before this schema and refused here too. */
export function businessEnquiryInputSchema(context: BusinessInputContext) {
  const destinations = new Set([
    ...context.destinations,
    BUSINESS_OTHER_DESTINATION,
  ]);
  const countries = new Set(context.companyCountries);
  const floor = earliestFirstDate(context.now);
  return z
    .object({
      companyName: text(BUSINESS_ENQUIRY.nameMax),
      contactName: text(BUSINESS_ENQUIRY.nameMax),
      email: z
        .string()
        .transform((value) => clean(value).toLowerCase())
        .pipe(
          z
            .string()
            .min(1, "required")
            .max(BUSINESS_ENQUIRY.emailMax, "tooLong")
            .pipe(z.email("email")),
        ),
      phone: optional(
        z
          .string()
          .transform(clean)
          .pipe(z.string().regex(BUSINESS_ENQUIRY.phonePattern, "phone")),
      ),
      companyCountry: z
        .string()
        .refine((value) => countries.has(value), "choose"),
      destinations: z
        .array(z.string())
        .min(1, "choose")
        .refine(
          (values) => values.every((value) => destinations.has(value)),
          "choose",
        )
        .transform((values) => [...new Set(values)]),
      volumeBand: z.enum(BUSINESS_VOLUME_BANDS, "choose"),
      needs: z
        .array(z.enum(BUSINESS_NEEDS, "choose"))
        .default([])
        .transform((values) => [...new Set(values)]),
      firstDate: optional(
        z.iso.date("date").refine((value) => value >= floor, "date"),
      ),
      message: optional(text(BUSINESS_ENQUIRY.messageMax)),
      [HONEYPOT_FIELD]: z.string().max(0).optional(),
    })
    .strict();
}

export type BusinessEnquiryInput = z.output<
  ReturnType<typeof businessEnquiryInputSchema>
>;

/** Field → error code, the first issue per field; an issue naming no form field is dropped. */
export function businessFieldErrors(
  error: z.ZodError,
): Partial<Record<BusinessField, BusinessErrorCode>> {
  const errors: Partial<Record<BusinessField, BusinessErrorCode>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (!(BUSINESS_FIELDS as readonly unknown[]).includes(field)) continue;
    const code = (BUSINESS_ERROR_CODES as readonly string[]).includes(
      issue.message,
    )
      ? (issue.message as BusinessErrorCode)
      : "required";
    errors[field as BusinessField] ??= code;
  }
  return errors;
}

/** What a post holds: one string per field, a list for the checkbox groups. */
export type BusinessEntries = Readonly<
  Record<string, string | readonly string[]>
>;

const BusinessPostSchema = z.instanceof(FormData).transform((form, ctx) => {
  const entries: Record<string, string | string[]> = {};
  for (const [key, value] of form.entries()) {
    if (key.startsWith("$ACTION")) continue;
    const current = entries[key];
    const list = (BUSINESS_LIST_FIELDS as readonly string[]).includes(key);
    if (typeof value !== "string" || (!list && current !== undefined)) {
      ctx.addIssue({ code: "custom", message: "one text value per field" });
      return z.NEVER;
    }
    entries[key] = list
      ? [...(Array.isArray(current) ? current : []), value]
      : value;
  }
  return entries;
});

/**
 * The posted fields, with React's `$ACTION_*` fields dropped: a list for `destinations` and
 * `needs`, one string for every other field. A file part or a repeated single field is `null`.
 */
export function businessEntries(form: FormData): BusinessEntries | null {
  const parsed = BusinessPostSchema.safeParse(form);
  return parsed.success ? parsed.data : null;
}

/** The UTF-16 length of every posted value: the body bound's measure. */
export function entriesSize(entries: BusinessEntries): number {
  return Object.entries(entries).reduce(
    (sum, [key, value]) =>
      sum +
      key.length +
      (typeof value === "string" ? value.length : value.join("").length),
    0,
  );
}

/**
 * The answers to show again after a refused post: only the form's own fields, each cut to the
 * longest bound, so a re-render never carries an unknown key or a megabyte.
 */
export function keptAnswers(entries: BusinessEntries): BusinessEntries {
  const kept: Record<string, string | readonly string[]> = {};
  for (const field of BUSINESS_FIELDS) {
    const value = entries[field];
    if (typeof value === "string") kept[field] = value.slice(0, 4000);
    else if (value !== undefined) kept[field] = value.slice(0, 50);
  }
  return kept;
}

/** The URLs a message carries: `http(s)://` or `www.` runs. */
export function urlCount(message: string | undefined): number {
  return message?.match(/\b(?:https?:\/\/|www\.)\S+/giu)?.length ?? 0;
}

export const BusinessEnquiryStatusSchema = z.enum([
  "new",
  "contacted",
  "won",
  "lost",
  "spam",
]);
export type BusinessEnquiryStatus = z.infer<typeof BusinessEnquiryStatusSchema>;
