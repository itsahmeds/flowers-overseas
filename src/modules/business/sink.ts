/**
 * The enquiry's write (spec 048 §2 "The write", §5.1; AC-8, AC-17; TASK-479).
 *
 * `dbBusinessEnquirySink` inserts one `business_enquiry` row under `withDbContext({ role:
 * "public" })`, the role the migration lets insert and nothing else. No `RETURNING`: the public
 * role has no `SELECT`, so the row's id is chosen here and handed back for the founder alert's
 * admin link.
 */
import { randomUUID } from "node:crypto";

import type { DbTransaction } from "@/lib/db";

import { businessEnquiry } from "../../../db/schema/business";

import type { BusinessEnquiry, BusinessEnquirySink } from "./submit.ts";

/** Runs `fn` in one public-role transaction. */
export type PublicRunner = <T>(
  fn: (db: DbTransaction) => Promise<T>,
) => Promise<T>;

export const publicRunner: PublicRunner = async (fn) => {
  const { withDbContext } = await import("@/lib/db");
  return withDbContext(
    { role: "public", partnerIds: [], requestId: randomUUID() },
    fn,
  );
};

/** The row's columns for one enquiry. */
export function enquiryRow(id: string, enquiry: BusinessEnquiry) {
  return {
    id,
    localeCode: enquiry.locale,
    companyName: enquiry.companyName,
    contactName: enquiry.contactName,
    email: enquiry.email,
    phone: enquiry.phone ?? null,
    companyCountry: enquiry.companyCountry,
    destinationCountries: enquiry.destinations,
    volumeBand: enquiry.volumeBand,
    needs: enquiry.needs,
    firstDate: enquiry.firstDate ?? null,
    message: enquiry.message ?? null,
    status: enquiry.status,
    statusReason: enquiry.statusReason,
    privacyNoticeVersion: enquiry.privacyNoticeVersion,
  };
}

export function dbBusinessEnquirySink(
  run: PublicRunner = publicRunner,
): BusinessEnquirySink {
  return {
    async accept(enquiry) {
      const id = randomUUID();
      await run(async (db) => {
        await db.insert(businessEnquiry).values(enquiryRow(id, enquiry));
      });
      return id;
    },
  };
}
