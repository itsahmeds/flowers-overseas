/**
 * The provider buttons' one server action (spec 018 §14 A-founder-2026-10-25a S.1; AC-64, AC-70;
 * TASK-414). Next checks the Origin; `startBuyerProviderSignIn` parses `provider` and `return`
 * (Zod), refuses a flag that is off or a configuration that is absent without contacting the
 * provider, and answers Auth.js's redirect. The cookies are set on this `no-store` answer only,
 * after the buyer pressed the button. Works with JavaScript off (a native form post).
 */
"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { startBuyerProviderSignIn } from "@/lib/auth/providers/sign-in";

export async function startProviderSignIn(formData: FormData): Promise<never> {
  const started = await startBuyerProviderSignIn(
    Object.fromEntries(formData.entries()),
  );
  const jar = await cookies();
  for (const cookie of started.cookies) {
    jar.set(cookie.name, cookie.value, {
      path: cookie.path,
      maxAge: cookie.maxAge,
      sameSite: cookie.sameSite === "None" ? "none" : "lax",
      secure: true,
      httpOnly: true,
    });
  }
  redirect(started.location);
}
