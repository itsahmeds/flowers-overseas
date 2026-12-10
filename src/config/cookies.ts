/**
 * The cookie register (spec 004 §2 "Consent", §5.1, §8, AC-22; TASK-050).
 *
 * Every cookie and client-storage key the application sets **or intends to set**, with its
 * category, lifetime, party, purpose message key and the spec that introduces it. One file, four
 * consumers: the consent settings panel (TASK-051) renders it, spec 007's cookie-policy page
 * renders it, `docs/compliance/cookie-register.md` **derives its normative table from it**
 * (`node scripts/cookie-register.ts --write`, asserted byte-for-byte by
 * `tests/unit/cookies-config.test.ts`), and AC-22's e2e check compares the cookies a real session
 * accumulates against `isRegisteredCookie()`.
 *
 * No database is read here and none may be (`pnpm check:no-db`, AC-2); spec 002's `consent_log`
 * is the durable half of the *record*, not of this register.
 *
 * ## Why the declared-but-unset rows are here
 *
 * A register that listed only what is set today would be complete and useless: the disclosure a
 * visitor is owed is about what the site does, and the settings panel has to name the analytics
 * and marketing cookies *before* the tag exists, or the first accept is consent to a list nobody
 * showed. So `status: "declared"` rows carry the GA4 names, and the schema refuses to let a
 * server-written row be marked `set` unless it is set only on uncached responses (the invariant: no
 * `Set-Cookie` on a cached response, spec 001 AC-15, spec 003 AC-12).
 *
 * ## `set` means the code writes it
 *
 * A row is `set` when code in `src/` writes it, even where a flag that is off keeps the route
 * dark (the checkout, account and Stripe flags); `docs/compliance/cookie-register.md` names the
 * flag beside each (only `checkout/mode.ts` names the checkout flag in code, spec 010 AC-1). `tests/unit/cookie-register-coverage.test.ts` fails when a cookie
 * name in `src/`, or one the sign-in surfaces derive from their prefix, has no `set` row here.
 *
 * ## Names, and the one wildcard
 *
 * GA4 writes a per-container cookie whose name embeds the measurement id (`_ga_G-XXXXXXX`), so
 * that row's name ends in `*` and `isRegisteredCookie()` matches it as a prefix. A `*` anywhere
 * else is refused: a register whose rows matched broadly would answer "registered" to a cookie
 * nobody declared, which is the exact failure AC-22 exists to catch.
 */
import { z } from "zod";

/** `plan/07` §5 / spec 004 §2: three categories, and `essential` is the only ungated one. */
export const cookieCategories = [
  "essential",
  "analytics",
  "marketing",
] as const;
export type CookieCategory = (typeof cookieCategories)[number];

/** Cookies and the two Web Storage areas: ePrivacy Art. 5(3) covers all three alike. */
export const storageKinds = [
  "cookie",
  "localStorage",
  "sessionStorage",
] as const;
export type StorageKind = (typeof storageKinds)[number];

/** Whose domain the storage belongs to. Web Storage is always first-party (origin-scoped). */
export const cookieParties = ["first", "third"] as const;
export type CookieParty = (typeof cookieParties)[number];

/**
 * Who writes it. `browser` means our own client code on an explicit user action;
 * `third-party-script` means a vendor tag we embed; `server` means a `Set-Cookie` header. A row
 * the server sets **today** must also say `serverScope: "uncached"`: the header is written only on
 * an uncached response to the visitor's own action, never on a cached document (spec 004 §14
 * A-founder-2026-10-24a item 3 and "Rendering": "no `Set-Cookie` on any cached response (only the
 * chooser's choice response sets the cookie)"). The schema refuses a set server row without it.
 */
export const cookieWriters = [
  "browser",
  "server",
  "third-party-script",
] as const;
export type CookieWriter = (typeof cookieWriters)[number];

/**
 * Where a server-written cookie may be set: `uncached`, only on a response that is never stored by
 * a cache (`Cache-Control: private, no-store`) and answers the visitor's own action. The one
 * value; a cached response sets nothing (spec 001 AC-15, spec 003 AC-12, spec 004 AC-91).
 */
export const serverScopes = ["uncached"] as const;
export type ServerScope = (typeof serverScopes)[number];

