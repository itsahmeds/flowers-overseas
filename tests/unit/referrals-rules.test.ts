/**
 * Spec 050's pure rules (§10 T-04 unit half, T-14, T-15 unit half, T-27 unit half, T-33, T-34
 * unit half; AC-4, AC-14, AC-15, AC-27, AC-33, AC-34; TASK-484, TASK-485).
 */
import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import { REFERRAL_CODE_PATTERN } from "../../src/config/referrals.ts";
import {
  addMonthsUtc,
  creditApplicable,
  creditExpiry,
  emailMatchKey,
  friendEligibility,
  generateReferralCode,
  normaliseReferralCode,
  qualifies,
  type RandomBytes,
} from "../../src/modules/referrals/rules.ts";

/** Crockford base32 as spec 050 §2.2 names it, written out here rather than read from config. */
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/**
 * A seeded stand-in for `crypto.randomBytes`: SHA-256 of the seed and a counter. Every run draws
 * the same bytes, so a red run replays exactly and nothing passes or fails by chance.
 */
function seededBytes(seed: string): RandomBytes {
  let counter = 0;
  return (size) => {
    const out = new Uint8Array(size);
    for (let filled = 0; filled < size; counter += 1) {
      const block = createHash("sha256").update(`${seed}:${counter}`).digest();
      const take = Math.min(block.length, size - filled);
      out.set(block.subarray(0, take), filled);
      filled += take;
    }
    return out;
  };
}

const eligibleFriend = {
  programmeOn: true,
  codeActive: true,
  listTotalMinor: 3000,
  minOrderMinor: 3000,
  hasEarlierPaidOrder: false,
  isReferrer: false,
  usesLast24h: 0,
  maxUsesPerDay: 20,
} as const;

describe("generateReferralCode (AC-4)", () => {
  it("maps each byte modulo 32 onto Crockford base32", () => {
    const bytes = Uint8Array.from([0, 9, 10, 17, 18, 31, 32, 255]);
    expect(generateReferralCode(() => bytes)).toBe("09AHJZ0Z");
  });

  it("each of the 256 byte values maps to one character, and each character to exactly 8 of them", () => {
    const drawn = new Map<string, number>();
    for (let byte = 0; byte < 256; byte += 1) {
      const code = generateReferralCode((size) =>
        new Uint8Array(size).fill(byte),
      );
      expect(code).toBe((CROCKFORD[byte % 32] ?? "").repeat(8));
      drawn.set(code[0] ?? "", (drawn.get(code[0] ?? "") ?? 0) + 1);
    }
    expect([...drawn.keys()].sort().join("")).toBe(CROCKFORD);
    expect([...drawn.values()].every((count) => count === 8)).toBe(true);
  });

  // §2.2 promises an opaque code with "nothing derived from a name or email", and §5.2 gives the
  // generator no input but randomness: `generateReferralCode(random)`. So AC-4's scan proves that
  // each code is exactly what its random bytes spell and nothing else reaches it. It does not
  // forbid a uniform draw that happens to spell a name: "ANNA" turns up about once in 210 000
  // codes, which is why the earlier scan of random draws for name fragments failed by chance.
  it("10 000 seeded draws each match the pattern and are exactly what their 8 random bytes spell", () => {
    const random = seededBytes("spec-050-ac-4");
    for (let index = 0; index < 10_000; index += 1) {
      const asked: number[] = [];
      let bytes: Uint8Array = new Uint8Array(0);
      const code = generateReferralCode((size) => {
        asked.push(size);
        bytes = random(size);
        return bytes;
      });
      expect(asked).toEqual([8]);
      expect(code).toMatch(REFERRAL_CODE_PATTERN);
      expect(code).toBe(
        Array.from(bytes, (byte) => CROCKFORD[byte % 32]).join(""),
      );
    }
  });

  it("normalises a typed code and refuses what cannot be one", () => {
    expect(normaliseReferralCode(" ab12cd34 ")).toBe("AB12CD34");
    expect(normaliseReferralCode("AB12CD3I")).toBeNull();
    expect(normaliseReferralCode("AB12CD3")).toBeNull();
  });
});

describe("emailMatchKey (AC-15)", () => {
  it.each([
    ["Anna.Nowak+flowers@gmail.com", "annanowak@gmail.com"],
    ["annanowak@googlemail.com", "annanowak@gmail.com"],
    ["  Anna.Nowak+x@Example.com ", "anna.nowak@example.com"],
    ["no-at-sign", "no-at-sign"],
  ])("%s folds to %s", (email, key) => {
    expect(emailMatchKey(email)).toBe(key);
  });
});

