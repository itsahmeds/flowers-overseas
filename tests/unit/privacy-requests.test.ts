/**
 * Spec 018 task 5, the pure half (AC-29, AC-30, AC-31; TASK-345): the 15-minute sign-in boundary,
 * the address hash, the two signed links (purpose-separated, one failure for every cause), and T15
 * and T17 in every locale (the link once in each part, no address, no relay wording).
 */
import { describe, expect, it } from "vitest";

import type { LocaleCode } from "@/config/locales";
import { relayMatches } from "@/config/honesty";
import {
  exportLinkToken,
  openExportLink,
  openPrivacyLink,
  privacyEmailHash,
  privacyLinkToken,
  signedInRecently,
} from "@/modules/customers";
import {
  renderPrivacyExportReadyEmail,
  renderPrivacyVerifyEmail,
} from "@/modules/notifications/emails";

const SECRET = "unit-signed-link-secret-0123456789abcdef";
const NOW = new Date("2027-03-10T09:00:00.000Z");
const MIN = 60_000;
const ID = "7d3c3d4e-8a51-4f0e-9a43-1c2b3a4d5e6f";
const at = (ms: number) => ({
  secret: SECRET,
  now: () => new Date(NOW.getTime() + ms),
});

describe("the recent sign-in erasure needs (AC-30)", () => {
  it("passes 14 minutes, refuses 15 and 16, refuses a session from the future", () => {
    const ago = (minutes: number) => new Date(NOW.getTime() - minutes * MIN);
    expect(signedInRecently(ago(14), NOW)).toBe(true);
    expect(signedInRecently(ago(15), NOW)).toBe(false);
    expect(signedInRecently(ago(16), NOW)).toBe(false);
    expect(signedInRecently(new Date(NOW.getTime() + MIN), NOW)).toBe(false);
  });
});

describe("the address hash (spec 018 §5.1)", () => {
  it("is 64 hex characters of the normalised address, and depends on the secret", () => {
    const hash = privacyEmailHash("  Anna@Example.TEST ", SECRET);
    expect(hash).toMatch(/^[0-9a-f]{64}$/u);
    expect(privacyEmailHash("anna@example.test", SECRET)).toBe(hash);
    expect(privacyEmailHash("anna@example.test", `${SECRET}x`)).not.toBe(hash);
  });
});

describe("the two signed links (AC-29, AC-31)", () => {
  it("the guest link opens for 24 hours and names the customer", () => {
    const token = privacyLinkToken(ID, NOW, { secret: SECRET });
    expect(openPrivacyLink(token, at(23 * 3_600_000))).toBe(ID);
    expect(openPrivacyLink(token, at(25 * 3_600_000))).toBeNull();
  });

  it("each purpose refuses the other's token, a forged one and garbage", () => {
    const guest = privacyLinkToken(ID, NOW, { secret: SECRET });
    const file = exportLinkToken(ID, new Date(NOW.getTime() + 7 * 86_400_000), {
      secret: SECRET,
    });
    expect(openExportLink(file, at(0))).toBe(ID);
    expect(openExportLink(guest, at(0))).toBeNull();
    expect(openPrivacyLink(file, at(0))).toBeNull();
    expect(openExportLink(`${file.slice(0, -2)}AA`, at(0))).toBeNull();
    expect(openExportLink("not a token", at(0))).toBeNull();
    expect(openExportLink(null, at(0))).toBeNull();
  });
});

describe("T15 and T17 in every locale", () => {
  const LINK =
    "https://flowersoverseas.test/en/account/privacy-request?t=abc.def";
  for (const locale of [
    "en",
    "en-gb",
    "de",
    "pl",
  ] as const satisfies readonly LocaleCode[]) {
    it(`${locale}: the link in both parts, no relay wording`, () => {
      for (const email of [
        renderPrivacyVerifyEmail({ locale, link: LINK }),
        renderPrivacyExportReadyEmail({
          locale,
          link: LINK,
          expiresAt: new Date("2027-03-17T09:00:00.000Z"),
        }),
      ]) {
        expect(email.text).toContain(LINK);
        expect(email.html).toContain("t=abc.def");
        expect(relayMatches(`${email.subject} ${email.text}`, locale)).toEqual(
          [],
        );
      }
    });
  }
});
