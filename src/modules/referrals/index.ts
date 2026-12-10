/** Public barrel for `referrals` (spec 050: the programme, codes, the store credit ledger, the friend's offer and credit at checkout, the outbox consumer). Owned by: spec 050. */

/**
 * Spec 050 §5.2 (TASK-484, TASK-485): the only import path into the referrals module. Server
 * only. It sends nothing to anyone (no mailer import, AC-8) and changes no order: no
 * `transition`, no `appendEvent`, no order column (ADR-0009, AC-25).
 */
export {
  AdminDisableCodeSchema,
  type AdminReferralResult,
  AdminVoidReferralSchema,
  adminDisableCode,
  adminVoidReferral,
  REFERRAL_LIST_LIMIT,
  REFERRAL_STATUSES,
  type ReferralCurrencyMetrics,
  referralFinance,
  type ReferralFinanceFigures,
  type ReferralListItem,
  referralList,
  referralMetrics,
  type ReferralStatus,
  type ReferralsRange,
  ReferralsRangeSchema,
} from "./admin";
export {
  inviteLanding,
  type LandingDeps,
  landingCookies,
  landingHeaders,
} from "./landing";
export {
  CreditChangedError,
  type CreditLot,
  expireCredit,
  grantCredit,
  redeemCredit,
  releasePurchaseCredit,
  restoreOrderCredit,
  revokeRemaining,
  usableLots,
} from "./ledger";
export {
  applyReferralEvent,
  cardFingerprintHmac,
  endReferral,
  onCustomerErased,
  type ReferralAlert,
  type ReferralEndReason,
  referralsOutboxHandler,
  type ReferralsOutboxDeps,
} from "./referrals";
export {
  addMonthsUtc,
  creditApplicable,
  creditExpiry,
  emailMatchKey,
  friendEligibility,
  generateReferralCode,
  normaliseReferralCode,
  qualifies,
} from "./rules";
export {
  CREDIT_SHARE_TOO_HIGH,
  creditShareTooHigh,
  NO_SETTING_ROW,
  type ReadinessGap,
  type ReadinessSources,
  ReferralProgrammeSaveSchema,
  ReferralSettingsSaveSchema,
  referralSwitchReadiness,
  type SaveResult,
  referralSettingsView,
  type ReferralSettingsView,
  type ReferralSettingView,
  referralTermsPublished,
  saveReferralProgramme,
  saveReferralSettings,
  type SwitchReadiness,
} from "./settings";
export {
  type CommitInput,
  type CreditOffer,
  commitReferralReductions,
  type FriendOffer,
  orderTotals,
  type RecipientKey,
  type ReductionLine,
  ReferralChangedError,
  type ReferralQuote,
  type ReferralQuoteInput,
  quoteReferralReductions,
} from "./sources";
export {
  accountShareOffer,
  balancesOf,
  type BasketOffer,
  basketOffer,
  basketOfferOf,
  type CreditBalance,
  type CreditGrantView,
  type CreditSummary,
  creditSummary,
  type GrantState,
  grantState,
  invitePath,
  landingCode,
  type OfferMoney,
  orderShareOffer,
  referralsProgrammeOn,
  type ShareOffer,
  shareOffer,
} from "./surfaces";
export {
  codeById,
  ensureReferralCode,
  loadProgramme,
  loadSetting,
  ReferralCodeExhaustedError,
  type ReferralCodeRow,
  type ReferralProgramme,
  type ReferralSetting,
  resolveReferralCode,
} from "./store";
export { type ReferralTermsFigures, referralTermsAmounts } from "./terms";
