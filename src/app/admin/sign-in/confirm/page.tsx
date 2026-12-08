/**
 * @purpose GET: one Continue button, uses nothing (AC-9)
 * @spec 012
 *
 * A mail scanner's or a chat app's preview fetches this page and burns nothing: the token is
 * consumed only by the button's `POST` to `/admin/api/auth/confirm`. A malformed `t` shows the
 * expired state. `strict-origin` (`SIGN_IN_REFERRER_POLICY`): the token never leaves in a `Referer`,
 * and the Continue `POST` carries the page's origin, which the CSRF check needs (QA-02).
 */
import type { Metadata } from "next";
import type { ReactElement } from "react";

import { SIGN_IN_REFERRER_POLICY } from "@/lib/auth/referrer";
import { ConfirmSignInSchema } from "@/lib/auth/schema";
import { adminT } from "@/modules/admin";
import {
  AdminSignInCard,
  AdminSignInTitle,
  AdminTopBar,
} from "@/modules/ui/admin/AdminChrome";
import { Button } from "@/modules/ui";

import { adminEnvironment } from "../../environment";

export const metadata: Metadata = { referrer: SIGN_IN_REFERRER_POLICY };

export default async function AdminConfirmPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const parsed = ConfirmSignInSchema.safeParse(await searchParams);
  const env = adminEnvironment();
  return (
    <>
      <AdminTopBar
        brand={adminT("admin.shell.brand")}
        product={adminT("admin.shell.product")}
        environment={env.environment}
        environmentLabel={env.label}
      />
      <AdminSignInCard>
        <AdminSignInTitle>{adminT("admin.signIn.title")}</AdminSignInTitle>
        {parsed.success ? (
          <form method="post" action="/admin/api/auth/confirm">
            <input type="hidden" name="t" value={parsed.data.t} />
            <Button type="submit" size="send" fullWidth>
              {adminT("admin.signIn.confirmSubmit")}
            </Button>
          </form>
        ) : (
          <>
            <p role="status" className="text-ink-2">
              {adminT("admin.signIn.expiredBody")}
            </p>
            <Button href="/admin/sign-in" size="send" fullWidth>
              {adminT("admin.signIn.signInAgain")}
            </Button>
          </>
        )}
      </AdminSignInCard>
    </>
  );
}