/** `set` — written by the app today. `declared` — disclosed now, written by a later spec. */
export const cookieStatuses = ["set", "declared"] as const;
export type CookieStatus = (typeof cookieStatuses)[number];

/**
 * Lifetime in seconds, or a session. `secondsOnReject` is the asymmetry `plan/07` §5 expects of
 * a consent cookie: a refusal is remembered for less time than an acceptance, so a visitor who
 * said no is asked again sooner than one who said yes.
 */
export const CookieLifetimeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("session") }).strict(),
  z
    .object({
      kind: z.literal("maxAge"),
      seconds: z.number().int().positive(),
      secondsOnReject: z.number().int().positive().optional(),
    })
    .strict(),
]);
export type CookieLifetime = z.infer<typeof CookieLifetimeSchema>;

/**
 * Cookie-name token per RFC 6265 (letters, digits, `_`, `-` and `.`, as in Auth.js's
 * `__Secure-fo-buyer.state`), plus one optional trailing `*` for a per-container family.
 */
const NAME_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_.-]*\*?$/;

/** The message key the settings panel and the cookie policy read the purpose from (§7). */
const PURPOSE_KEY_PATTERN = /^consent\.cookies\.[a-z][A-Za-z0-9]*\.purpose$/;

export const CookieRegistryEntrySchema = z
  .object({
    /** Exact name, or a prefix family ending in `*` (`_ga_*`). */
    name: z
      .string()
      .regex(NAME_PATTERN, "must be a cookie name, optionally ending in `*`"),
    kind: z.enum(storageKinds),
    category: z.enum(cookieCategories),
    /** Derived from the category, and stated anyway so a row cannot be read two ways. */
    consentRequired: z.boolean(),
    party: z.enum(cookieParties),
    writer: z.enum(cookieWriters),
    /** `writer: "server"` only: the responses that may carry its `Set-Cookie` (see above). */
    serverScope: z.enum(serverScopes).optional(),
    status: z.enum(cookieStatuses),
    lifetime: CookieLifetimeSchema,
    /** `consent.cookies.<id>.purpose`; the catalogue entry itself is TASK-051's. */
    purposeKey: z
      .string()
      .regex(
        PURPOSE_KEY_PATTERN,
        "must be a `consent.cookies.<id>.purpose` message key",
      ),
    /** Owning spec, three digits, the spec that introduces or will introduce the entry. */
    spec: z.string().regex(/^\d{3}$/, "must be a three-digit spec number"),
    /** Attribute string as written, for the disclosure. Empty for Web Storage. */
    scope: z.string(),
  })
  .strict()
  .superRefine((entry, ctx) => {
    if (entry.consentRequired !== (entry.category !== "essential")) {
      ctx.addIssue({
        code: "custom",
        path: ["consentRequired"],
        message: `\`${entry.name}\`: consentRequired must be ${String(entry.category !== "essential")} for category \`${entry.category}\``,
      });
    }
    if (
      entry.status === "set" &&
      entry.writer === "server" &&
      entry.serverScope !== "uncached"
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["serverScope"],
        message: `\`${entry.name}\`: a cookie the server sets today must be set only on uncached responses (\`serverScope: "uncached"\`): a cached response carries no \`Set-Cookie\` (spec 001 AC-15, spec 003 AC-12, spec 004 AC-91)`,
      });
    }
    if (entry.serverScope !== undefined && entry.writer !== "server") {
      ctx.addIssue({
        code: "custom",
        path: ["serverScope"],
        message: `\`${entry.name}\`: \`serverScope\` describes a \`Set-Cookie\`, so it belongs only on a \`writer: "server"\` row`,
      });
    }
    if (entry.kind !== "cookie" && entry.party !== "first") {
      ctx.addIssue({
        code: "custom",
        path: ["party"],
        message: `\`${entry.name}\`: web storage is origin-scoped and therefore always first-party`,
      });
    }
  });

export type CookieRegistryEntry = z.infer<typeof CookieRegistryEntrySchema>;

export const CookieRegistrySchema = z
  .array(CookieRegistryEntrySchema)
  .min(1)
  .superRefine((entries, ctx) => {
    const seen = new Set<string>();
    entries.forEach((entry, index) => {
      if (seen.has(entry.name)) {
        ctx.addIssue({
          code: "custom",
          path: [index, "name"],
          message: `duplicate register entry \`${entry.name}\``,
        });
      }
      seen.add(entry.name);
    });
  });

