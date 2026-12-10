/**
 * @purpose The VAT rate and supply model on both country forms: a typed percentage read as basis points, the draft a query carries, and the values a confirm step would write
 * @spec 012b
 *
 * Spec 012b §2.9 (AC-24) and §14 A-orchestrator-2026-10-20a (AC-25); TASK-594. Both the go-live
 * form (`./page.tsx`) and the editor (`./edit`) take the VAT rate as a percentage, such as `23` or
 * `8.5`, and show it back as a percentage with its basis points before anything is saved, so a
 * rate typed in the wrong unit is seen before it reaches a price. The arithmetic is on the digits,
 * never on a float: `8.5` is 850 basis points exactly.
 */
import { supplyModels } from "@/modules/geo";

/** A percentage from 0 to 100 with at most two decimals, `.` or `,` as the separator. */
const PERCENT = /^(\d{1,3})(?:[.,](\d{1,2}))?$/u;

/** The typed percentage as basis points, or `undefined` when it is not one from 0 to 100. */
export function vatPercentToBp(text: string): number | undefined {
  const match = PERCENT.exec(text.trim());
  if (match === null) return undefined;
  const whole = Number(match[1]);
  const hundredths = Number((match[2] ?? "").padEnd(2, "0"));
  const bp = whole * 100 + hundredths;
  return bp <= 10_000 ? bp : undefined;
}

/** Stored basis points as the input's text: 2300 is `23`, 850 is `8.5`, 775 is `7.75`. */
export function bpToPercentInput(bp: number): string {
  const whole = Math.trunc(bp / 100);
  const hundredths = bp % 100;
  if (hundredths === 0) return String(whole);
  return `${whole}.${String(hundredths).padStart(2, "0").replace(/0$/u, "")}`;
}

/** What the form carries: the percentage as typed and the chosen model, never judged here. */
export interface FiscalDraft {
  readonly vatPercent: string;
  readonly supplyModel: string | undefined;
}

/** `FormData` and `URLSearchParams` both read this way. */
export interface FiscalSource {
  get(name: string): unknown;
}

const text = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

/** The draft a form post or a query carries. */
export function fiscalDraftFrom(source: FiscalSource): FiscalDraft {
  const supplyModel = text(source.get("supplyModel"));
  return {
    vatPercent: text(source.get("vatPercent")) ?? "",
    supplyModel: supplyModel === "" ? undefined : supplyModel,
  };
}

/** The draft as query parameters (the confirm step's link back, a refusal's echo). */
export function fiscalDraftParams(draft: FiscalDraft): URLSearchParams {
  const params = new URLSearchParams();
  params.set("vatPercent", draft.vatPercent);
  if (draft.supplyModel !== undefined) {
    params.set("supplyModel", draft.supplyModel);
  }
  return params;
}

/** The values a save would write: only those given and different from the stored ones. */
export interface FiscalChange {
  readonly vatRateBp?: number;
  readonly supplyModel?: (typeof supplyModels)[number];
}

export type FiscalCheck =
  | { readonly ok: true; readonly change: FiscalChange }
  | {
      readonly ok: false;
      readonly fields: readonly ("vatRateBp" | "supplyModel")[];
    };

const isSupplyModel = (value: string): value is (typeof supplyModels)[number] =>
  (supplyModels as readonly string[]).includes(value);

/**
 * The draft against the stored values: a percentage that does not read, or a model that is not
 * one of the two, refuses that field; an empty input leaves its value as it is.
 */
export function checkFiscalDraft(
  draft: FiscalDraft,
  stored: {
    readonly vatRateBp: number | null;
    readonly supplyModel: string | null;
  },
): FiscalCheck {
  const typed = draft.vatPercent.trim();
  const bp = typed === "" ? undefined : vatPercentToBp(typed);
  const model = draft.supplyModel;
  const fields = [
    ...(typed !== "" && bp === undefined ? (["vatRateBp"] as const) : []),
    ...(model !== undefined && !isSupplyModel(model)
      ? (["supplyModel"] as const)
      : []),
  ];
  if (fields.length > 0) return { ok: false, fields };
  return {
    ok: true,
    change: {
      ...(bp === undefined || bp === stored.vatRateBp ? {} : { vatRateBp: bp }),
      ...(model === undefined ||
      !isSupplyModel(model) ||
      model === stored.supplyModel
        ? {}
        : { supplyModel: model }),
    },
  };
}

/**
 * The confirm step's post as the command reads it: `vatRateBp` that spells a whole number becomes
 * that number (the schema then judges its range), anything else stays text so the schema refuses
 * it; an absent or empty field is left out.
 */
export function postedFiscalInput(source: FiscalSource): {
  readonly vatRateBp?: number | string;
  readonly supplyModel?: string;
} {
  const bp = text(source.get("vatRateBp"))?.trim() ?? "";
  const model = text(source.get("supplyModel")) ?? "";
  return {
    ...(bp === "" ? {} : { vatRateBp: /^\d+$/u.test(bp) ? Number(bp) : bp }),
    ...(model === "" ? {} : { supplyModel: model }),
  };
}
