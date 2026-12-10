/**
 * @purpose The country edit form's wiring: posted or echoed values as the schema reads them, the schema's messages per field, the diff's changed fields, the redirect after each save
 * @spec 012b
 *
 * Spec 012b §2.9, AC-24 (TASK-305), after `docs/design/wireframes/admin-country-edit-*.dc.html`.
 * One reading of the four delivery values serves the GET confirm step, the POST save and the
 * refusal's echo, so the page re-parses echoed values with `CountryOperationsSchema` and shows the
 * same messages the save refused with: no message, and never the reason, travels in a URL.
 */
import {
  type CountryOperations,
  CountryOperationsSchema,
} from "@/config/countries";
import type {
  CountryEditResult,
  FiscalCorrectionResult,
} from "@/modules/admin";

import { type FiscalDraft, fiscalDraftParams } from "../fiscal";

/** The four delivery inputs, in the board's order (their `name`s). */
export const OPERATION_FIELDS = [
  "ianaZone",
  "sameDayCutoffLocal",
  "deliveryDays",
  "sundayDelivery",
] as const;
export type OperationField = (typeof OPERATION_FIELDS)[number];

/** A refused field: one of the four, the reason, or the guide's corridor rule. */
export type RefusedField = OperationField | "reason" | "corridorPagePublished";

const REFUSABLE: ReadonlySet<string> = new Set<RefusedField>([
  ...OPERATION_FIELDS,
  "reason",
  "corridorPagePublished",
]);

/** The four values as typed: text, never judged here. */
export interface OperationsDraft {
  readonly ianaZone: string;
  readonly sameDayCutoffLocal: string;
  readonly deliveryDays: readonly string[];
  readonly sundayDelivery: string | undefined;
}

/** `FormData` and `URLSearchParams` both read this way. */
export interface FieldSource {
  get(name: string): unknown;
  getAll(name: string): unknown[];
}

const text = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

/** The draft a form post or a query carries. */
export function draftFrom(source: FieldSource): OperationsDraft {
  return {
    ianaZone: text(source.get("ianaZone")) ?? "",
    sameDayCutoffLocal: text(source.get("sameDayCutoffLocal")) ?? "",
    deliveryDays: source
      .getAll("deliveryDays")
      .map(text)
      .filter((day) => day !== undefined),
    sundayDelivery: text(source.get("sundayDelivery")),
  };
}

/** The stored values as a draft: what the form shows before anything is typed. */
export function draftOfStored(stored: {
  readonly ianaZone: string;
  readonly sameDayCutoffLocal: string | null;
  readonly deliveryDays: readonly number[];
  readonly sundayDelivery: string;
}): OperationsDraft {
  return {
    ianaZone: stored.ianaZone,
    sameDayCutoffLocal: stored.sameDayCutoffLocal ?? "",
    deliveryDays: stored.deliveryDays.map(String),
    sundayDelivery: stored.sundayDelivery,
  };
}

/**
 * The draft as the schema reads it: a day that spells a whole number becomes that number (the
 * schema then judges its range); anything else stays text, so the schema refuses it by name.
 */
export function operationsInput(draft: OperationsDraft): unknown {
  return {
    ianaZone: draft.ianaZone.trim(),
    sameDayCutoffLocal: draft.sameDayCutoffLocal.trim(),
    deliveryDays: draft.deliveryDays.map((day) =>
      /^\d+$/u.test(day) ? Number(day) : day,
    ),
    ...(draft.sundayDelivery === undefined
      ? {}
      : { sundayDelivery: draft.sundayDelivery }),
  };
}

/** The draft parsed by the seed's own schema: the values, or its messages per field. */
export function parseDraft(draft: OperationsDraft):
  | { readonly ok: true; readonly operations: CountryOperations }
  | {
      readonly ok: false;
      readonly messages: Partial<Record<OperationField, string>>;
    } {
  const parsed = CountryOperationsSchema.safeParse(operationsInput(draft));
  if (parsed.success) return { ok: true, operations: parsed.data };
  const messages: Partial<Record<OperationField, string>> = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0];
    if (typeof field !== "string" || !isOperationField(field)) continue;
    const before = messages[field];
    messages[field] =
      before === undefined ? issue.message : `${before} · ${issue.message}`;
  }
  return { ok: false, messages };
}

function isOperationField(field: string): field is OperationField {
  return (OPERATION_FIELDS as readonly string[]).includes(field);
}

/** A command issue's path as the form's field: `operations.deliveryDays.0` is `deliveryDays`. */
export function fieldOfPath(path: string): RefusedField | undefined {
  const [head, next] = path.split(".");
  const field = head === "operations" ? next : head;
  return field !== undefined && REFUSABLE.has(field)
    ? (field as RefusedField)
    : undefined;
}

/** The refused fields named in a query, once each, in the board's order. */
export function refusedFieldsOf(fields: readonly string[]): RefusedField[] {
  return [...REFUSABLE].filter((field) =>
    fields.includes(field),
  ) as RefusedField[];
}