const DAY = 24 * 60 * 60;

/**
 * The rows. Order is the order the disclosure reads in: what we set, then what we have declared
 * but do not set yet, essential first.
 */
const REGISTER: readonly unknown[] = [
  {
    name: "fo_locale",
    kind: "cookie",
    category: "essential",
    consentRequired: false,
    party: "first",
    writer: "browser",
    status: "set",
    lifetime: { kind: "maxAge", seconds: 365 * DAY },
    purposeKey: "consent.cookies.locale.purpose",
    spec: "003",
    scope: "Path=/; SameSite=Lax; Secure outside development",
  },
  {
    name: "fo_consent",
    kind: "cookie",
    category: "essential",
    consentRequired: false,
    party: "first",
    writer: "browser",
    status: "set",
    lifetime: {
      kind: "maxAge",
      seconds: 365 * DAY,
      secondsOnReject: 183 * DAY,
    },
    purposeKey: "consent.cookies.consent.purpose",
    spec: "004",
    scope: "Path=/; SameSite=Lax; Secure outside development",
  },
  // The remembered country (spec 004 §14 A-founder-2026-10-24a item 3, "Compliance", AC-90;
  // TASK-385). Set by the chooser's choice response, the one uncached `303` that answers the
  // visitor's click on a country, and by nothing else on the server; the island's URL rule
  // (TASK-391) only rewrites an existing one. Essential: storage strictly necessary for the service
  // the visitor asked for, prices for the country they chose (ePrivacy Art. 5(3) second
  // subparagraph; PECR reg. 6(4)(b)). Not `HttpOnly`, because the island reads it.
  {
    name: "fo_dest",
    kind: "cookie",
    category: "essential",
    consentRequired: false,
    party: "first",
    writer: "server",
    serverScope: "uncached",
    status: "set",
    lifetime: { kind: "maxAge", seconds: 180 * DAY },
    purposeKey: "consent.cookies.dest.purpose",
    spec: "004",
    scope: "Path=/; SameSite=Lax; Secure",
  },
  // The currency the buyer saved on the account's details page (spec 018 C.7.2, AC-53). Nothing
  // reads it until spec 008's repaint island ships (§13 Q9), so the form offers no currency and its
  // `no-store` save answer only expires one an earlier save left (SITE-2, TASK-588); never on a
  // public page. The account pages show only while `account.open` is on.
  {
    name: "fo_currency",
    kind: "cookie",
    category: "essential",
    consentRequired: false,
    party: "first",
    writer: "server",
    serverScope: "uncached",
    status: "set",
    lifetime: { kind: "maxAge", seconds: 365 * DAY },
    purposeKey: "consent.cookies.currency.purpose",
    spec: "018",
    scope: "Path=/; SameSite=Lax; Secure outside development",
  },
  // The basket (spec 010 §14 A-founder-2026-10-22 D7, D10, AC-6, AC-62). `fo_checkout` carries the
  // 256-bit token whose SHA-256 alone is stored; `fo_basket` carries only the number of unplaced
  // lines, for the header's count. Both are written only by the start route and the checkout's
  // `no-store` answers, while a destination's checkout flag is on.
  {
    name: "fo_checkout",
    kind: "cookie",
    category: "essential",
    consentRequired: false,
    party: "first",
    writer: "server",
    serverScope: "uncached",
    status: "set",
    lifetime: { kind: "maxAge", seconds: 30 * DAY },
    purposeKey: "consent.cookies.basket.purpose",
    spec: "010",
    scope: "Path=/; SameSite=Lax; HttpOnly; Secure",
  },
  {
    name: "fo_basket",
    kind: "cookie",
    category: "essential",
    consentRequired: false,
    party: "first",
    writer: "server",
    serverScope: "uncached",
    status: "set",
    lifetime: { kind: "maxAge", seconds: 30 * DAY },
    purposeKey: "consent.cookies.basketCount.purpose",
    spec: "010",
    scope: "Path=/; SameSite=Lax; Secure",
  },
  // A refused checkout post's echo for one redirect (spec 010 §5.3, AC-7; TASK-204): what the buyer
  // typed and the error keys, five minutes at most, scoped to the locale's checkout. Also the start
  // route's closed state, a country code and a SKU, so no checkout URL carries them (AC-34; TASK-556).
  {
    name: "fo_checkout_echo",
    kind: "cookie",
    category: "essential",
    consentRequired: false,
    party: "first",
    writer: "server",
    serverScope: "uncached",
    status: "set",
    lifetime: { kind: "maxAge", seconds: 5 * 60 },
    purposeKey: "consent.cookies.checkoutEcho.purpose",
    spec: "010",
    scope: "Path=/{locale}/checkout; SameSite=Lax; HttpOnly; Secure",
  },
  // The friend's welcome offer (spec 050 §2 "Landing", §8 "Our position", AC-12, AC-47;
  // TASK-484 declares them, TASK-486's invite route sets them). Written only by
  // `GET /{locale}/invite/{code}`, a `no-store` response to the visitor's own click on a link.
  // Essential: the visitor asked for the offer the link names, and keeping it until checkout is that
  // service; never read by analytics, never an identifier of the friend. `fo_ref` holds the code and
  // is `HttpOnly`; `fo_ref_n` is the digit `1` the saved-offer note reads, so it is not `HttpOnly`.
  {
    name: "fo_ref",
    kind: "cookie",
    category: "essential",
    consentRequired: false,
    party: "first",
    writer: "server",
    serverScope: "uncached",
    status: "set",
    lifetime: { kind: "maxAge", seconds: 30 * DAY },
    purposeKey: "consent.cookies.referral.purpose",
    spec: "050",
    scope: "Path=/; SameSite=Lax; HttpOnly; Secure",
  },
  {
    name: "fo_ref_n",
    kind: "cookie",
    category: "essential",
    consentRequired: false,
    party: "first",
    writer: "server",
    serverScope: "uncached",
    status: "set",
    lifetime: { kind: "maxAge", seconds: 30 * DAY },
    purposeKey: "consent.cookies.referralNote.purpose",
    spec: "050",
    scope: "Path=/; SameSite=Lax; Secure",
  },
  // The buyer's sign-in (spec 018 §14 C.3, C.4; `src/lib/auth/buyer.ts`): Auth.js's database
  // session, 30 days and rolling; its CSRF cookie, which Auth.js writes without a `Max-Age`; and
  // the return path the core keeps for one hour (`SameSite=None` because the surface has OAuth
  // providers). Set only on the sign-in routes' `no-store` answers, while `account.open` is on.
  {
    name: "__Secure-fo-buyer.session-token",
    kind: "cookie",
    category: "essential",
    consentRequired: false,
    party: "first",
    writer: "server",
    serverScope: "uncached",
    status: "set",
    lifetime: { kind: "maxAge", seconds: 30 * DAY },
    purposeKey: "consent.cookies.session.purpose",
    spec: "018",
    scope: "Path=/; SameSite=Lax; HttpOnly; Secure",
  },
  {
    name: "__Secure-fo-buyer.csrf-token",
    kind: "cookie",
    category: "essential",
    consentRequired: false,
    party: "first",
    writer: "server",
    serverScope: "uncached",
    status: "set",
    lifetime: { kind: "session" },
    purposeKey: "consent.cookies.csrf.purpose",
    spec: "018",
    scope: "Path=/; SameSite=Lax; HttpOnly; Secure",
  },
  {
    name: "__Secure-fo-buyer.callback-url",
    kind: "cookie",
    category: "essential",
    consentRequired: false,
    party: "first",
    writer: "server",
    serverScope: "uncached",
    status: "set",
    lifetime: { kind: "maxAge", seconds: 60 * 60 },
    purposeKey: "consent.cookies.signInReturn.purpose",
    spec: "018",
    scope: "Path=/; SameSite=None; HttpOnly; Secure",
  },
  // Spec 018 §14 A-founder-2026-10-25a S.2, S.3, S.8 (TASK-413): the buyer's provider sign-in.
  // Set only after the buyer presses "Continue with Google" or "Continue with Apple", on the
  // `no-store` answers of the start action and the callbacks. The three transient cookies carry
  // Auth.js's `state`, PKCE verifier and `nonce` for 15 minutes, `SameSite=None` because Apple's
  // callback is a cross-site `POST`; `pending-link` holds 32 random bytes (only their SHA-256 is
  // stored) while an address the provider did not vouch for waits for its emailed link.
  ...(
    [
      "__Secure-fo-buyer.state",
      "__Secure-fo-buyer.pkce.code_verifier",
      "__Secure-fo-buyer.nonce",
    ] as const
  ).map((name) => ({
    name,
    kind: "cookie",
    category: "essential",
    consentRequired: false,
    party: "first",
    writer: "server",
    serverScope: "uncached",
    status: "set",
    lifetime: { kind: "maxAge", seconds: 15 * 60 },
    purposeKey: "consent.cookies.providerSignIn.purpose",
    spec: "018",
    scope: "Path=/api/auth/buyer; SameSite=None; HttpOnly; Secure",
  })),
  {
    name: "__Secure-fo-buyer.pending-link",
    kind: "cookie",
    category: "essential",
    consentRequired: false,
    party: "first",
    writer: "server",
    serverScope: "uncached",
    status: "set",
    lifetime: { kind: "maxAge", seconds: 60 * 60 },
    purposeKey: "consent.cookies.pendingLink.purpose",
    spec: "018",
    scope: "Path=/; SameSite=Lax; HttpOnly; Secure",
  },
  // Staff sign-in: admin (spec 012 §2.2, 12 hours, never extended, `Path=/admin`) and the florist
  // pages (spec 011 §2, 30 days, rolling, `Path=/vendor`). Each surface has Auth.js's session and
  // CSRF cookies and its return-path cookie, which Auth.js writes without a `Max-Age`. A path the
  // shop never serves, so no buyer receives them.
  ...(
    [
      ["__Secure-fo-admin", "/admin", 12 * 60 * 60, "012"],
      ["__Secure-fo-florist", "/vendor", 30 * DAY, "011"],
    ] as const
  ).flatMap(([prefix, path, sessionSeconds, spec]) =>
    (
      [
        [
          "session-token",
          "consent.cookies.staffSession.purpose",
          sessionSeconds,
        ],
        ["csrf-token", "consent.cookies.csrf.purpose", undefined],
        ["callback-url", "consent.cookies.signInReturn.purpose", undefined],
      ] as const
    ).map(([suffix, purposeKey, seconds]) => ({
      name: `${prefix}.${suffix}`,
      kind: "cookie",
      category: "essential",
      consentRequired: false,
      party: "first",
      writer: "server",
      serverScope: "uncached",
      status: "set",
      lifetime:
        seconds === undefined
          ? { kind: "session" }
          : { kind: "maxAge", seconds },
      purposeKey,
      spec,
      scope: `Path=${path}; SameSite=Lax; HttpOnly; Secure`,
    })),
  ),
  // Stripe.js sets these on checkout steps 3 and 4 while `payments.stripe` is on (spec 013 §8
  // "Cookies", AC-36; X.8). Essential on the Art. 5(3) fraud-prevention exemption: they protect the
  // payment the visitor asked for. The express panel on the product page loads Stripe.js with
  // advanced fraud signals off, so it sets neither (spec 010 AC-97).
  {
    name: "__stripe_mid",
    kind: "cookie",
    category: "essential",
    consentRequired: false,
    party: "third",
    writer: "third-party-script",
    status: "set",
    lifetime: { kind: "maxAge", seconds: 395 * DAY },
    purposeKey: "consent.cookies.stripeMid.purpose",
    spec: "013",
    scope: "Path=/; SameSite=Strict; Secure",
  },
  {
    name: "__stripe_sid",
    kind: "cookie",
    category: "essential",
    consentRequired: false,
    party: "third",
    writer: "third-party-script",
    status: "set",
    lifetime: { kind: "maxAge", seconds: 1800 },
    purposeKey: "consent.cookies.stripeSid.purpose",
    spec: "013",
    scope: "Path=/; SameSite=Strict; Secure",
  },
  {
    name: "_ga",
    kind: "cookie",
    category: "analytics",
    consentRequired: true,
    party: "third",
    writer: "third-party-script",
    status: "declared",
    // Spec 023 §8, §13 Q7 (TASK-491): 12 months, not renewed (`cookie_update: false`).
    lifetime: { kind: "maxAge", seconds: 365 * DAY },
    purposeKey: "consent.cookies.ga.purpose",
    spec: "004",
    scope: "Path=/; SameSite=Lax; Secure",
  },
  {
    name: "_ga_*",
    kind: "cookie",
    category: "analytics",
    consentRequired: true,
    party: "third",
    writer: "third-party-script",
    status: "declared",
    // Spec 023 §8, §13 Q7 (TASK-491): 12 months, not renewed (`cookie_update: false`).
    lifetime: { kind: "maxAge", seconds: 365 * DAY },
    purposeKey: "consent.cookies.gaContainer.purpose",
    spec: "004",
    scope: "Path=/; SameSite=Lax; Secure",
  },
];

