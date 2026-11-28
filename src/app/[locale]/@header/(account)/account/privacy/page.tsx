import type { ReactElement } from "react";

import AccountHeader from "../page";

/**
 * @purpose Account privacy header
 * @spec 018
 *
 * The header of `/{locale}/account/privacy` (TASK-345): the account's header.
 */
export default function AccountPrivacyHeader({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<ReactElement> {
  return AccountHeader({ params });
}
