/**
 * The inline Consent-Mode-v2 bootstrap, its CSP hash and the env-gated GA4 loader
 * (spec 004 §2 "Consent", §5.2, AC-18, AC-21, ADR-0016; TASK-050).
 *
 * Four properties, and each of them is a rule someone could break without noticing:
 *
 *  1. **the bytes are the bytes** — the hash in `script-src` is computed from
 *     `CONSENT_BOOTSTRAP_SCRIPT`, and the component emits that constant and nothing else, so a
 *     one-character edit to the script changes the hash in the same commit. A bootstrap the
 *     policy would report is a false negative in the whole Report-Only evidence period, which is
 *     why TASK-046 left the `inlineHashes` slot empty for this PR;
 *  2. **it is default-*denied*** — all four ad/analytics signals plus the two storage signals
 *     deny, `security_storage` grants (honestly: it is the only one that is strictly necessary),
 *     `url_passthrough` is off and `wait_for_update` is set;
 *  3. **≤1 KB**, the number §5.2's CSP argument stands on;
 *  4. **the loader is dark until configured** — no measurement id means no tag element at all,
 *     so nothing can request `googletagmanager.com` (the served half is `tests/e2e/consent.spec.ts`).
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  CONSENT_BOOTSTRAP_MAX_BYTES,
  CONSENT_BOOTSTRAP_SCRIPT,
  CONSENT_DEFAULT_SIGNALS,
  GA4_ID_ATTRIBUTE,
  consentBootstrapHash,
} from "../../src/lib/consent-bootstrap";
import {
  GOOGLE_ANALYTICS_ORIGIN,
  GOOGLE_TAG_MANAGER_ORIGIN,
  cspValue,
} from "../../src/lib/csp";
import {
  GA4_MEASUREMENT_ID_KEY,
  ga4MeasurementId,
} from "../../src/lib/env.schema";
import { MEDIA_ORIGIN } from "../../src/lib/media-origin";
import { AnalyticsScripts, ga4TagUrl } from "../../src/modules/analytics";
import {
  WALLET_FLAGS_ATTRIBUTE,
  WALLET_PROBE_SCRIPT,
} from "../../src/modules/ui/checkout/payment/express-controller";
import { WalletProbe } from "../../src/modules/ui/checkout/payment/WalletProbe";

const repoRoot = resolve(__dirname, "../..");

const MEASUREMENT_ID = "G-TESTID1234";

const SOURCE_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"];

/** Every source file under `dir`, recursively. */
function sourceFilesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFilesUnder(path);
    return SOURCE_EXTENSIONS.some((ext) => entry.name.endsWith(ext))
      ? [path]
      : [];
  });
}

describe("the bootstrap script (AC-18)", () => {
  it("denies every ad and analytics signal and grants only security storage", () => {
    expect(CONSENT_DEFAULT_SIGNALS).toEqual({
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
      analytics_storage: "denied",
      functionality_storage: "denied",
      personalization_storage: "denied",
      security_storage: "granted",
      wait_for_update: 500,
    });
    for (const signal of [
      "ad_storage",
      "ad_user_data",
      "ad_personalization",
      "analytics_storage",
    ] as const) {
      expect(CONSENT_BOOTSTRAP_SCRIPT, signal).toContain(
        `"${signal}":"denied"`,
      );
    }
  });

  it("sets the default before anything else and switches url_passthrough off", () => {
    expect(
      CONSENT_BOOTSTRAP_SCRIPT.indexOf('"consent","default"'),
    ).toBeGreaterThan(-1);
    expect(CONSENT_BOOTSTRAP_SCRIPT).toContain('"url_passthrough",false');
    expect(CONSENT_BOOTSTRAP_SCRIPT).toContain("wait_for_update");
  });

  it("queues neither `js` nor `config`: nothing reaches Google before a grant (spec 023 AC-4)", () => {
    expect(CONSENT_BOOTSTRAP_SCRIPT).not.toContain('"js"');
    expect(CONSENT_BOOTSTRAP_SCRIPT).not.toContain('"config"');
    expect(CONSENT_BOOTSTRAP_SCRIPT).not.toContain("googletagmanager");
  });

  it("publishes `window.gtag` so the banner island can send the update (TASK-051)", () => {
    expect(CONSENT_BOOTSTRAP_SCRIPT).toContain("gtag");
    expect(CONSENT_BOOTSTRAP_SCRIPT).toContain("dataLayer");
  });

  it("is at most 1 KB, which is the number the CSP argument of §5.2 rests on", () => {
    const bytes = Buffer.byteLength(CONSENT_BOOTSTRAP_SCRIPT, "utf8");
    expect(CONSENT_BOOTSTRAP_MAX_BYTES).toBe(1024);
    expect(bytes, `${String(bytes)} B`).toBeLessThanOrEqual(
      CONSENT_BOOTSTRAP_MAX_BYTES,
    );
  });

  it("never carries a measurement id, so the hashed bytes never vary", () => {
    expect(CONSENT_BOOTSTRAP_SCRIPT).not.toContain(MEASUREMENT_ID);
    expect(CONSENT_BOOTSTRAP_SCRIPT).not.toContain("G-");
  });

  it("contains no closing script tag, which would break out of the element", () => {
    expect(CONSENT_BOOTSTRAP_SCRIPT.toLowerCase()).not.toContain("</script");
  });
});