/** Validated at module load, like every other file in `src/config/` (spec 003 precedent). */
export const COOKIE_REGISTRY: readonly CookieRegistryEntry[] = Object.freeze(
  CookieRegistrySchema.parse(REGISTER),
);

/** The consent cookie's name, read from the register rather than restated (TASK-051 writes it). */
export const CONSENT_COOKIE_NAME = "fo_consent";

function consentLifetime(): { seconds: number; secondsOnReject: number } {
  const entry = COOKIE_REGISTRY.find((row) => row.name === CONSENT_COOKIE_NAME);
  if (
    entry?.lifetime.kind !== "maxAge" ||
    entry.lifetime.secondsOnReject === undefined
  ) {
    throw new Error(
      "`fo_consent` must declare a `maxAge` lifetime with a shorter `secondsOnReject` (spec 004 §2)",
    );
  }
  return {
    seconds: entry.lifetime.seconds,
    secondsOnReject: entry.lifetime.secondsOnReject,
  };
}

/** 12 months on accept (spec 004 §2). */
export const CONSENT_ACCEPT_MAX_AGE_SECONDS = consentLifetime().seconds;
/** 6 months on reject: shorter, so a refusal is revisited sooner than an acceptance (§8). */
export const CONSENT_REJECT_MAX_AGE_SECONDS = consentLifetime().secondsOnReject;

