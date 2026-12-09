/**
 * Checkout step 3's pre-paint wallet probe (spec 004 §14 A-orchestrator-2026-12-09o; spec 013
 * X.9, G5; TASK-422, TASK-573): the one application inline script besides the consent bootstrap,
 * rendered directly before the express panel's area and nowhere else. Its body is the constant
 * `WALLET_PROBE_SCRIPT`; the flags ride on its own `data-fo-wallet-flags` (`WALLET_FLAGS_ATTRIBUTE`), so the bytes never
 * change with the data and `tests/unit/consent-bootstrap.test.tsx` can name it. Nonced: step 3's
 * response carries the request's nonce (`requestCspNonce`).
 */
import { type ReactElement } from "react";

import {
  type ExpressMethodFlags,
  WALLET_PROBE_SCRIPT,
  walletFlagsValue,
} from "./express-controller.ts";

export function WalletProbe({
  methods,
  nonce,
}: {
  readonly methods: ExpressMethodFlags;
  readonly nonce: string | null;
}): ReactElement {
  return (
    <script
      dangerouslySetInnerHTML={{ __html: WALLET_PROBE_SCRIPT }}
      data-fo-wallet-flags={walletFlagsValue(methods)}
      data-fo-wallet-probe=""
      nonce={nonce ?? undefined}
      // The probe writes `data-fo-wallet-slots` on itself before React hydrates.
      suppressHydrationWarning
    />
  );
}
