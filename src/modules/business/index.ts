/**
 * Public barrel for `business`: the business gifting page's enquiry form, its write, the founder
 * alert, the admin reads and status moves, and the page's components (spec 048; TASK-479,
 * TASK-480).
 *
 * Owned by: spec 048.
 *
 * @spec 048
 */
export {
  type AdminBusinessEnquiry,
  type AdminBusinessEnquiryListItem,
  AdminBusinessEnquiryListItemSchema,
  BUSINESS_ADMIN_ACTIONS,
  type BusinessAdminRunner,
  type BusinessEnquiryFilter,
  BusinessEnquiryFilterSchema,
  type BusinessEnquiryPage,
  type StatusMoveResult,
  countNewBusinessEnquiries,
  getBusinessEnquiry,
  isLegalMove,
  listBusinessEnquiries,
  needsReason,
  nextStatuses,
  setBusinessEnquiryStatus,
} from "./admin.ts";
export {
  businessEnquiryAlertFor,
  enquiryAdminUrl,
  mailerBusinessEnquiryAlert,
  renderBusinessEnquiryAlert,
} from "./alert.ts";
export { businessFormOpen } from "./flag.ts";
export {
  BUSINESS_FIELDS,
  type BusinessEnquiryInput,
  type BusinessEnquiryStatus,
  BusinessEnquiryStatusSchema,
  type BusinessEntries,
  type BusinessErrorCode,
  type BusinessField,
  businessEnquiryInputSchema,
  businessEntries,
  businessFieldErrors,
  earliestFirstDate,
  keptAnswers,
  urlCount,
} from "./schemas.ts";
export {
  dbBusinessEnquirySink,
  enquiryRow,
  type PublicRunner,
} from "./sink.ts";
export {
  type BusinessFormState,
  INITIAL_BUSINESS_STATE,
  refusedState,
} from "./state.ts";
export {
  BUSINESS_SIGNALS,
  type BusinessEnquiry,
  type BusinessEnquiryAlert,
  type BusinessEnquirySink,
  type SubmitBusinessDeps,
  type SubmitBusinessOutcome,
  submitBusinessEnquiry,
} from "./submit.ts";
export {
  BusinessPage,
  type LocaleBoundBusinessAction,
} from "./ui/BusinessPage.tsx";
export { BusinessSentPage } from "./ui/BusinessSentPage.tsx";
export { type BusinessSentRoute, businessSentRoute } from "./ui/sent-route.tsx";
export {
  type BusinessFormOptions,
  type DestinationLink,
  businessFormOptions,
  businessNoticeVersion,
  companyCountryCodes,
  liveDestinationLinks,
} from "./view.ts";
