/**
 * Accounts at checkout, the module's half (spec 010 §14 A-founder-2026-10-22b items 1 to 8, AC-80
 * to AC-85; §14 A-founder-2026-10-25a item 3, AC-107; spec 018 §14 C.8, S.5; TASK-419, TASK-420).
 *
 * Nothing here reads a cookie, a session or an account table (AC-85's source scan). The
 * `(checkout)` route group reads the buyer session through spec 018's `buyerCheckoutProfile` and
 * registers what it found as a `CheckoutAccess` source (`registerCheckoutAccess`), the way the
 * payment steps are registered; the runners and the screen take that value and decide:
 *
 *  - `signedInFor(access, mode)`: the session counts only in `test` and `live` and only while
 *    `account` is on for the locale (item 1). A `demo` checkout ignores any session, so a demo order
 *    never joins an account.
 *  - `accountScreen(...)`: what step 3 and each line's step 1 draw: the guest row (AC-80's link and
 *    the provider buttons, AC-107), the signed-in email with "Not you? Sign out" (AC-81), the saved
 *    recipients of the line's country (AC-83) and the save box (AC-84).
 *  - `savedRecipientValues(...)`: a saved recipient as step 1's form values (item 6).
 */
import type { CountryIso2 } from "@/config/countries";
import type { LocaleCode } from "@/config/locales";
import {
  SAVED_RECIPIENT_LIMIT,
  type SavedRecipient,
  type SaveRecipientOutcome,
  UNSAVEABLE_PLACE_KINDS,
} from "@/modules/customers";

import type { BasketLine, DraftMode } from "./draft";

/** The sign-in providers a guest may see on step 3 (spec 018 S.5). */
export const CHECKOUT_PROVIDERS = ["google", "apple"] as const;
export type CheckoutProvider = (typeof CHECKOUT_PROVIDERS)[number];

/** Spec 018 C.8's `BuyerCheckoutProfile`, as checkout reads it. */
export interface CheckoutProfile {
  readonly email: string;
  readonly name: string | null;
  readonly phoneE164: string | null;
  readonly countryIso2: string | null;
  readonly savedRecipients: readonly SavedRecipient[];
}

/** What the request knows about the buyer account, read by the route group (item 2). */
export interface CheckoutAccess {
  /** `account` is on for the request's locale. */
  readonly open: boolean;
  /** `account.recipients` is on. */
  readonly recipients: boolean;
  /** The providers whose flag is on and whose configuration is present. */
  readonly providers: readonly CheckoutProvider[];
  /** The buyer session's customer, whatever the flags (spec 050's store credit reads it). */
  readonly customerId: string | null;
  /** The session's profile, read only while `account` is on. */
  readonly profile: CheckoutProfile | null;
  /** Spec 018 C.8 R3: sets `last_used_at` of one of the session's saved recipients. */
  readonly takeSavedRecipient?: (id: string) => Promise<SavedRecipient | null>;
  /** Spec 018 C.12 `saveRecipient({ orderId })`, after the purchase commits. */
  readonly saveRecipient?: (orderId: string) => Promise<SaveRecipientOutcome>;
}

/** No session, every flag off: the guest checkout of before. */
export const NO_CHECKOUT_ACCESS: CheckoutAccess = {
  open: false,
  recipients: false,
  providers: [],
  customerId: null,
  profile: null,
};

type AccessSource = (locale: LocaleCode) => Promise<CheckoutAccess>;
let accessSource: AccessSource | null = null;

/** The route group's reader of the buyer session (registered once per process). */
export function registerCheckoutAccess(source: AccessSource): void {
  accessSource = source;
}

/** The request's `CheckoutAccess`; with no source registered, `NO_CHECKOUT_ACCESS`. */
export async function checkoutAccess(
  locale: LocaleCode,
): Promise<CheckoutAccess> {
  return accessSource === null ? NO_CHECKOUT_ACCESS : accessSource(locale);
}

/** A buyer session that counts for this draft (item 1). */
export interface CheckoutSignedIn {
  readonly customerId: string;
  readonly profile: CheckoutProfile;
}

/** The session, when it counts: `test` or `live`, `account` on, a profile read. */
export function signedInFor(
  access: CheckoutAccess | undefined,
  mode: DraftMode,
): CheckoutSignedIn | null {
  if (access === undefined || !access.open) return null;
  if (mode !== "test" && mode !== "live") return null;
  if (access.customerId === null || access.profile === null) return null;
  return { customerId: access.customerId, profile: access.profile };
}

/** Whether R3 (the saved list and the save box) applies. */
export function recipientsFor(
  access: CheckoutAccess | undefined,
  mode: DraftMode,
): CheckoutSignedIn | null {
  return access?.recipients === true ? signedInFor(access, mode) : null;
}

/** Whether `kind` is a place kind whose recipient is never saved (spec 018 C.7.3). */
export function isUnsaveablePlaceKind(
  kind: string | null | undefined,
): boolean {
  return (UNSAVEABLE_PLACE_KINDS as readonly string[]).includes(kind ?? "");
}

