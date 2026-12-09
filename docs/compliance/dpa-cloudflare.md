# DPA record: Cloudflare (spec 040 §8, AC-33)

This file records the data processing agreement with the processor in front of the site, which
also stores the R2 buckets (ADR-0015). It is a record of what must be accepted and where, not the
agreement itself. The executed copy, once it exists, is saved next to it as `dpa-cloudflare.pdf`.

| Field | Value |
|---|---|
| Processor | Cloudflare, Inc. (the Cloudflare party and data importer named in the DPA) |
| RoPA row | 2 |
| Also covers | RoPA row 7 (R2 object storage): one acceptance covers both rows, as the RoPA's "DPAs still to be filed" table already says |
| What it processes | Row 2: every request to `flowersoverseas.com`, `www.` and `staging.` passes through its proxy (DNS, TLS, CDN cache, WAF, rate limit); request metadata incl. IP address, user agent, path and the `cf-ray` id. Row 7: the objects in the R2 buckets |
| What it caches | Public HTML and assets only. No cached response may carry a cookie or vary by request, and no personal data appears in a URL (spec 040 §5.4, §8) |
| Instrument | "Cloudflare Data Processing Addendum", published at `https://www.cloudflare.com/cloudflare-customer-dpa/`, forming part of the main Cloudflare agreement |
| Status | **Not filed**. No executed copy is in this directory. The proxy has carried production traffic since the cutover, so this record is overdue against spec 040 §8 ("before the production cutover, not after") |
| Account | The Cloudflare account that holds the `flowersoverseas.com` zone and the R2 buckets |

## What the published page says (read 2026-12-10)

The DPA takes effect from the date the customer signed it or the parties otherwise agreed to it,
and whoever accepts must have authority to bind the customer. The page does not say whether a
self-serve (free plan) account has accepted it through the subscription terms or needs a separate
step. It names the EU Standard Contractual Clauses (Commission Decision 2021/914; Module Two where
the customer is a controller), the UK International Data Transfer Addendum, a Swiss variant, and
the EU-US Data Privacy Framework with its UK and Swiss extensions.

This is a summary of a page that can change, not a legal reading. Read the page again on the day
you accept.

## What the founder does

1. In the Cloudflare dashboard, look for a data processing or privacy agreement under the
   account's settings (Cloudflare names this screen differently from time to time). If one is
   offered there, accept it there. If none is, follow the instructions on the DPA page above to
   execute it.
2. Save the executed or accepted copy as `docs/compliance/dpa-cloudflare.pdf`. A screenshot of a
   dashboard acceptance with its date, saved as PDF, is the record if no document is issued.
3. In this file, change **Status** to `**Filed** <date>, executed copy dpa-cloudflare.pdf`. In
   `ropa.md`, change the Cloudflare, Inc. (row 2, the proxy) line of "DPAs still to be filed" the
   same way, and the row 7 line with it.
   `tests/unit/hosting-compliance-docs.test.ts` fails until the PDF, this file and the RoPA agree.

## Open

- ⚖️ Lawyer: whether an acceptance made before Flowers Overseas LLC existed binds the LLC, or has
  to be made again in its name (spec 041 §14 A-founder-2026-10-23 clause 7d), and whether the
  account holder is the right customer to sign.
- Nothing in this repository states that the transfer is lawful or that this DPA is sufficient.
  That is the lawyer's to say.
