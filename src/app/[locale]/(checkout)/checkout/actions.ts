/**
 * The checkout page's one server action (spec 010 §5.2, §5.3; TASK-204, TASK-205). Thin glue:
 * every form on `/{locale}/checkout` posts here with its routing fields
 * (`CHECKOUT_FORM_FIELDS`); this strips them, maps the side forms' buttons onto the step
 * schemas, and calls the module's action (`saveRecipientStep`, `saveCardStep`, `saveBuyerStep`,
 * `updateSelection`, `useNextDateAction`, `placeOrderAction`).
 *
 * Every post answers with a 303. A saved one goes where the module sends it. A refused one goes
 * back to the screen it came from with its echo in the `fo_checkout_echo` cookie
 * (`modules/checkout/echo.ts`): the posted values, each field's message, the sample details or
 * the cap notice, which the page draws on that screen. The same path serves JavaScript on and off,
 * and the form holds no client state. Each post first deletes the previous echo.
 */
"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { z } from "zod";

import { type LocaleCode, isLocaleCode } from "@/config/locales";
import { buyerAuth } from "@/lib/auth/buyer";
import { sameOrigin } from "@/lib/auth/surface";
import {
  applyDiscountAction,
  checkoutAccess,
  clearCheckoutDetailsAction,
  CHECKOUT_COOKIE_NAME,
  CHECKOUT_ECHO_COOKIE_NAME,
  type CheckoutEchoInput,
  checkoutEchoCookieAttributes,
  checkoutScreen,
  encodeCheckoutEcho,
  isDraftToken,
  keepCreditAction,
  placeOrderAction,
  removeDiscountAction,
  saveBuyerStep,
  saveCardStep,
  saveRecipientStep,
  updateSelection,
  useNextDateAction as nextDateAction,
  applySavedRecipientAction,
} from "@/modules/checkout";
import {
  CHECKOUT_FORM_FIELDS,
  CHECKOUT_FORM_INTENTS,
  SAMPLE_INTENT,
} from "@/modules/ui/checkout";

import { sampleValues } from "../_views/CheckoutView";
import { ensureCheckoutAccess } from "./account-source";
// Spec 013 (TASK-262): the Stripe steps, registered when the keys exist (the mode reads them).
import { ensureStripePaymentSteps } from "@/modules/payments/wiring";

const ROUTING = new Set<string>(Object.values(CHECKOUT_FORM_FIELDS));
const IDLE = { status: "idle" } as const;

/**
 * The routing fields, parsed before anything else is read. Every other field is parsed by the
 * step's own `.strict()` schema in the module's runner.
 */
const RoutingSchema = z.object({
  [CHECKOUT_FORM_FIELDS.locale]: z.string().refine(isLocaleCode),
  [CHECKOUT_FORM_FIELDS.intent]: z.enum(CHECKOUT_FORM_INTENTS),
  [CHECKOUT_FORM_FIELDS.step]: z.string().max(16).optional(),
  [CHECKOUT_FORM_FIELDS.line]: z.string().max(4).optional(),
});

/** The posted body is a form; its fields are the step schemas' to parse. */
const PostedFormSchema = z.instanceof(FormData);

/** The posted form without the routing fields and Next's own keys. */
function stripped(form: FormData): FormData {
  const clean = new FormData();
  for (const [key, value] of form.entries()) {
    if (ROUTING.has(key) || key.startsWith("$ACTION")) continue;
    clean.append(key, value);
  }
  return clean;
}

/**
 * The side forms' buttons as `SelectionUpdateSchema` reads them: the price notice's
 * `confirmedTotalMinor` is the total the buyer saw (`seenTotalMinor`); an add-on's "Add" or
 * "Remove" button names the add-on (`addAddon` / `removeAddon`).
 */
function selection(form: FormData): FormData {
  const out = new FormData();
  for (const [key, value] of form.entries()) {
    if (key === "confirmedTotalMinor") out.append("seenTotalMinor", value);
    else if (key === "addAddon" || key === "removeAddon") {
      out.append("intent", key);
      out.append("addonKey", value);
    } else out.append(key, value);
  }
  return out;
}

async function token(): Promise<string | null> {
  const value = (await cookies()).get(CHECKOUT_COOKIE_NAME)?.value ?? null;
  return isDraftToken(value) ? value : null;
}

async function screenFor(
  locale: LocaleCode,
  step: string | undefined,
  line: string | undefined,
): Promise<Awaited<ReturnType<typeof checkoutScreen>>> {
  return checkoutScreen({
    locale,
    token: await token(),
    step,
    line,
    sessionCustomerId: (await checkoutAccess(locale)).customerId,
  });
}