describe("the hash and the policy (ADR-0016, AC-23)", () => {
  it("hashes exactly the emitted bytes", () => {
    const expected = `sha256-${createHash("sha256")
      .update(CONSENT_BOOTSTRAP_SCRIPT, "utf8")
      .digest("base64")}`;
    expect(consentBootstrapHash()).toBe(expected);
  });

  it("appears quoted in `script-src` of every environment's policy", () => {
    for (const environment of [
      "development",
      "test",
      "preview",
      "production",
    ] as const) {
      const policy = cspValue(environment, {
        inlineHashes: [consentBootstrapHash()],
      });
      expect(policy, environment).toContain(
        `script-src 'self' '${consentBootstrapHash()}'`,
      );
    }
  });

  it("is wired into next.config.ts together with the script it authorises", () => {
    const source = readFileSync(resolve(repoRoot, "next.config.ts"), "utf8");
    expect(source).toContain("consentBootstrapHash()");
    expect(source).not.toContain("inlineHashes: []");
  });

  it("names the GA4 origins in the policy only when a measurement id is configured", () => {
    const dark = cspValue("production", { ga4: false });
    const lit = cspValue("production", { ga4: true });
    expect(dark).not.toContain(GOOGLE_TAG_MANAGER_ORIGIN);
    expect(dark).not.toContain(GOOGLE_ANALYTICS_ORIGIN);
    // Spec 023 AC-31: exactly Google's GA4 guidance, in the consent-active build only.
    expect(lit).toContain("script-src 'self' https://*.googletagmanager.com;");
    expect(lit).toContain(
      "connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com;",
    );
    expect(lit).toContain(
      `img-src 'self' data: blob: ${MEDIA_ORIGIN} https://*.google-analytics.com https://*.googletagmanager.com;`,
    );
    expect(lit).toContain("frame-src 'none';");
    for (const google of [
      "googletagmanager",
      "google-analytics",
      "analytics.google",
    ]) {
      expect(dark).not.toContain(google);
    }
  });
});

describe("the measurement id gate (AC-21)", () => {
  it("accepts a GA4 id and refuses anything else", () => {
    expect(ga4MeasurementId({ [GA4_MEASUREMENT_ID_KEY]: MEASUREMENT_ID })).toBe(
      MEASUREMENT_ID,
    );
    for (const value of [
      undefined,
      "",
      "  ",
      "UA-12345-1",
      "g-lowercase",
      "G-",
      "GTM-ABC123",
    ]) {
      expect(
        ga4MeasurementId({ [GA4_MEASUREMENT_ID_KEY]: value }),
        String(value),
      ).toBeUndefined();
    }
  });

  it("builds the tag URL on a host the consent-active `script-src` allows", () => {
    expect(ga4TagUrl(MEASUREMENT_ID)).toBe(
      `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`,
    );
    // `GOOGLE_TAG_MANAGER_ORIGIN` is `https://*.googletagmanager.com`: the host is inside it.
    expect(GOOGLE_TAG_MANAGER_ORIGIN).toBe("https://*.googletagmanager.com");
    expect(
      new URL(ga4TagUrl(MEASUREMENT_ID)).hostname.endsWith(
        ".googletagmanager.com",
      ),
    ).toBe(true);
  });
});