/** The four values as query parameters (the echo, "Change again"). */
export function draftParams(draft: OperationsDraft): URLSearchParams {
  const params = new URLSearchParams();
  params.set("ianaZone", draft.ianaZone);
  params.set("sameDayCutoffLocal", draft.sameDayCutoffLocal);
  for (const day of draft.deliveryDays) params.append("deliveryDays", day);
  if (draft.sundayDelivery !== undefined) {
    params.set("sundayDelivery", draft.sundayDelivery);
  }
  return params;
}

/** The stored operations the diff compares against. */
export interface StoredOperations {
  readonly ianaZone: string;
  readonly sameDayCutoffLocal: string | null;
  readonly deliveryDays: readonly number[];
  readonly sundayDelivery: string;
}

const sameDays = (a: readonly number[], b: readonly number[]): boolean =>
  [...new Set(a)].sort((x, y) => x - y).join(",") ===
  [...new Set(b)].sort((x, y) => x - y).join(",");

/** The fields whose value the save would change, in the board's order. */
export function changedFields(
  stored: StoredOperations,
  next: CountryOperations,
): OperationField[] {
  const changed: Record<OperationField, boolean> = {
    ianaZone: stored.ianaZone !== next.ianaZone,
    sameDayCutoffLocal: stored.sameDayCutoffLocal !== next.sameDayCutoffLocal,
    deliveryDays: !sameDays(stored.deliveryDays, next.deliveryDays),
    sundayDelivery: stored.sundayDelivery !== next.sundayDelivery,
  };
  return OPERATION_FIELDS.filter((field) => changed[field]);
}

const editPath = (iso2: string): string => `/admin/countries/${iso2}/edit`;
const LIST_PATH = "/admin/countries";

function settled(
  iso2: string,
  result: { readonly ok: true; readonly changed: boolean },
  saved: "operations" | "guide" | "fiscal",
): string {
  return result.changed
    ? `${editPath(iso2)}?saved=${saved}`
    : `${editPath(iso2)}?unchanged=1`;
}

/** Where a save that never reached its row lands: the list, or the page with the refusal. */
function unreached(iso2: string, reason: "notFound" | "forbidden"): string {
  return reason === "notFound"
    ? LIST_PATH
    : `${editPath(iso2)}?refused=forbidden`;
}

function refusedFieldsOfIssues(issues: readonly { readonly path: string }[]): {
  readonly fields: RefusedField[];
  readonly unknown: boolean;
} {
  const fields = new Set<RefusedField>();
  let unknown = false;
  for (const issue of issues) {
    const field = fieldOfPath(issue.path);
    if (field === undefined) unknown = true;
    else fields.add(field);
  }
  return { fields: [...fields], unknown };
}

/**
 * Where an operations save lands: saved, nothing changed, or refused with the field names and
 * the four values echoed. A refusal of the reason alone on the confirm step keeps that step open.
 */
export function operationsRedirect(
  iso2: string,
  draft: OperationsDraft,
  result: CountryEditResult,
  fromCheck: boolean,
): string {
  if (result.ok) return settled(iso2, result, "operations");
  if (result.reason !== "invalid") return unreached(iso2, result.reason);
  const { fields, unknown } = refusedFieldsOfIssues(result.issues);
  if (unknown) return LIST_PATH;
  const params = draftParams(draft);
  if (fromCheck && fields.every((field) => field === "reason")) {
    params.set("step", "check");
  }
  params.set("refused", "operations");
  for (const field of fields) params.append("field", field);
  return `${editPath(iso2)}?${params.toString()}`;
}

/**
 * Where a guide save lands: saved, nothing changed, the confirm step again with the reason
 * refused, or the corridor rule's refusal (the page re-reads its message).
 */
export function guideRedirect(
  iso2: string,
  guidePublished: boolean | undefined,
  result: CountryEditResult,
): string {
  if (result.ok) return settled(iso2, result, "guide");
  if (result.reason !== "invalid") return unreached(iso2, result.reason);
  const { fields, unknown } = refusedFieldsOfIssues(result.issues);
  if (unknown || guidePublished === undefined) return editPath(iso2);
  const params = new URLSearchParams();
  if (fields.includes("reason"))
    params.set("guide", guidePublished ? "on" : "off");
  params.set("refused", "guide");
  for (const field of fields) params.append("field", field);
  return `${editPath(iso2)}?${params.toString()}`;
}

/** The posted switch: `true` or `false`, anything else absent (the schema then refuses it). */
export function guidePublishedOf(value: unknown): boolean | undefined {
  return value === "true" ? true : value === "false" ? false : undefined;
}

/**
 * Where a VAT rate or supply model correction lands (TASK-594): saved, nothing changed, the
 * confirm step again when only the reason was refused, or the card with the refused fields and
 * the draft echoed. The reason never travels.
 */
export function fiscalRedirect(
  iso2: string,
  draft: FiscalDraft,
  result: FiscalCorrectionResult,
): string {
  if (result.ok) return settled(iso2, result, "fiscal");
  if (result.reason !== "invalid") return unreached(iso2, result.reason);
  const params = fiscalDraftParams(draft);
  if (
    result.fields.length > 0 &&
    result.fields.every((field) => field === "reason")
  ) {
    params.set("fiscalStep", "check");
  }
  params.set("refused", "fiscal");
  for (const field of result.fields) params.append("field", field);
  return `${editPath(iso2)}?${params.toString()}`;
}
