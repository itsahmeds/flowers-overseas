/** Public barrel for `checkout` (the checkout: mode, steps, schemas, address forms, phones). Owned by: spec 010. */

/**
 * Checkout's import path (spec 010; TASK-200).
 *
 * TASK-200 ships the database-free core: the one decision of what a checkout may do
 * (`checkoutMode`, `legalReadiness`, `checkoutEntryFor`), the boundary schemas of the start route
 * and the three steps, the recipient form model, phone parsing and the checkout's one currency.
 * TASK-203 adds drafts (`draft.ts`), the `fo_checkout` cookie, pricing over the quote
 * (`pricing.ts`), the start route's contract (`start.ts`) and the step actions (`steps.ts`,
 * `actions.ts`); TASK-205 adds placement (`place.ts`) and the payment-step seam (`payment-step.ts`).
 *
 * `CHECKOUT_FLAG_KEYS` and `stripeKeyKind()` are deliberately **not** exported (spec 010 AC-1,
 * `/break 201` hole 1): they are the inputs of the mode decision, and a file that could import
 * them could decide a mode outside `mode.ts`. TASK-203 wires the flag and key reads inside
 * `mode.ts`; `tests/unit/checkout-mode.test.ts` fails on any other file that names them.
 */
export {
  CheckoutModeInputsSchema,
  PHASE_0_LEGAL_SOURCES,
  addressFormatKinds,
  checkoutEntries,
  checkoutEntryFor,
  checkoutMode,
  checkoutModes,
  legalDocumentKinds,
  legalReadiness,
  legalReadinessReport,
  legalReadinessTerms,
  legalRegimeFor,
  legalRegimes,
  stripeKeyKinds,
  type AddressFormatKind,
  type CheckoutDeployment,
  type CheckoutEntry,
  type CheckoutMode,
  type CheckoutModeInputs,
  type LegalDocumentKind,
  type LegalDocumentStatus,
  type LegalReadinessSources,
  type LegalReadinessTerm,
  type LegalRegime,
  type StripeKeyKind,
} from "./mode";
export {
  BuyerStepSchema,
  CHECKOUT_ERROR_KEYS,
  CardStepSchema,
  CheckoutStartSchema,
  LinePositionSchema,
  PHONE_NON_LOCAL_KEY,
  RecipientStepSchema,
  ReviewStepSchema,
  type BuyerStep,
  type CheckoutStart,
  type RecipientStep,
  type ReviewStep,
} from "./schemas";
export {
  addressFormModel,
  type AddressFieldModel,
  type AddressFormModel,
  type AddressFormStatus,
  type AddressInputMode,
} from "./address";
export {
  parseBuyerPhone,
  parseRecipientPhone,
  callingCodeOf,
  internationalPhone,
  residenceCountryCodes,
  phoneRejections,
  type ParsedPhone,
  type PhoneRejection,
  type PhoneResult,
} from "./phone";
export { checkoutCurrency } from "./currency";