describe("<AnalyticsScripts /> (AC-18, AC-21)", () => {
  const render = (id: string | undefined): string =>
    renderToStaticMarkup(<AnalyticsScripts measurementId={id} />);

  it("emits the bootstrap verbatim, and no tag at all, when no id is configured", () => {
    const html = render(undefined);
    expect(html).toContain(CONSENT_BOOTSTRAP_SCRIPT);
    expect(html).not.toContain("googletagmanager.com");
    // The attribute name appears inside the script text either way; what must be absent is the
    // attribute itself, i.e. an id on the element.
    expect(html).not.toContain(`${GA4_ID_ATTRIBUTE}="`);
    // Exactly one script element: the inline bootstrap (spec 004 §2 "the only inline script").
    expect(html.match(/<script/g)).toHaveLength(1);
  });

  it("emits no `<script src>` in any build, the id only as an attribute (spec 023 AC-4)", () => {
    for (const id of [undefined, MEASUREMENT_ID]) {
      const html = render(id);
      expect(html).not.toMatch(/<script[^>]*\ssrc=/u);
      expect(html).not.toContain("googletagmanager");
      expect(html.match(/<script/g)).toHaveLength(1);
    }
    expect(render(MEASUREMENT_ID)).toContain(
      `${GA4_ID_ATTRIBUTE}="${MEASUREMENT_ID}"`,
    );
  });

  it("escapes nothing into the inline script: the emitted text is the hashed text", () => {
    const html = render(MEASUREMENT_ID);
    const inline = /<script[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
    expect(inline).toBe(CONSENT_BOOTSTRAP_SCRIPT);
    expect(
      `sha256-${createHash("sha256")
        .update(inline ?? "", "utf8")
        .digest("base64")}`,
    ).toBe(consentBootstrapHash());
  });
});

describe("where it is mounted", () => {
  const layout = readFileSync(
    resolve(repoRoot, "src/app/[locale]/layout.tsx"),
    "utf8",
  );

  it("is rendered by the localised document layout, before the body content", () => {
    expect(layout).toContain("AnalyticsScripts");
    expect(layout.indexOf("AnalyticsScripts")).toBeLessThan(
      layout.indexOf("<body"),
    );
  });

  it("is the only application inline script in `src/`, beside step 3's wallet probe", () => {
    // Asserted by walking `src/`, not by reading the one file we hope is the only one: the claim
    // in §5.2, in the CSP comment and in the register is that the application has exactly one
    // inline script, and a second `dangerouslySetInnerHTML` anywhere would silently invalidate
    // the hash-based `script-src` (`/review 28` item 2).
    //
    // Spec 004 §14 A-orchestrator-2026-12-09o allows one more, by name: checkout step 3's nonced
    // pre-paint wallet probe, `WalletProbe.tsx`, whose body is constant (asserted below). Any
    // third writer fails here, and so does a `next/script` import, the other way to inline one.
    //
    // `src/modules/seo/schema/JsonLd.tsx` is the second — and only other — writer of inline
    // markup, and it is **not** a script (spec 007 AC-15, TASK-093): its element carries
    // `type="application/ld+json"`, which is not a JavaScript MIME type, so the HTML parser never
    // prepares it as a script, the browser never executes it and CSP's `script-src` never applies
    // to it. The hash invariant above is therefore untouched: the consent bootstrap remains the
    // only *executable* inline script and the only hash in the policy. `dangerouslySetInnerHTML`
    // is how a JSON-LD data block has to be written — React escapes a text child of `<script>`
    // into HTML entities, which the raw-text parser would not decode, producing invalid JSON.
    const inlineUsers = sourceFilesUnder(resolve(repoRoot, "src")).filter(
      (file) => readFileSync(file, "utf8").includes("dangerouslySetInnerHTML"),
    );
    expect(
      inlineUsers.map((file) => relative(repoRoot, file)).sort(),
    ).toStrictEqual([
      "src/modules/analytics/ui/AnalyticsScripts.tsx",
      "src/modules/seo/schema/JsonLd.tsx",
      "src/modules/ui/checkout/payment/WalletProbe.tsx",
    ]);
    expect(
      sourceFilesUnder(resolve(repoRoot, "src"))
        .filter((file) => readFileSync(file, "utf8").includes("next/script"))
        .map((file) => relative(repoRoot, file)),
    ).toStrictEqual([]);

    const jsonLd = readFileSync(
      resolve(repoRoot, "src/modules/seo/schema/JsonLd.tsx"),
      "utf8",
    );
    expect(jsonLd).toContain('type="application/ld+json"');
  });
});

describe("step 3's wallet probe, the one other inline script (spec 004 §14 A-orchestrator-2026-12-09o)", () => {
  const sources = sourceFilesUnder(resolve(repoRoot, "src"));
  const probe = (methods: Parameters<typeof WalletProbe>[0]["methods"]) =>
    renderToStaticMarkup(<WalletProbe methods={methods} nonce="bm9uY2U=" />);
  const body = (html: string) =>
    /<script[^>]*>([\s\S]*?)<\/script>/u.exec(html)?.[1];

  it("is one nonced script whose body is constant; the flags ride on its own data- attribute", () => {
    const allOn = probe({ applePay: true, googlePay: true, link: true });
    const linkOnly = probe({ applePay: false, googlePay: false, link: true });
    for (const html of [allOn, linkOnly]) {
      expect(html.match(/<script/gu)).toHaveLength(1);
      expect(html).toContain(' nonce="bm9uY2U="');
      expect(body(html)).toBe(WALLET_PROBE_SCRIPT);
    }
    expect(allOn).toContain(
      `${WALLET_FLAGS_ATTRIBUTE}="apple-pay google-pay link"`,
    );
    expect(linkOnly).toContain(`${WALLET_FLAGS_ATTRIBUTE}="link"`);
  });

  it("is rendered by checkout step 3's express area alone", () => {
    expect(
      sources
        .filter((file) => readFileSync(file, "utf8").includes("<WalletProbe"))
        .map((file) => relative(repoRoot, file)),
    ).toStrictEqual(["src/app/[locale]/(checkout)/_views/PayStep.tsx"]);
  });

  it("is the only payment-capability probe: never in the consent bootstrap, nowhere else in `src/`", () => {
    const probing = /ApplePaySession|PaymentRequest|canMakePayment/u;
    expect(CONSENT_BOOTSTRAP_SCRIPT).not.toMatch(probing);
    expect(WALLET_PROBE_SCRIPT).toMatch(probing);
    expect(
      sources
        .filter((file) => probing.test(readFileSync(file, "utf8")))
        .map((file) => relative(repoRoot, file)),
    ).toStrictEqual(["src/modules/ui/checkout/payment/express-controller.ts"]);
  });
});
