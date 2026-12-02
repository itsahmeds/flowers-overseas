import type { ReactElement } from "react";

import AccountHeader from "../../page";

/**
 * @purpose Account add-email confirm header
 * @spec 018
 *
 * The header of `/{locale}/account/emails/confirm` (TASK-416): the account's header. Its language
 * links lead to the locale homes, never to this page, so the emailed `t` is printed nowhere else.
 */
export default function AccountEmailConfirmHeader({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<ReactElement> {
  return AccountHeader({ params });
}
