/**
 * The email layout, its parts, the florist templates V1 to V5 and the founder's A1 and W (spec
 * 016 §5.3; TASK-332).
 *
 * Deliberately **not** re-exported by the module barrel: pages import the barrel (through the
 * `orders` outbox routes), and the email copy must reach no page (`src/modules/i18n/review-scope.ts`
 * counts it as email-only). The job worker, `src/jobs/handlers.ts`, imports this entry directly
 * and registers the templates.
 */
export {
  type Attributes,
  type Child,
  el,
  escapeHtml,
  fragment,
  type SafeHtml,
  text,
} from "./html";
export {
  type Block,
  type EmailAudience,
  type EmailDocumentInput,
  type EmailFrame,
  type Fact,
  type FooterLine,
  answerBy,
  attemptsTable,
  box,
  button,
  code,
  emailDocument,
  eyebrow,
  facts,
  heading,
  note,
  numeric,
  paragraph,
  pasteBlock,
  payoutRow,
  productName,
  strong,
} from "./layout";
export { EMAIL_COLOURS, EMAIL_FONTS, EMAIL_MEASURES } from "./theme";
export {
  type EmailTranslator,
  buyerFooterText,
  buyerFrame,
  emailTranslator,
  floristFooterText,
  floristFrame,
} from "./copy";
export {
  FLORIST_TEMPLATES,
  type FloristMessageFacts,
  FloristMessageFactsSchema,
  type FloristRenderContext,
  type FloristTemplate,
  floristDeadline,
  floristLanguageOf,
  renderFloristEmail,
  whatsappFloristText,
} from "./florist";
export { FloristFactsMissing, loadFloristMessageFacts } from "./facts";
export {
  registerFloristEmailTemplates,
  renderFloristNotification,
} from "./register";
export {
  type AlertOffer,
  type NoPartnerAlertFacts,
  NoPartnerAlertFactsSchema,
  type OpsCopy,
  type PrepaidPayoutFacts,
  PrepaidPayoutFactsSchema,
  type LineMissingFacts,
  LineMissingFactsSchema,
  type PayoutsReadyFacts,
  PayoutsReadyFactsSchema,
  type WhatsappCopyContext,
  loadLineMissingFacts,
  loadNoPartnerAlertFacts,
  loadPayoutsReadyFacts,
  loadPrepaidPayoutFacts,
  registerOpsEmailTemplates,
  renderLineMissing,
  renderContractReview,
  type ContractReviewFacts,
  ContractReviewFactsSchema,
  type ContractReviewState,
  CONTRACT_REVIEW_STATES,
  loadContractReviewFacts,
  parseContractReviewJobId,
  renderNoPartnerAlert,
  type DeliveryFailedAlertFacts,
  DeliveryFailedAlertFactsSchema,
  loadDeliveryFailedAlertFacts,
  renderDeliveryFailedAlert,
  renderPayoutsReady,
  renderPrepaidPayoutReady,
  renderWhatsappCopy,
} from "./ops";
// Spec 024 §5.2 (TASK-499): A2 and A3, the founder's capacity emails.
export {
  type CapacityCopy,
  type CapacityThresholdFacts,
  CapacityThresholdFactsSchema,
  parseCapacityJobId,
  registerCapacityEmailTemplates,
  renderCapacityThreshold,
  renderPeakReadiness,
} from "./capacity";
// Spec 018 §5.2 (TASK-339): T16, the tracking lookup's answer.
export {
  type RenderedTrackingLinkEmail,
  type TrackingLinkEmailInput,
  renderTrackingLinkEmail,
} from "./tracking-link";
export {
  type PlanCancelledEmailInput,
  type PlanConfirmedEmailInput,
  type PlanLinkEmailInput,
  type PlanMovedEmailInput,
  type RenderedPlanEmail,
  renderPlanCancelledEmail,
  renderPlanConfirmedEmail,
  renderPlanLinkEmail,
  renderPlanMovedEmail,
} from "./plan";
// Spec 030a §5.2 (TASK-365): the florist's payout statement, email and PDF.
export {
  type PayoutStatementView,
  PayoutStatementViewSchema,
  PayoutStatementMissing,
  STATEMENT_NAMESPACE,
  type StatementWords,
  loadPayoutStatementView,
  payoutStatementWords,
  registerPayoutStatementTemplate,
  renderPayoutStatementEmail,
  statementFilename,
} from "./payout-statement";
export {
  type StatementPdfOptions,
  renderPayoutStatementPdf,
} from "./payout-statement-pdf";
export { payoutStatementPdf } from "./statement-document";
// Spec 016 §5.2 (TASK-333): the buyer emails B1 to B6 and B8.
export {
  BUYER_TEMPLATES,
  type BuyerOrderFacts,
  BuyerOrderFactsSchema,
  type BuyerTemplate,
  type CancelledFacts,
  CancelledFactsSchema,
  type DeliveredFacts,
  DeliveredFactsSchema,
  type DocumentFacts,
  DocumentFactsSchema,
  PHOTO_CONTENT_ID,
  type PurchaseFacts,
  PurchaseFactsSchema,
  type RefundFacts,
  RefundFactsSchema,
  buyerStatusLabelKey,
  deliveryPhotoFilename,
  renderBeingMade,
  renderCancelled,
  renderCreditNote,
  renderDeliveredPhoto,
  renderOrderReceived,
  renderOutForDelivery,
  renderRefund,
} from "./buyer";
export {
  type BuyerFactSources,
  TermsPdfMissing,
  buyerLocaleOf,
  loadBuyerOrderFacts,
  loadCancelledFacts,
  loadDeliveredFacts,
  loadDocumentFacts,
  loadOrderReceived,
  loadPurchaseFacts,
  loadRefundFacts,
} from "./buyer-facts";
export {
  type B1Invoices,
  type B1Timing,
  type InvoiceSource,
  type StoredDocumentPdf,
  InvoicePending,
  b1InvoiceDecision,
  b1Invoices,
} from "./invoice-wait";
export {
  type InvoiceEmailDeps,
  type InvoiceEmailOutcome,
  B1NotSent,
  InvoicePdfNotStored,
  runInvoiceEmailJob,
} from "./invoice-email";
export {
  registerBuyerEmailTemplates,
  renderBuyerNotification,
} from "./buyer-register";
export { firstNameOf } from "./first-name";
// Spec 034's R1, the basket reminder (TASK-450); the job worker hands it to `sendBasketReminder`.
export {
  type BasketReminderEmailProps,
  BasketReminderEmailPropsSchema,
  type ReminderEmailLine,
  ReminderEmailLineSchema,
  type RenderedBasketReminderEmail,
  renderBasketReminderEmail,
  reminderDate,
} from "./basket-reminder";
// Spec 018 §14 C.7.4's T18, the occasion reminder (TASK-353); the `reminders.daily` job sends it.
export {
  type OccasionReminderEmailProps,
  OccasionReminderEmailPropsSchema,
  type RenderedOccasionReminderEmail,
  renderOccasionReminderEmail,
  reminderDayMonth,
} from "./occasion-reminder";
// Spec 018 §5.2's T15 and T17, the privacy emails (TASK-345); the privacy actions and jobs send them.
export {
  type RenderedPrivacyEmail,
  renderPrivacyExportReadyEmail,
  renderPrivacyVerifyEmail,
} from "./privacy";
// Spec 022a's B9, the review invitation (TASK-370); the worker registers it with the policy URL.
export {
  type ReviewInviteEmailProps,
  ReviewInviteEmailPropsSchema,
  type ReviewInviteSources,
  STAR_VALUES,
  TRUSTPILOT_SCRIPT_TYPE,
  type TrustpilotSnippet,
  optOutUrl,
  registerReviewInviteTemplate,
  renderReviewInvite,
  renderReviewInviteNotification,
  starUrl,
  trustpilotScript,
} from "./review-invite";
// Spec 004 §14 A-founder-2026-10-24a item 3's waitlist confirmation (TASK-395); the not-live
// page's server action sends it.
export {
  type RenderedWaitlistEmail,
  renderWaitlistConfirmEmail,
  type WaitlistConfirmEmailInput,
} from "./waitlist";

// Spec 018 §14 A-founder-2026-10-25a S.4's T19, the add-email link (TASK-416).
export {
  type AccountAddEmailInput,
  renderAccountAddEmail,
} from "./account-add-email";
