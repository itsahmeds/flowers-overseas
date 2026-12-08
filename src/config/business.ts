/**
 * The business enquiry's numbers and closed lists (spec 048 §2 "The enquiry form", §5.2, §13 Q2;
 * TASK-479).
 *
 * Volume bands and needs are the values the form posts and the table stores (the labels are
 * message keys); field limits, the per-instance rate limit (global on Railway's single replica,
 * ADR-0018), the body bound and the link rule are §2's. The reply-time sentence (§13 Q2) is not
 * here: it is absent until the founder approves it, and arrives with its message key.
 *
 * No database here (`pnpm check:no-db` scans `src/config`).
 *
 * @purpose The business enquiry's bands, needs, limits and link rule
 * @spec 048
 */

/** Yearly gift volume bands, as stored (`business_enquiry.volume_band`). */
export const BUSINESS_VOLUME_BANDS = [
  "1-10",
  "11-50",
  "51-200",
  "200+",
] as const;
export type BusinessVolumeBand = (typeof BUSINESS_VOLUME_BANDS)[number];

/** What the gifts are for, as stored (`business_enquiry.needs`). */
export const BUSINESS_NEEDS = [
  "employees",
  "clients",
  "team_occasions",
  "condolences",
  "events",
] as const;
export type BusinessNeed = (typeof BUSINESS_NEEDS)[number];

/** The destination answer for a country we do not deliver to. */
export const BUSINESS_OTHER_DESTINATION = "other";

export const BUSINESS_ENQUIRY = Object.freeze({
  /** Company and contact name, in graphemes. */
  nameMax: 120,
  emailMax: 254,
  /** Not normalised: the founder calls it as typed. */
  phonePattern: /^\+?[0-9 ()-]{7,20}$/u,
  /** "Anything else", in graphemes. */
  messageMax: 1000,
  /** A message with more URLs than this is stored as `spam` with reason `links`. */
  maxUrls: 2,
  /** Submissions per window, per running instance. */
  rateLimit: 20,
  rateWindowMs: 10 * 60 * 1000,
  /** The largest form body read (64 KB). */
  maxBodyBytes: 64 * 1024,
  /** Rows per admin list page. */
  adminPageSize: 50,
});

/** The cache tag the business page carries in every locale; the form flag dirties it. */
export const BUSINESS_CACHE_TAG = "business";
