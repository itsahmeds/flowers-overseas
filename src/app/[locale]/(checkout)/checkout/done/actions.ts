/**
 * The confirmation's two server actions.
 *
 *  - `cancelOrderAsBuyerAction`: the buyer's free cancel (spec 018 §5.2 `cancelOrderAsBuyer`;
 *    AC-28 confirmation half; TASK-340). Thin glue around `runBuyerCancel` (`./buyer-cancel.ts`):
 *    the line's form binds the page's locale and the delivery's reference; the order is resolved
 *    from the `fo_checkout` cookie, never from a posted id, and the step is the pressed button's
 *    value. Answers a 303 back to `/{locale}/checkout/done`, or 404 (`notFound()`).
 *  - `sendAccountLinkAction`: "Save to my account" (spec 018 §14 C.6 `sendAccountLink()`, AC-52;
 *    TASK-555). Thin glue around `runAccountNudge` (`./account-nudge.ts`): bound the same way, no
 *    field is read; it stores the return path in the buyer surface's `callback-url` cookie and
 *    answers a 303 to `?account=sent`, or 404.
 *
 * Both work with JavaScript off (a native POST of the form); Next's server actions keep their own
 * `Origin` check. Only the actions are exported: every export of a `"use server"` file is an
 * endpoint.
 */
"use server";

import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { isLocaleCode } from "@/config/locales";
import { BoundTokenSchema } from "@/lib/boundary";
import {
  CHECKOUT_COOKIE_NAME,
  confirmationFor,
  isDraftToken,
} from "@/modules/checkout";
import { routableLocale } from "@/modules/i18n";
import { cancelOrderAsBuyer } from "@/modules/orders/buyer-cancel";

import { runAccountNudge } from "./account-nudge";
import {
  ACCOUNT_NUDGE_SEND,
  accountReturnCookie,
} from "./account-nudge-sources";
import { runBuyerCancel } from "./buyer-cancel";

/** The bound locale: a short string; anything else lands on the site root. */
const BoundLocaleSchema = z.string().max(16).catch("");
/** The post itself: form data, or nothing to read. */
const PostedFormSchema = z.instanceof(FormData).nullable().catch(null);

export async function cancelOrderAsBuyerAction(
  locale: string,
  reference: string,
  form: FormData,
): Promise<never> {
  const code = routableLocale(BoundLocaleSchema.parse(locale))?.code;
  if (code === undefined || !isLocaleCode(code)) redirect("/");
  const data = PostedFormSchema.parse(form);
  const value = (await cookies()).get(CHECKOUT_COOKIE_NAME)?.value ?? null;
  const answer = await runBuyerCancel(
    {
      locale: code,
      reference: BoundTokenSchema.parse(reference),
      step: data?.get("step") ?? null,
    },
    {
      confirmation: () => confirmationFor(isDraftToken(value) ? value : null),
      cancel: (input) => cancelOrderAsBuyer(input),
    },
  );
  if (answer.kind === "not_found") notFound();
  redirect(answer.to);
}

export async function sendAccountLinkAction(
  locale: string,
  reference: string,
): Promise<never> {
  const code = routableLocale(BoundLocaleSchema.parse(locale))?.code;
  if (code === undefined || !isLocaleCode(code)) redirect("/");
  const jar = await cookies();
  const value = jar.get(CHECKOUT_COOKIE_NAME)?.value ?? null;
  const answer = await runAccountNudge(
    { locale: code, reference: BoundTokenSchema.parse(reference) },
    {
      ...ACCOUNT_NUDGE_SEND,
      confirmation: () => confirmationFor(isDraftToken(value) ? value : null),
    },
  );
  if (answer.kind === "not_found") notFound();
  const cookie = accountReturnCookie(answer.returnPath);
  jar.set(cookie.name, cookie.value, {
    path: cookie.path,
    maxAge: cookie.maxAge,
    sameSite: cookie.sameSite === "None" ? "none" : "lax",
    secure: true,
    httpOnly: true,
  });
  redirect(answer.to);
}
