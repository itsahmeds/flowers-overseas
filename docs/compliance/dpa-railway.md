# DPA record: Railway (spec 040 §8, AC-33)

This file records the data processing agreement with the processor that runs the application
origin. It is a record of what must be accepted and where, not the agreement itself. The executed
copy, once it exists, is saved next to it as `dpa-railway.pdf`.

| Field | Value |
|---|---|
| Processor | Railway Corporation (the contracting entity named on the DPA page below) |
| RoPA row | 2 |
| What it processes | Platform request metadata of `ropa.md` row 2: IP address, user agent, timestamp, HTTP method, path, status code, response time, the Railway deployment id. The application writes no personal data to its logs (`src/lib/logger.ts` redaction) |
| Where it runs | Compute in `europe-west4` (Amsterdam), `config/railway.json`. Railway's console and log storage are operated from the US (spec 040 §8) |
| Instrument | Railway "Data Processing Addendum", published at `https://railway.com/legal/dpa`, supplementing Railway's Terms of Service |
| Status | **Not filed**. No executed copy is in this directory. Production has served `flowersoverseas.com` from Railway since the cutover, so this record is overdue against spec 040 §8 ("before the production cutover, not after") |
| Account | The `flowers-overseas` project sits in **Grovant's workspace** on Railway (2026-09-16 ruling); the founder is an Admin of that workspace, not its owner |

## How acceptance works, as the published page describes it (read 2026-12-10)

The page says the DPA is **not** accepted by agreeing to the Terms of Service. The customer fills
in the requested details and submits the DocuSign form linked from the DPA's section 14, and the
DPA becomes binding when Railway executes it. The page names the EU-US Data Privacy Framework
where the recipient is certified and, where it does not apply, the EU Standard Contractual Clauses
(Commission Decision 2021/914), the UK Addendum and a Swiss variant.

This is a summary of a page that can change, not a legal reading. Read the page again on the day
you sign.

## What the founder does

1. Open `https://railway.com/legal/dpa` and follow its section 14 DocuSign link.
2. Fill in the customer details the form asks for. Which customer that is, is the open question
   below: do not sign until it is answered.
3. When Railway's executed copy arrives by email, save it as `docs/compliance/dpa-railway.pdf`.
4. In this file, change **Status** to `**Filed** <date>, executed copy dpa-railway.pdf`. In
   `ropa.md`, change the Railway Corporation (row 2) line of "DPAs still to be filed" the same way.
   `tests/unit/hosting-compliance-docs.test.ts` fails until the PDF, this file and the RoPA agree.

## Open: who is the customer

- ⚖️ Lawyer: the Railway workspace is **Grovant's**, and the controller is Flowers Overseas LLC
  (`ropa.md`, Controller). Whether the DPA must be signed by the workspace's account holder, by the
  LLC, or by both, and whether a DPA signed for Grovant's workspace covers the LLC's processing, is
  on the lawyer list. It belongs with spec 041 §14 A-founder-2026-10-23 clause 7d (whether terms
  accepted before the LLC existed bind it).
- Nothing in this repository states that the transfer is lawful or that this DPA is sufficient.
  That is the lawyer's to say.