function screenPath(
  locale: LocaleCode,
  screen: { readonly step: string; readonly line: number },
): string {
  return `/${locale}/checkout?step=${screen.step}&line=${String(screen.line)}`;
}

/** Writes the echo and answers with a 303 to the screen it names. */
/** Store what the screen draws again, without leaving yet. */
async function keepEcho(
  locale: LocaleCode,
  echo: CheckoutEchoInput,
): Promise<void> {
  const encoded = encodeCheckoutEcho(echo);
  if (encoded !== null) {
    (await cookies()).set(
      CHECKOUT_ECHO_COOKIE_NAME,
      encoded,
      checkoutEchoCookieAttributes(locale),
    );
  }
}

async function echoTo(
  locale: LocaleCode,
  echo: CheckoutEchoInput,
): Promise<never> {
  await keepEcho(locale, echo);
  redirect(screenPath(locale, echo));
}

/** The add-on buttons' names on step 2 (`CheckoutView`), each carrying one add-on key. */
const ADDON_PRESSES = new Set(["addAddon", "removeAddon"]);

/**
 * An add-on pressed on step 2 (TASK-504). The button belongs to the step's own form, so the press
 * carries the card and signature the buyer has typed on the step; the add-on is saved through
 * `updateSelection` (which returns to step 2) and the typed values are drawn again from the echo,
 * unvalidated and unsaved, exactly as "Use sample details" draws its values. Before this, the
 * button sat in a form of its own and a typed card message was lost on every add-on press.
 */
async function pressAddon(
  locale: LocaleCode,
  posted: FormData,
  line: string | undefined,
): Promise<never> {
  const values: Record<string, string> = {};
  const press = new FormData();
  for (const [key, value] of posted.entries()) {
    if (typeof value !== "string") continue;
    if (ADDON_PRESSES.has(key)) press.append(key, value);
    else if (key !== "addonKeys") values[key] = value;
  }
  const position = Number(line ?? posted.get("line") ?? 1);
  press.append("line", String(position));
  press.append("returnStep", "card");
  await keepEcho(locale, {
    step: "card",
    line: Number.isInteger(position) && position > 0 ? position : 1,
    values,
    errors: {},
    attempt: 0,
  });
  await updateSelection(locale, IDLE, selection(press));
  // Not saved (an add-on no longer offered, an expired basket): the page draws the basket as it is.
  redirect(`/${locale}/checkout`);
}

/** Spec 010 §14 A-founder-2026-10-22b item 6: "Use" names a saved recipient in the POST body. */
const SAVED_RECIPIENT_PRESS = "savedRecipientId";