// TASK-203: drafts, the start route, the step actions, quote issue and verification; TASK-348:
// the basket (lines, append, remove, the line actions, `fo_basket`, the re-derivation).
export {
  type CheckoutFlagReader,
  type CheckoutModeRequest,
  currentCheckoutMode,
} from "./mode";
export {
  BASKET_COOKIE_ATTRIBUTES,
  BASKET_COOKIE_NAME,
  BASKET_COOKIE_VALUE_PATTERN,
  CHECKOUT_COOKIE_ATTRIBUTES,
  CHECKOUT_COOKIE_MAX_AGE_SECONDS,
  CHECKOUT_COOKIE_NAME,
  basketCookieHeader,
  checkoutCookieHeader,
  draftTokenFromCookieHeader,
  draftTokenHash,
  isDraftToken,
} from "./cookie";
export {
  CreateDraftInputSchema,
  DraftBuyerSchema,
  DraftCardSchema,
  DraftPatchSchema,
  DraftRecipientSchema,
  LinePatchSchema,
  NewLineSchema,
  appendLine,
  clearPendingNotice,
  createDraft,
  draftExpiryAt,
  draftModes,
  expireDrafts,
  loadDraft,
  loadDraftForUpdate,
  markDraftPlaced,
  pendingNotices,
  removeLine,
  saveDraft,
  saveLine,
  withDraftConnection,
  type AppendResult,
  type BasketLine,
  type CreateDraftInput,
  type Draft,
  type DraftPlan,
  type DraftBuyer,
  type DraftCard,
  type DraftConnection,
  type DraftLookup,
  type DraftMode,
  type DraftPatch,
  type DraftRecipient,
  type LinePatch,
  type LineStepsCompleted,
  type NewLine,
  type PendingNotice,
} from "./draft";
export {
  ADDON_TIER_PREFIX,
  BasketCurrencyUnavailable,
  deriveLineQuote,
  deriveQuote,
  linePriceChange,
  lineTotals,
  pricingLocalesFor,
  selectionOf,
  verifyLineQuote,
  type DraftLine,
  type DraftTotals,
  type LineSelection,
  type NoticeAmount,
  type PriceNotice,
  type QuoteCheck,
  type QuoteSelection,
  type DateSurchargePart,
} from "./pricing";
export { bouquetRows, splitDateSurcharge } from "./surcharge-line";
export {
  assessBasket,
  assessLine,
  unavailableReasons,
  type AssessOptions,
  type AssessedLine,
  type BasketAssessment,
  type LineAvailability,
  type UnavailableReason,
} from "./basket";
export {
  lineDateStatus,
  nextDeliveryDate,
  stepOneDate,
  type LineDateStatus,
} from "./dates";
export {
  CHECKOUT_START_PATH,
  startFields,
  isSameOrigin,
  methodNotAllowed as checkoutMethodNotAllowed,
  startCheckout,
  type StartDependencies,
} from "./start";
export {
  SelectionUpdateSchema,
  UpdateLineSchema,
  UseNextDateSchema,
  basketPath,
  firstIncompleteScreen,
  formValues,
  runBuyerStep,
  runCardStep,
  runRecipientStep,
  runSignOutFromCheckout,
  runUseSavedRecipient,
  runRemoveLine,
  runUpdateLine,
  runUpdateSelection,
  runUseNextDate,
  stepPath,
  type FieldIssue,
  type SelectionUpdate,
  type StepContext,
  type StepOutcome,
  type StepState,
} from "./steps";
export {
  applyDiscountAction,
  keepCreditAction,
  removeBasketOfferAction,
  payAction,
  payExpressAction,
  paymentDeclinedAction,
  removeDiscountAction,
  placeOrderAction,
  removeLineAction,
  saveBuyerStep,
  saveCardStep,
  saveRecipientStep,
  updateLineAction,
  updateSelection,
  useNextDateAction,
  applySavedRecipientAction,
  clearCheckoutDetailsAction,
} from "./actions";
// Spec 010 §14 A-founder-2026-10-22b, A-founder-2026-10-25a item 3 (TASK-419, TASK-420): accounts
// at checkout. The route group registers the buyer session's reader; the module reads no cookie.
export {
  type AccountScreen,
  type CheckoutAccess,
  type CheckoutProfile,
  type CheckoutProvider,
  type DetailsAccount,
  type SavedRecipientChoice,
  CHECKOUT_PROVIDERS,
  NO_CHECKOUT_ACCESS,
  accountScreen,
  checkoutAccess,
  registerCheckoutAccess,
  savedRecipientValues,
  signedInFor,
} from "./account";
// The basket page's view model (spec 010 §14 A-founder-2026-10-22 item 6; TASK-349).
export {
  type BasketPage,
  type BasketPageLine,
  type GoneReason,
  type LoadBasketPageInput,
  goneReason,
  loadBasketPage,
} from "./basket-page";

