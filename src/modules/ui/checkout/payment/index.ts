/**
 * Spec 013's pay step components (§5.3 "Components"; TASK-262): drawn in
 * `docs/design/wireframes/checkout-{desktop,mobile}.dc.html` (`.s13-*`).
 */
export {
  createPaymentController,
  elementsOptions,
  loadStripeJs,
  paymentElementOptions,
} from "./controller.ts";
export type {
  DeclineAnswer,
  PanelMessageKeys,
  PanelPreparation,
  PanelResult,
  PayAnswer,
  PaymentElementOptions,
  StripeElementsLike,
  StripeLike,
  StripeLoader,
} from "./controller.ts";
export { PayButton } from "./PayButton.tsx";
export type { PayButtonProps } from "./PayButton.tsx";
export { PaymentErrorNotice } from "./PaymentErrorNotice.tsx";
export type { PaymentErrorNoticeProps } from "./PaymentErrorNotice.tsx";
export { PaymentPanel } from "./PaymentPanel.tsx";
export type { PaymentPanelProps } from "./PaymentPanel.tsx";
export { PreContractBlock } from "./PreContractBlock.tsx";
// Spec 014 §5.3 (TASK-502): step 4 when the processor is Airwallex (the hosted payment page).
export { HostedPaymentPanel } from "./HostedPaymentPanel.tsx";
export type { HostedPaymentPanelProps } from "./HostedPaymentPanel.tsx";
export {
  AIRWALLEX_SDK_URL,
  createHostedController,
  hostedMethods,
} from "./hosted-controller.ts";
export type {
  HostedCheckoutOptions,
  HostedPanelPreparation,
  HostedRedirect,
} from "./hosted-controller.ts";
export type { PreContractBlockProps } from "./PreContractBlock.tsx";
// Spec 013 §14 A-founder-2026-10-25a (TASK-422): express checkout on step 3.
export {
  amountAfterShares,
  createExpressController,
  exactLineItems,
  expressClickOptions,
  expressElementOptions,
  expressElementsOptions,
  NEW_SLOT,
  OLD_SLOT,
  PRIVACY_LINK_SLOT,
  WALLET_SLOTS_ATTRIBUTE,
  expressSlots,
  payerOf,
  walletSlotsHint,
} from "./express-controller.ts";
// Spec 004 §14 A-orchestrator-2026-12-09o (TASK-573): step 3's one nonced pre-paint probe.
export { WalletProbe } from "./WalletProbe.tsx";
export type {
  ExpressAnswer,
  ExpressLineItem,
  ExpressMethodFlags,
  ExpressPayBody,
  ExpressPreparation,
  ExpressStripeLike,
} from "./express-controller.ts";
export { ExpressCheckoutPanel } from "./ExpressCheckoutPanel.tsx";
export type { ExpressCheckoutPanelProps } from "./ExpressCheckoutPanel.tsx";
export { CompactPreContractBlock } from "./PreContractBlock.tsx";
export type { CompactPreContractBlockProps } from "./PreContractBlock.tsx";
