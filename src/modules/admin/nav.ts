/**
 * The admin navigation, by role (spec 012 §5.3; artboard `admin-home-desktop.dc.html`
 * "Permission"; TASK-217).
 *
 * Each entry names the permission that shows it, read from `ADMIN_PERMISSIONS`, and whether its
 * page exists yet. An entry whose page a later task builds (`orders` TASK-222, `applications` and
 * `partners` TASK-221, `flags` TASK-220, `audit` TASK-218) is **absent** until that task flips
 * `built`: a link to a page that does not exist is a dead link, and controls that cannot act are
 * absent, not disabled (spec 004 §14 A20).
 */
import { type AdminPermission, can } from "./permissions";

export interface AdminNavItem {
  readonly key:
    | "home"
    | "orders"
    | "risk"
    | "reviews"
    | "applications"
    | "businessEnquiries"
    | "subscriptions"
    | "partners"
    | "supply"
    | "payouts"
    | "discounts"
    | "referrals"
    | "finance"
    | "basketReminders"
    | "catalogue"
    | "media"
    | "translations"
    | "countries"
    | "coverage"
    | "blog"
    | "publish"
    | "alerts"
    | "feeds"
    | "search"
    | "flags"
    | "audit"
    | "users";
  readonly href: string;
  /** Any of these shows the entry; empty means every signed-in role. */
  readonly permissions: readonly AdminPermission[];
  readonly built: boolean;
}

