import type { ReactElement } from "react";

import AccountHeader from "../page";

/**
 * @purpose Account guest privacy request header
 * @spec 018
 *
 * The header of `/{locale}/account/privacy-request` (TASK-345): the account's header.
 */
export default function AccountPrivacyRequestHeader({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<ReactElement> {
  return AccountHeader({ params });
}
