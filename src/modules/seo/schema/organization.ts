/**
 * `Organization`, carrying only the facts `src/config/company.ts` actually holds (spec 007 §2
 * "Schema", §5.2 L65, AC-15; spec 041 §14 A-founder-2026-10-23 clause 3, AC-19, AC-36 (c);
 * `plan/02` §9; `plan/07` §6; TASK-093, TASK-559).
 *
 * Structured data is a machine-readable claim about a legal entity, so this builder is a
 * projection of that config and of nothing else:
 *
 *  - always `name` (the trading name), `url` (the site origin) and `logo` (the committed
 *    `public/icon.svg`, absolute as Google requires);
 *  - while `registered`, also `legalName` and `address` (a `PostalAddress` with the region);
 *  - `vatID` only where one is issued, and `sameAs` only when the caller supplies profiles.
 *
 * Never a `taxID` (the EIN is not in the config at all), a `founder`, `employee`, `member`,
 * `contactPoint` or any `Person` node, and never `LocalBusiness`: the address is a registered
 * office, not a shop, and no person's name is public.
 */
import type { Company, RegisteredAddress } from "../../../config/company.ts";
import {
  absoluteUrl,
  siteOrigin,
  type CanonicalOptions,
} from "../canonical.ts";

import type { JsonLdNode } from "./JsonLd.tsx";

/** The committed brand mark (`public/icon.svg`), the only logo asset this site has. */
export const ORGANIZATION_LOGO_PATH = "/icon.svg";

export interface OrganizationOptions extends CanonicalOptions {
  /** Verified profile URLs, when there are any. Absent and empty both emit no `sameAs`. */
  readonly sameAs?: readonly string[];
}

function postalAddress(address: RegisteredAddress): JsonLdNode {
  return {
    "@type": "PostalAddress",
    streetAddress: address.lines.join(", "),
    addressLocality: address.city,
    ...(address.region === undefined ? {} : { addressRegion: address.region }),
    postalCode: address.postalCode,
    addressCountry: address.countryIso2,
  };
}

export function organization(
  company: Company,
  options: OrganizationOptions,
): JsonLdNode {
  const { baseUrl } = options;
  const sameAs = options.sameAs ?? [];
  const identity = {
    "@type": "Organization",
    name: company.tradingName,
    url: siteOrigin(baseUrl),
    logo: absoluteUrl(ORGANIZATION_LOGO_PATH, { baseUrl }),
  };

  // `CompanySchema` guarantees the optionals are absent rather than empty while unregistered, so
  // there is nothing to withhold.
  if (!company.registered) return identity;

  return {
    ...identity,
    ...(company.legalName === undefined
      ? {}
      : { legalName: company.legalName }),
    ...(company.address === undefined
      ? {}
      : { address: postalAddress(company.address) }),
    ...(company.vatId === undefined ? {} : { vatID: company.vatId }),
    ...(sameAs.length === 0 ? {} : { sameAs: [...sameAs] }),
  };
}