export const ADMIN_NAV: readonly AdminNavItem[] = Object.freeze([
  { key: "home", href: "/admin", permissions: [], built: true },
  {
    key: "orders",
    href: "/admin/orders",
    permissions: ["orders.view"],
    built: true,
  },
  {
    // Spec 021 §5.3 (TASK-494): the risk review queue, for `risk.review` (admin, ops).
    key: "risk",
    href: "/admin/risk",
    permissions: ["risk.review"],
    built: true,
  },
  {
    // Spec 022a §5.3 (TASK-372): the reviews queue, for `reviews.moderate` (admin, ops).
    key: "reviews",
    href: "/admin/reviews",
    permissions: ["reviews.moderate"],
    built: true,
  },
  {
    key: "applications",
    href: "/admin/applications",
    permissions: ["application.manage"],
    built: true,
  },
  {
    // Spec 048 §2 "Admin" (TASK-479): the business enquiries, for `business.manage` (admin); the
    // shell adds the count of `new` ones to its label.
    key: "businessEnquiries",
    href: "/admin/business-enquiries",
    permissions: ["business.manage"],
    built: true,
  },
  {
    // Spec 049 §2 "Admin" (TASK-483): monthly flowers, after Business enquiries as drawn.
    key: "subscriptions",
    href: "/admin/subscriptions",
    permissions: ["subscriptions.manage"],
    built: true,
  },
  {
    key: "partners",
    href: "/admin/partners",
    permissions: ["partner.edit", "partner.payout"],
    built: true,
  },
  {
    // Spec 030b §14.2 B (TASK-443): the Supply matrix, after Florists, for `supply.view`.
    key: "supply",
    href: "/admin/supply",
    permissions: ["supply.view"],
    built: true,
  },
  {
    // Spec 030a §2.8 (TASK-367): the payouts pages, for `payouts.manage` (admin, finance).
    key: "payouts",
    href: "/admin/payouts",
    permissions: ["payouts.manage"],
    built: true,
  },
  {
    // Spec 047 §5.3 (TASK-446): the discount codes, for `discounts.read` (admin, finance).
    key: "discounts",
    href: "/admin/discounts",
    permissions: ["discounts.read"],
    built: true,
  },
  {
    // Spec 050 §2.7 (TASK-487): the referral programme, for `referrals.view` (admin only).
    key: "referrals",
    href: "/admin/referrals",
    permissions: ["referrals.view"],
    built: true,
  },
  {
    // Spec 030b §5.3 (TASK-440): the finance overview and order list, for `finance.view` (admin).
    key: "finance",
    href: "/admin/finance",
    permissions: ["finance.view"],
    built: true,
  },
  {
    // Spec 034 §14 item 4, §13 Q12 (TASK-452): "Basket emails", the admin role only (revenue
    // figures included), through `finance.view`, which only `admin` holds.
    key: "basketReminders",
    href: "/admin/basket-reminders",
    permissions: ["finance.view"],
    built: true,
  },
  // Spec 012b §2.5 (TASK-297): the product editor. Every role reads the list; editing is
  // `catalogue.edit`, prices `price.edit`.
  {
    key: "catalogue",
    href: "/admin/catalogue/products",
    permissions: ["catalogue.edit", "price.edit"],
    built: true,
  },
  // Spec 012b §2.7 (TASK-299): every photo, the upload and the review. Upload is `media.upload`,
  // review `media.review` (both admin and content).
  {
    key: "media",
    href: "/admin/media",
    permissions: ["media.upload", "media.review"],
    built: true,
  },
  // Spec 012b §2.9 (TASK-303): the translations queue, for `translation.attest` (every role;
  // `attest()` checks the reviewer's locale grant).
  {
    key: "translations",
    href: "/admin/translations",
    permissions: ["translation.attest"],
    built: true,
  },
  // Spec 012b §2.8 (TASK-300): every destination and its go-live check; any admin role reads
  // it, only `country.status` (admin) flips a status.
  {
    key: "countries",
    href: "/admin/countries",
    permissions: [],
    built: true,
  },
  // Spec 004 §14 A-founder-2026-10-24a item 12 (TASK-396): the product × country coverage
  // matrix, beside the countries, for `catalogue.read`.
  {
    key: "coverage",
    href: "/admin/coverage",
    permissions: ["catalogue.read"],
    built: true,
  },
  // Spec 044 §5.3 (TASK-323): the posts, for `blog.edit` (admin, content).
  {
    key: "blog",
    href: "/admin/blog",
    permissions: ["blog.edit"],
    built: true,
  },
  // Spec 012b §2.3 (TASK-295): structural changes go out here.
  {
    key: "publish",
    href: "/admin/publish",
    permissions: ["catalogue.publish"],
    built: true,
  },
  // Spec 046 §5.3 (TASK-455): the Google Merchant feeds, read only, for `feeds.view`. Its label
  // is `admin.feeds.navLabel`, not `admin.nav.feeds`: AC-23 allows no key outside `admin.feeds`.
  {
    key: "feeds",
    href: "/admin/feeds",
    permissions: ["feeds.view"],
    built: true,
  },
  // Spec 045 §2.10, §5.3 (TASK-408): what buyers search for, read only, for
  // `search.insights.view`. Its label is `admin.search.navLabel` (AC-25: `admin.search.*` keys).
  {
    key: "search",
    href: "/admin/search",
    permissions: ["search.insights.view"],
    built: true,
  },
  {
    // Spec 025 §5.3 (TASK-490): the alert log, for `alerts.view` (admin, ops), before Flags as
    // drawn; the shell adds the count of open P1 and P2 alerts to its label.
    key: "alerts",
    href: "/admin/alerts",
    permissions: ["alerts.view"],
    built: true,
  },
  {
    key: "flags",
    href: "/admin/flags",
    permissions: ["flags.toggle"],
    built: true,
  },
  {
    key: "audit",
    href: "/admin/audit",
    permissions: ["audit.read"],
    built: true,
  },
  {
    key: "users",
    href: "/admin/users",
    permissions: ["users.manage"],
    built: true,
  },
]);

/** The entries `roles` may see, in order, built pages only. */
export function adminNavFor(roles: readonly string[]): AdminNavItem[] {
  return ADMIN_NAV.filter(
    (item) =>
      item.built &&
      (item.permissions.length === 0 ||
        item.permissions.some((permission) => can(roles, permission))),
  );
}
