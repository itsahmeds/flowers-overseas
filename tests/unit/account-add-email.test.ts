/**
 * T19 and the relay test (spec 018 §14 A-founder-2026-10-25a S.4, S.9; AC-68 the link, AC-69 the
 * relay card's condition, AC-74 the key set of TASK-416).
 */
import { describe, expect, it } from "vitest";

import { isRelayAddress } from "@/modules/customers/account-emails";
import { maskEmail } from "@/modules/orders";
import { renderAccountAddEmail } from "@/modules/notifications/emails";

import de from "../../messages/de.json";
import en from "../../messages/en.json";
import pl from "../../messages/pl.json";

const TOKEN = "A".repeat(43);
const LINK = `https://www.example.test/pl/account/emails/confirm?t=${TOKEN}`;

describe("T19, the add-email link (AC-68)", () => {
  it("carries the subject, the body, the button and the link, and nothing but the token in the link", () => {
    const mail = renderAccountAddEmail({ locale: "en", link: LINK });
    expect(mail.subject).toBe("Add this email to your account");
    expect(mail.text).toContain(`Add this email:\n${LINK}`);
    expect(mail.text).toContain(en.emails.account.signIn.ignore);
    expect(mail.html).toContain(`href="${LINK}"`);
    const links = [...mail.text.matchAll(/https:\/\/\S+/gu)].map((m) => m[0]);
    expect(new Set(links)).toEqual(new Set([LINK]));
    expect(new URL(LINK).searchParams.size).toBe(1);
  });

  it("renders in the page's locale", () => {
    expect(renderAccountAddEmail({ locale: "pl", link: LINK }).subject).toBe(
      pl.emails.account.addEmail.subject,
    );
    expect(renderAccountAddEmail({ locale: "de", link: LINK }).subject).toBe(
      de.emails.account.addEmail.subject,
    );
  });
});

describe("the relay card's address test (AC-69)", () => {
  it.each([
    ["dk7mq2xh5p@privaterelay.appleid.com", true],
    [" DK7MQ2XH5P@PrivateRelay.AppleID.com ", true],
    ["anna@gmail.com", false],
    ["privaterelay.appleid.com@example.com", false],
    ["anna@notprivaterelay.appleid.com", false],
  ])("%s is a relay: %s", (email, relay) => {
    expect(isRelayAddress(email)).toBe(relay);
  });
});

describe("the confirm page's masked addresses (AC-68)", () => {
  it.each([
    ["anna@gmail.com", "a•••@gmail.com"],
    ["مريم@example.com", "م•••@example.com"],
    ["<b>&\"o'@example.test", "<•••@example.test"],
    ["𝒜lex@example.test", "𝒜•••@example.test"],
  ])("%s reads %s", (email, masked) => {
    expect(maskEmail(email)).toBe(masked);
  });
});

describe("the key set (AC-74, TASK-416's half)", () => {
  const keys = [
    ...Object.keys(en.account.emails).map((k) => `account.emails.${k}`),
    ...Object.keys(en.account.signInMethods).map(
      (k) => `account.signInMethods.${k}`,
    ),
    ...Object.keys(en.emails.account.addEmail).map(
      (k) => `emails.account.addEmail.${k}`,
    ),
  ];
  const valueOf = (catalogue: unknown, key: string): unknown =>
    key
      .split(".")
      .reduce<unknown>(
        (node, part) => (node as Record<string, unknown> | undefined)?.[part],
        catalogue,
      );

  it.each([
    ["en", en],
    ["de", de],
    ["pl", pl],
  ])(
    "%s has every key, with no em or en dash and no florist wording",
    (_, catalogue) => {
      for (const key of keys) {
        const value = valueOf(catalogue, key);
        expect(typeof value, key).toBe("string");
        expect(value as string, key).not.toMatch(
          /[–—]|florist|partner|kwiaciar|Florist/u,
        );
      }
    },
  );
});