export async function checkoutAction(form: FormData): Promise<void> {
  ensureStripePaymentSteps();
  ensureCheckoutAccess();
  const routing = RoutingSchema.safeParse(Object.fromEntries(form.entries()));
  if (!routing.success) return;
  const locale = routing.data[CHECKOUT_FORM_FIELDS.locale] as LocaleCode;
  const intent = routing.data[CHECKOUT_FORM_FIELDS.intent];
  setRequestLocale(locale);
  (await cookies()).delete({
    name: CHECKOUT_ECHO_COOKIE_NAME,
    path: checkoutEchoCookieAttributes(locale).path,
  });
  const step = routing.data[CHECKOUT_FORM_FIELDS.step];
  const line = routing.data[CHECKOUT_FORM_FIELDS.line];
  const posted = stripped(PostedFormSchema.parse(form));

  // "Use sample details" (AC-33): the form drawn again with the destination's sample, nothing
  // saved.
  if (
    (intent === "recipient" || intent === "card" || intent === "details") &&
    posted.get(SAMPLE_INTENT.name) === SAMPLE_INTENT.value
  ) {
    const screen = await screenFor(locale, step, line);
    if (screen.kind !== "step") redirect(`/${locale}/checkout`);
    const values: Record<string, string | readonly string[]> = {};
    for (const [key, value] of posted.entries()) {
      if (key !== SAMPLE_INTENT.name && typeof value === "string") {
        values[key] = value;
      }
    }
    await echoTo(locale, {
      step: screen.step,
      line: screen.line,
      values: { ...values, ...sampleValues(screen) },
      errors: {},
      attempt: 0,
    });
  }

  // Spec 047 (TASK-447): the discount control. The code comes from the form body only. It sits on
  // step 4, and on step 3 above the express panel (§13 Q15 Option B, TASK-448): the answer comes
  // back to the step it was posted from.
  if (intent === "discount" || intent === "discountRemove") {
    const outcome =
      intent === "discount"
        ? await applyDiscountAction(locale, posted)
        : await removeDiscountAction(locale);
    if (outcome.kind !== "notice") redirect(`/${locale}/checkout`);
    await echoTo(locale, {
      step:
        routing.data[CHECKOUT_FORM_FIELDS.step] === "details"
          ? "details"
          : "review",
      line: 1,
      values: {},
      errors: {},
      attempt: Date.now(),
      discount: outcome.notice,
    });
  }

  // Spec 050 (TASK-486): "Keep my credit for later" (`keep=on`) and "Use my store credit".
  if (intent === "keepCredit") await keepCreditAction(locale, posted);

  if (
    intent === "card" &&
    [...posted.keys()].some((key) => ADDON_PRESSES.has(key))
  ) {
    await pressAddon(locale, posted, line);
  }

  const state =
    intent === "recipient" && posted.has(SAVED_RECIPIENT_PRESS)
      ? await applySavedRecipientAction(locale, posted)
      : intent === "recipient"
        ? await saveRecipientStep(locale, IDLE, posted)
        : intent === "card"
          ? await saveCardStep(locale, IDLE, posted)
          : intent === "details"
            ? await saveBuyerStep(locale, IDLE, posted)
            : intent === "selection"
              ? await updateSelection(locale, IDLE, selection(posted))
              : intent === "useNextDate"
                ? await nextDateAction(locale, IDLE, posted)
                : await placeOrderAction(locale, IDLE, posted);

  switch (state.status) {
    case "invalid": {
      // A side form's refusal (an add-on no longer offered): the page draws the basket as it is.
      if (intent === "selection" || intent === "useNextDate") {
        redirect(`/${locale}/checkout`);
      }
      await echoTo(locale, {
        step: state.step,
        line: state.line,
        values: state.values,
        errors: state.errors,
        attempt: Date.now(),
      });
      return;
    }
    case "refused": {
      const screen = await screenFor(locale, "review", undefined);
      if (screen.kind !== "step") redirect(`/${locale}/checkout`);
      await echoTo(locale, {
        step: screen.step,
        line: screen.line,
        values: {},
        errors: {},
        attempt: Date.now(),
        refused: state.reason,
      });
      return;
    }
    case "reductions_changed": {
      // Spec 050 (AC-20; TASK-486): nothing placed; step 4 names the old and new totals.
      await echoTo(locale, {
        step: "review",
        line: 1,
        values: {},
        errors: {},
        attempt: Date.now(),
        reductionsChanged: { old: state.old, new: state.new },
      });
      return;
    }
    case "discount_changed": {
      // Spec 047 (AC-14): nothing placed; step 4 names the old and new totals.
      await echoTo(locale, {
        step: "review",
        line: 1,
        values: {},
        errors: {},
        attempt: Date.now(),
        discount: {
          kind: "changed",
          code: state.code,
          old: state.old,
          new: state.new,
        },
      });
      return;
    }
    default:
      // Expired, closed or idle: the page itself draws that state.
      redirect(`/${locale}/checkout`);
  }
}

const SignOutFormSchema = z.object({
  [CHECKOUT_FORM_FIELDS.locale]: z.string().refine(isLocaleCode),
});

/**
 * "Not you? Sign out" (spec 010 §14 A-founder-2026-10-22b item 5, AC-82; TASK-419): a post from
 * this site's own origin only (Next checks it for every server action; the buyer surface checks it
 * again), so a foreign `Origin` changes nothing. The buyer session goes through spec 018's buyer
 * surface (`signOut`: the session row is deleted, the cookie expired), then the draft forgets the
 * buyer and every line's recipient and card, and the answer is a 303 to `/{locale}/checkout`, which
 * renders as for a guest. The posted body carries the page's locale and nothing else.
 */
export async function signOutFromCheckout(form: FormData): Promise<void> {
  ensureCheckoutAccess();
  const parsed = SignOutFormSchema.safeParse(
    Object.fromEntries(PostedFormSchema.parse(form).entries()),
  );
  if (!parsed.success) return;
  const locale = parsed.data[CHECKOUT_FORM_FIELDS.locale] as LocaleCode;
  const request = new Request(`https://${SIGN_OUT_HOST}/`, {
    method: "POST",
    headers: await headers(),
  });
  if (!sameOrigin(request)) return;
  await buyerAuth.signOut(request, { locale });
  (await cookies()).set(buyerAuth.cookies.sessionToken, "", {
    path: "/",
    maxAge: 0,
    secure: true,
    httpOnly: true,
    sameSite: "lax",
  });
  await clearCheckoutDetailsAction(locale);
  redirect(`/${locale}/checkout`);
}

/** The placeholder origin of the request handed to the buyer surface (only its headers count). */
const SIGN_OUT_HOST = "checkout.invalid";
