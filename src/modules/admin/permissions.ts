/**
 * The admin permission matrix, `ADMIN_PERMISSIONS` (spec 012 §2.2, §5.2, AC-4; TASK-217).
 *
 * One constant, read by the guard (`requirePermission`), the navigation and the tests. v0's rows
 * only: spec 012b adds its rows (§15.8), and spec 020a's four order actions (§2.1, §13 Q2, AC-1)
 * replace the single `orders.transition` spec 012 §5.2 anticipated: money moves (cancel, refund)
 * are admin only; reroute and resend also `ops`, so a helper can save an order without refunding
 * it. A cell is allowed only where the spec marks it; there is no implicit "admin can do
 * everything".
 */
import type { adminRoles } from "../../../db/schema/auth";

export type AdminRole = (typeof adminRoles)[number];

export const adminPermissions = [
  "users.manage",
  "audit.read",
  "flags.toggle",
  "partner.edit",
  "partner.status",
  "application.manage",
  "partner.payout",
  // spec 030a §5.2 (TASK-363): every payouts command but `savePayoutTerms` (`partner.payout`).
  "payouts.manage",
  "orders.view",
  "orders.view_pii",
  "orders.reroute",
  "orders.cancel",
  "orders.refund",
  "orders.resend",
  // spec 012b §5.2 (TASK-293): the two rows the review ledger reads.
  "translation.attest",
  "media.review",
  // spec 047 §5.2 (TASK-446): the discount codes pages and their three actions.
  "discounts.read",
  "discounts.write",
  // spec 030b §5.2 (TASK-440): money figures and their export (admin only), and the florist
  // relationship record (admin and ops), which TASK-441's tabs read.
  "finance.view",
  "finance.export",
  "partner.crm.view",
  "partner.crm.write",
  // spec 030b §14.4 (TASK-442): the florist contract register, admin only (§13 Q15).
  "partner.contract.view",
  "partner.contract.write",
  // spec 030b §14.4 (TASK-443): the Supply page (admin and ops; prices need `finance.view`).
  "supply.view",
  // spec 021 §5.2 "Permissions" (TASK-494): the review queue, the blocklist, the evidence pack.
  "risk.review",
  "risk.blocklist",
  "risk.evidence",
  // spec 012b §5.2 (TASK-295): Publish, the rebuild of the tracked branch head.
  "catalogue.publish",
  // spec 022a §2 "Moderation" (TASK-372): the reviews queue, a review, and the four actions.
  "reviews.moderate",
  // spec 012b §5.2 (TASK-297, TASK-298): the product editor, its supplier florist, its prices.
  "catalogue.edit",
  "catalogue.supplier",
  "price.edit",
  // spec 012b §5.2 (TASK-300): the go-live flip and the two go-live fiscal fields.
  "country.status",
  // spec 012b §5.2 slice B (TASK-305): operations and corridor flags.
  "country.edit",
  // spec 012b §5.2 (TASK-299): the photo upload.
  "media.upload",
  // spec 004 §14 A-founder-2026-10-24a item 12 (TASK-396): the coverage matrix.
  "catalogue.read",
  // spec 044 §5.2 (TASK-323): posts, publishing, unpublishing, authors.
  "blog.edit",
  "blog.publish",
  "blog.unpublish",
  "blog.authors",
  // spec 024 §5.1 amendment 7 (TASK-496): the country calendar and florist capacity.
  "calendar.edit",
  "capacity.edit",
  // spec 048 §2 "Admin" (TASK-479): the business enquiries, their contact data and status moves.
  "business.manage",
  // spec 050 §5.2 "Permissions" (TASK-484): the referrals page, and its settings and actions.
  "referrals.view",
  "referrals.manage",
  // spec 049 §2 "Admin" (TASK-483): monthly-flowers plans, their dates and cancellations.
  "subscriptions.manage",
  // spec 025 §5.2 (TASK-490): the alert log, acting on an alert, and its quiet-hours settings.
  "alerts.view",
  "alerts.act",
  "alerts.settings",
  // spec 046 §5.2 "Permissions" (TASK-455): the two read-only Google feed pages.
  "feeds.view",
  // spec 045 §2.10, §5.2 (TASK-408): the read-only search insights page.
  "search.insights.view",
] as const;
export type AdminPermission = (typeof adminPermissions)[number];

export const ADMIN_PERMISSIONS: Readonly<
  Record<AdminPermission, readonly AdminRole[]>