/** One saved recipient as a line's step 1 lists it: "{name}, {city}" (item 6). */
export interface SavedRecipientChoice {
  readonly id: string;
  readonly fullName: string;
  readonly city: string;
}

/** Step 3's account elements: the guest row, or the signed-in email (AC-80, AC-81, AC-107). */
export type DetailsAccount =
  | { readonly kind: "guest"; readonly providers: readonly CheckoutProvider[] }
  | { readonly kind: "signedIn"; readonly email: string };

/** What the screen draws of the account (item 1: nothing in `demo`, with `account` off). */
export interface AccountScreen {
  /** Step 3 only. */
  readonly details: DetailsAccount | null;
  /** Step 1 only: the saved recipients of the line's country, most recently used first. */
  readonly savedRecipients: readonly SavedRecipientChoice[];
  /** Step 1 only: whether the save box renders (AC-84). */
  readonly saveBox: boolean;
  /** Step 3's prefill from the profile, while the draft holds no buyer yet (AC-81). */
  readonly prefill: {
    readonly buyerName: string;
    readonly buyerPhone: string;
    readonly residenceCountry: string;
  } | null;
}

/** The lines whose save box is ticked (each becomes a saved recipient at placement). */
function ticked(lines: readonly Pick<BasketLine, "position" | "recipient">[]) {
  return lines.filter((line) => line.recipient?.saveForNextTime === true);
}

/**
 * The screen's account elements for `step` of `line` (items 3 to 7). `null` when no account
 * element renders at all, which is every `demo` screen and every screen with `account` off.
 */
export function accountScreen(
  access: CheckoutAccess | undefined,
  draft: {
    readonly mode: DraftMode;
    readonly buyer: unknown;
    readonly lines: readonly Pick<BasketLine, "position" | "recipient">[];
  },
  step: string,
  line: { readonly position: number; readonly countryIso: CountryIso2 } | null,
): AccountScreen | null {
  if (access === undefined || !access.open) return null;
  if (draft.mode !== "test" && draft.mode !== "live") return null;
  const signedIn = signedInFor(access, draft.mode);
  if (step === "details") {
    const profile = signedIn?.profile ?? null;
    return {
      details:
        profile === null
          ? { kind: "guest", providers: access.providers }
          : { kind: "signedIn", email: profile.email },
      savedRecipients: [],
      saveBox: false,
      prefill:
        profile === null || draft.buyer !== null
          ? null
          : {
              buyerName: profile.name ?? "",
              buyerPhone: profile.phoneE164 ?? "",
              residenceCountry: profile.countryIso2 ?? "",
            },
    };
  }
  const recipients = recipientsFor(access, draft.mode);
  if (step !== "recipient" || recipients === null || line === null) {
    return null;
  }
  const saved = recipients.profile.savedRecipients;
  const current = draft.lines.find((entry) => entry.position === line.position);
  const otherTicks = ticked(draft.lines).filter(
    (entry) => entry.position !== line.position,
  ).length;
  return {
    details: null,
    savedRecipients: saved
      .filter((entry) => entry.countryIso2 === line.countryIso)
      .map((entry) => ({
        id: entry.id,
        fullName: entry.fullName,
        city: entry.city,
      })),
    saveBox:
      current?.recipient?.fromSaved !== true &&
      saved.length + otherTicks < SAVED_RECIPIENT_LIMIT,
    prefill: null,
  };
}

/** The address fields a saved recipient's `lines` fill, in the format's order (not name, phone). */
const LINE_FIELDS = new Set([
  "street",
  "addressLine1",
  "addressLine2",
  "careOf",
  "apartment",
  "region",
]);

/** "Kastanienallee 12" as street and house number, where the format has both. */
const STREET_AND_NUMBER = /^(.*\S)\s+(\d[\p{L}\d/-]*)$/u;

/**
 * A saved recipient as step 1's form values for a destination's fields (item 6): exactly the name,
 * the phone, the address lines, the postcode and the city. Place kind and note stay empty.
 */
export function savedRecipientValues(
  saved: SavedRecipient,
  fields: readonly string[],
): Record<string, string> {
  const values: Record<string, string> = {
    fullName: saved.fullName,
    phone: saved.phoneE164,
    placeKind: "",
    deliveryNote: "",
  };
  if (fields.includes("postcode")) values["postcode"] = saved.postalCode ?? "";
  if (fields.includes("city")) values["city"] = saved.city;
  const lines = [...saved.lines];
  for (const field of fields) {
    if (!LINE_FIELDS.has(field)) continue;
    const next = lines.shift() ?? "";
    if (field === "street" && fields.includes("houseNumber")) {
      const split = STREET_AND_NUMBER.exec(next);
      values["street"] = split?.[1] ?? next;
      values["houseNumber"] = split?.[2] ?? "";
    } else {
      values[field] = next;
    }
  }
  return values;
}