describe("addMonthsUtc and creditExpiry (AC-34)", () => {
  it("clamps to the month's last day", () => {
    const iso = (date: Date) => date.toISOString().slice(0, 10);
    expect(iso(addMonthsUtc(new Date("2026-08-31T10:00:00Z"), 6))).toBe(
      "2027-02-28",
    );
    expect(iso(addMonthsUtc(new Date("2027-08-31T10:00:00Z"), 6))).toBe(
      "2028-02-29",
    );
    expect(iso(addMonthsUtc(new Date("2026-01-31T10:00:00Z"), 1))).toBe(
      "2026-02-28",
    );
    expect(iso(addMonthsUtc(new Date("2028-01-31T10:00:00Z"), 1))).toBe(
      "2028-02-29",
    );
    expect(iso(addMonthsUtc(new Date("2026-11-30T23:59:59Z"), 6))).toBe(
      "2027-05-30",
    );
  });

  it("a grant at 2026-08-31T10:00Z expires at 2027-03-01T00:00Z", () => {
    const { useBy, expiresAt } = creditExpiry(
      new Date("2026-08-31T10:00:00Z"),
      6,
    );
    expect(useBy.toISOString()).toBe("2027-02-28T00:00:00.000Z");
    expect(expiresAt.toISOString()).toBe("2027-03-01T00:00:00.000Z");
  });
});

describe("qualifies (AC-27)", () => {
  it("adds the reduction to what was kept", () => {
    expect(
      qualifies({ keptMinor: 3100, reductionMinor: 500, minOrderMinor: 3000 }),
    ).toBe(true);
    expect(
      qualifies({ keptMinor: 2500, reductionMinor: 500, minOrderMinor: 3000 }),
    ).toBe(true);
    expect(
      qualifies({ keptMinor: 2400, reductionMinor: 500, minOrderMinor: 3000 }),
    ).toBe(false);
  });
});

describe("creditApplicable (AC-33)", () => {
  const gbp = { minChargeMinor: 30 };
  it("caps at the share", () => {
    expect(
      creditApplicable({
        availableMinor: 5000,
        totalMinor: 4000,
        shareBp: 5000,
        ...gbp,
      }),
    ).toBe(2000);
  });
  it("keeps the currency's minimum charge", () => {
    expect(
      creditApplicable({
        availableMinor: 5000,
        totalMinor: 4000,
        shareBp: 10_000,
        ...gbp,
      }),
    ).toBe(3970);
  });
  it("is computed on the total after the offer", () => {
    expect(
      creditApplicable({
        availableMinor: 5000,
        totalMinor: 2500,
        shareBp: 10_000,
        ...gbp,
      }),
    ).toBe(2470);
  });
  it("takes what is available, floors the share and is never negative", () => {
    expect(
      creditApplicable({
        availableMinor: 500,
        totalMinor: 4000,
        shareBp: 5000,
        ...gbp,
      }),
    ).toBe(500);
    expect(
      creditApplicable({
        availableMinor: 5000,
        totalMinor: 3,
        shareBp: 5000,
        ...gbp,
      }),
    ).toBe(0);
    expect(
      creditApplicable({
        availableMinor: 5000,
        totalMinor: 4001,
        shareBp: 5000,
        ...gbp,
      }),
    ).toBe(2000);
    expect(
      creditApplicable({
        availableMinor: 0,
        totalMinor: 4000,
        shareBp: 5000,
        ...gbp,
      }),
    ).toBe(0);
  });
});

describe("friendEligibility (AC-14, AC-15, AC-16, AC-22)", () => {
  it("applies at exactly the minimum", () => {
    expect(friendEligibility(eligibleFriend)).toEqual({ eligible: true });
  });
  it("one minor unit short names the difference", () => {
    expect(
      friendEligibility({ ...eligibleFriend, listTotalMinor: 2999 }),
    ).toEqual({
      eligible: false,
      reason: "below_minimum",
      shortMinor: 1,
    });
  });
  it.each([
    [{ programmeOn: false }, "programme_off"],
    [{ codeActive: false }, "code_inactive"],
    [{ isReferrer: true }, "is_referrer"],
    [{ hasEarlierPaidOrder: true }, "not_first_order"],
    [{ usesLast24h: 20 }, "code_velocity"],
  ] as const)("%o is %s", (change, reason) => {
    expect(friendEligibility({ ...eligibleFriend, ...change })).toEqual({
      eligible: false,
      reason,
    });
  });
});