> = Object.freeze({
  "users.manage": ["admin"],
  "audit.read": ["admin"],
  // High-risk flags are admin-only too (spec 012 §2.4); the flags page checks the risk level.
  "flags.toggle": ["admin"],
  "partner.edit": ["admin", "ops"],
  "partner.status": ["admin", "ops"],
  "application.manage": ["admin", "ops"],
  "partner.payout": ["admin", "finance"],
  "payouts.manage": ["admin", "finance"],
  "orders.view": ["admin", "ops", "finance"],
  "orders.view_pii": ["admin", "ops"],
  "orders.reroute": ["admin", "ops"],
  "orders.cancel": ["admin"],
  "orders.refund": ["admin"],
  "orders.resend": ["admin", "ops"],
  // spec 012b §5.2: any admin may attest copy, but only in a locale `reviewer_locale` grants them
  // (`attest()` checks the grant); photos need `media.review`.
  "translation.attest": ["admin", "ops", "finance", "content"],
  "media.review": ["admin", "content"],
  // spec 047 §13 Q12: `admin` creates and edits; `admin` and `finance` read.
  "discounts.read": ["admin", "finance"],
  "discounts.write": ["admin"],
  // spec 030b §5.2, §13 Q1 and Q2: money is admin only; ops read and write the relationship.
  "finance.view": ["admin"],
  "finance.export": ["admin"],
  "partner.crm.view": ["admin", "ops"],
  "partner.crm.write": ["admin", "ops"],
  // spec 030b §13 Q15: who sees and uploads contracts? Admin only.
  "partner.contract.view": ["admin"],
  "partner.contract.write": ["admin"],
  // spec 030b §13 Q24: who sees the Supply page? Admin with money, ops without.
  "supply.view": ["admin", "ops"],
  // spec 021 §5.2: ops may approve or cancel a held order; blocking and evidence are admin only.
  "risk.review": ["admin", "ops"],
  "risk.blocklist": ["admin"],
  "risk.evidence": ["admin"],
  "catalogue.publish": ["admin", "content"],
  // spec 022a §2: moderation is admin and ops; the order link inside it still needs `orders.view`.
  "reviews.moderate": ["admin", "ops"],
  // spec 012b §5.2: products, sizes, copy (admin, content); the supplier florist and its payout
  // (admin, finance; also `partner.payout`); prices (admin, finance).
  "catalogue.edit": ["admin", "content"],
  "catalogue.supplier": ["admin", "finance"],
  "price.edit": ["admin", "finance"],
  // spec 012b §5.2: the go-live flip is admin only.
  "country.status": ["admin"],
  // spec 012b §5.2: country operations and corridor flags (slice B), admin and ops.
  "country.edit": ["admin", "ops"],
  // spec 012b §5.2: photos are uploaded by admin and content, like they are reviewed.
  "media.upload": ["admin", "content"],
  // spec 004 §14 A-founder-2026-10-24a item 12: the people who run the catalogue and the florists;
  // no personal data on the page, and no money.
  "catalogue.read": ["admin", "ops", "content"],
  // spec 044 §5.2: writing and publishing are admin and content; taking a post down and the
  // authors are admin only. Approval is `translation.attest` in the user's reviewer locales.
  "blog.edit": ["admin", "content"],
  "blog.publish": ["admin", "content"],
  "blog.unpublish": ["admin"],
  "blog.authors": ["admin"],
  // spec 024 §5.1 amendment 7: peak and closed days, and florist capacity, admin and ops.
  "calendar.edit": ["admin", "ops"],
  "capacity.edit": ["admin", "ops"],
  // spec 048 §5.2: `setBusinessEnquiryStatus` is admin only (`requireAdmin()`), and so is the page.
  "business.manage": ["admin"],
  // spec 050 §5.2 "Permissions" (TASK-484, AC-3): admin only.
  "referrals.view": ["admin"],
  "referrals.manage": ["admin"],
  // spec 049 AC-24: "requires an admin session"; cancelling refunds money, so admin only.
  "subscriptions.manage": ["admin"],
  // spec 025 §5.2: the log and its two actions are admin and ops; the quiet hours are admin only.
  "alerts.view": ["admin", "ops"],
  "alerts.act": ["admin", "ops"],
  "alerts.settings": ["admin"],
  // spec 046 §5.2 "Permissions": admin, content and ops read the feeds; finance does not.
  "feeds.view": ["admin", "ops", "content"],
  // spec 045 §2.10: admin, ops and content read the search insights; finance does not.
  "search.insights.view": ["admin", "ops", "content"],
});

/** Whether any of `roles` holds `permission`. An unknown permission is refused. */
export function can(
  roles: readonly string[],
  permission: AdminPermission,
): boolean {
  const allowed: readonly string[] | undefined = Object.hasOwn(
    ADMIN_PERMISSIONS,
    permission,
  )
    ? ADMIN_PERMISSIONS[permission]
    : undefined;
  return allowed !== undefined && roles.some((role) => allowed.includes(role));
}
