import type { ReactElement } from "react";

import AccountHeader from "../page";

/**
 * @purpose Account store credit header
 * @spec 050
 *
 * The header of `/{locale}/account/credit` (TASK-486): the account's header.
 */
export default function AccountCreditHeader({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<ReactElement> {
  return AccountHeader({ params });
}