/** The remembered country's cookie (spec 004 §14 A-founder-2026-10-24a item 3; TASK-385). */
export const DEST_COOKIE_NAME = "fo_dest";

/** 180 days, read from the register row so the header and the disclosure cannot disagree. */
export const DEST_COOKIE_MAX_AGE_SECONDS = ((): number => {
  const entry = COOKIE_REGISTRY.find((row) => row.name === DEST_COOKIE_NAME);
  if (entry?.lifetime.kind !== "maxAge") {
    throw new Error(
      "`fo_dest` must declare a `maxAge` lifetime (spec 004 §14 A-founder-2026-10-24a item 3)",
    );
  }
  return entry.lifetime.seconds;
})();

/** Every declared name, wildcards included, in register order. */
export function registeredCookieNames(): readonly string[] {
  return COOKIE_REGISTRY.map((entry) => entry.name);
}

/** The row for an exact declared name, or `undefined`. Wildcards are matched by name here too. */
export function cookieRegistryEntry(
  name: string,
): CookieRegistryEntry | undefined {
  return COOKIE_REGISTRY.find((entry) => entry.name === name);
}

/**
 * Whether an observed storage key is declared. A trailing `*` in a register name matches a
 * non-empty suffix and nothing else, so `_ga_*` covers `_ga_G12345` and not `_gid`.
 */
export function isRegisteredCookie(name: string): boolean {
  return COOKIE_REGISTRY.some((entry) => {
    if (!entry.name.endsWith("*")) return entry.name === name;
    const prefix = entry.name.slice(0, -1);
    return name.startsWith(prefix) && name.length > prefix.length;
  });
}

/** Rows in one category, in register order — the settings panel's list (TASK-051). */
export function cookiesInCategory(
  category: CookieCategory,
): readonly CookieRegistryEntry[] {
  return COOKIE_REGISTRY.filter((entry) => entry.category === category);
}

/** Every row a visitor must opt into. Empty of `set` rows while nothing non-essential runs. */
export function cookiesRequiringConsent(): readonly CookieRegistryEntry[] {
  return COOKIE_REGISTRY.filter((entry) => entry.consentRequired);
}