// TASK-205: placement and the payment seam.
export {
  PLACE_WARN_MS,
  PlaceOrderFormSchema,
  placeBasket,
  placementRefusals,
  runPlaceOrder,
  optionalText,
  recipientAddressLines,
  type PlaceContext,
  type PlaceOutcome,
  type PlacementRefusal,
} from "./place";
// Spec 013 (TASK-262): step 3's pay and decline runners and the return route's target.
export {
  PAYMENT_RETURN_HEADERS,
  paymentReturnLocation,
  runPay,
  runPaymentDeclined,
  unpaidPurchase,
  type DeclineOutcome,
  type PayOutcome,
  type UnpaidPurchase,
} from "./pay";
// Spec 013 §14 A-founder-2026-10-25a (TASK-421): express checkout on step 3, server side.
export {
  EXPRESS_FLAG_KEY,
  EXPRESS_METHOD_FLAGS,
  ExpressPayInputSchema,
  expressBuyer,
  expressMethods,
  expressRefusals,
  residenceDefault as expressResidenceDefault,
  runPayExpress,
  walletFlags,
  type ExpressContext,
  type ExpressFlagReader,
  type ExpressMethods,
  type ExpressPayInput,
  type ExpressPayOutcome,
  type ExpressRefusal,
} from "./express";
export {
  demoPaymentStep,
  paymentStepFor,
  registerPaymentStep,
  type CheckoutPaymentStep,
  type ConfirmOptions,
  type ConfirmOutcome,
  type HostedPreparation,
  PaymentProcessorSchema,
  type PaymentProcessor,
  processorOfPreparation,
  type StripePreparation,
  type PaymentPreparation,
  type PaymentPrepareInput,
  type PaymentStepContext,
  type PrepareOutcome,
  type SyncOutcome,
} from "./payment-step";

// Spec 049 (TASK-482): a monthly-flowers draft on this checkout, and when a plan may be sold.
export {
  planCalendar,
  planCheckoutHandler,
  planFirstDateStatus,
  planPriceFor,
  planReview,
  registerPlanCheckout,
  type PlanCalendarDay,
  type PlanCheckout,
  type PlanPlaceOutcome,
  type PlanReview,
} from "./plan";
export {
  PHASE_0_PLAN_SOURCES,
  currentPlanCheckoutMode,
  planCheckoutMode,
  planReadiness,
  planReadinessReport,
  type PlanReadinessSources,
} from "./plan-mode";

// TASK-204: what `/{locale}/checkout` draws.
export {
  checkoutScreen,
  closedEntryScreen,
  selectScreen,
  type CalendarDay,
  type CheckoutScreen,
  type ClosedScreen,
  type DateTotals,
  type DateVariant,
  type OfferedAddon,
  type ScreenLine,
  type ScreenRequest,
  type StepScreen,
} from "./screen";

// TASK-206: the confirmation the cookie leads to.
export {
  chosenAddonNameKeys,
  confirmationFor,
  type Confirmation,
  type ConfirmedDelivery,
} from "./confirmation";

// TASK-204: a refused post's one-hop echo (the JavaScript-off path).
export {
  CHECKOUT_ECHO_COOKIE_NAME,
  CHECKOUT_ECHO_MAX_AGE_SECONDS,
  CheckoutEchoSchema,
  DiscountEchoSchema,
  type DiscountEcho,
  type ReductionsChangedEcho,
  type CheckoutEchoInput,
  type CheckoutEchoState,
  checkoutEchoCookieAttributes,
  closedEchoCookieHeader,
  type ClosedEcho,
  decodeCheckoutEcho,
  decodeClosedEcho,
  encodeCheckoutEcho,
} from "./echo";
// Spec 047 (TASK-447): discount codes at checkout.
export {
  DISCOUNT_FLAG_KEY,
  discountCodesOn,
  runApplyDiscount,
  runRemoveDiscount,
  type AppliedDiscount,
  type DiscountContext,
  type DiscountFlagReader,
  type DiscountNotice,
  type DiscountOutcome,
  type DiscountRefusal,
  type DraftDiscount,
} from "./discount";
export { saveDraftDiscount } from "./draft";

// Spec 034's basket reminder (TASK-449..452): eligibility, the step 3 box's gate, the scan, the
// send and the link tokens.
export * from "./reminders";
