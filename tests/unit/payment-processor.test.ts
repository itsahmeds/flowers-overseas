/**
 * Spec 014 AC-1 and AC-20 (TASK-501): `processorFor`'s eight-row truth table over the two flags
 * and the registered step, its two-parameter signature, its blindness to everything about the
 * buyer, the only readers of the two flags; `providerColumn` writes `airwallex` for the Airwallex
 * adapter; the provider error counter raises one `payment.provider_unavailable` per window and
 * touches no flag.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

const flags = vi.hoisted(() => ({
  airwallex: false,
  fallback: new Set<string>(),
  reads: [] as string[],
}));
vi.mock("@/lib/flags", () => ({
  isEnabled: (key: string, scope?: { kind: string; ref: string }) => {
    flags.reads.push(scope === undefined ? key : `${key}@${scope.ref}`);
    return Promise.resolve(
      key === "payments.airwallex"
        ? flags.airwallex
        : key === "payments.fallback" &&
            scope !== undefined &&
            flags.fallback.has(scope.ref),
    );
  },
}));

import { demoPaymentStep } from "../../src/modules/checkout/payment-step.ts";
import {
  createProviderErrorCounter,
  PROVIDER_ERROR_WINDOW_MS,
} from "../../src/modules/payments/availability.ts";
import { FakePaymentProvider } from "../../src/modules/payments/fake";
import {
  boundProvider,
  processorFor,
  processorForDestinations,
  providerColumn,
  providerFor,
  ProviderNotRegistered,
  setAirwallexStep,
} from "../../src/modules/payments/processor.ts";
import type { PaymentProvider } from "../../src/modules/payments/provider.ts";

const step = { ...demoPaymentStep, mode: "test" as const };

afterEach(() => {
  flags.airwallex = false;
  flags.fallback.clear();
  flags.reads.length = 0;
  setAirwallexStep("test", null);
  setAirwallexStep("live", null);
});

describe("processorFor (AC-1)", () => {
  const rows = [
    [false, false, false],
    [false, false, true],
    [false, true, false],
    [false, true, true],
    [true, false, false],
    [true, false, true],
    [true, true, false],
    [true, true, true],
  ] as const;
  for (const [fallback, airwallex, registered] of rows) {
    const expected =
      fallback && airwallex && registered ? "airwallex" : "stripe";
    it(`fallback ${String(fallback)}, switch ${String(airwallex)}, step ${String(registered)} -> ${expected}`, async () => {
      if (fallback) flags.fallback.add("PL");
      flags.airwallex = airwallex;
      if (registered) setAirwallexStep("test", step);
      expect(await processorFor("PL", "test")).toBe(expected);
      // The scope is the destination, and only for that mode's step.
      expect(await processorFor("DE", "test")).toBe("stripe");
      expect(await processorFor("PL", "live")).toBe("stripe");
    });
  }

  it("takes exactly two parameters: a third does not compile", async () => {
    expect(processorFor.length).toBe(2);
    // @ts-expect-error spec 014 AC-1: no buyer, request, header or card parameter exists.
    await processorFor("PL", "test", { "cf-ipcountry": "GB" });
  });

  it("a mixed basket stays on Stripe; an all-switched basket goes to Airwallex", async () => {
    flags.airwallex = true;
    flags.fallback.add("PL");
    setAirwallexStep("test", step);
    expect(await processorForDestinations(["PL", "PL"], "test")).toBe(
      "airwallex",
    );
    expect(await processorForDestinations(["PL", "DE"], "test")).toBe("stripe");
    expect(await processorForDestinations([], "test")).toBe("stripe");
  });

  it("reads the fallback flag at the destination's country scope and nothing else", async () => {
    flags.airwallex = true;
    setAirwallexStep("test", step);
    await processorFor("PL", "test");
    expect(flags.reads).toEqual(["payments.airwallex", "payments.fallback@PL"]);
  });

  it("source scan: only processor.ts (and spec 012's flag pages and registry) name the two flags", () => {
    const root = join(__dirname, "../../src");
    const files: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(entry)) files.push(path);
      }
    };
    walk(root);
    const readers = files
      .filter((file) =>
        /["'`]payments\.(fallback|airwallex)["'`]/.test(
          readFileSync(file, "utf8"),
        ),
      )
      .map((file) => file.slice(root.length + 1))
      .sort();
    expect(readers).toEqual([
      // Spec 012's flags page names both in its confirm-text table (AC-1 allows it).
      "app/admin/(signed-in)/flags/page.tsx",
      "config/feature-flags.ts",
      "modules/payments/monitor.ts",
      "modules/payments/processor.ts",
    ]);
  });
});

describe("binding (AC-3, the TASK-500 carry-forward)", () => {
  const fake = new FakePaymentProvider({ namespace: "unit" });
  const airwallex = {
    ...fake,
    name: "airwallex",
  } as unknown as PaymentProvider;

  it("writes airwallex for the Airwallex adapter and stripe for Stripe or the fake", () => {
    expect(providerColumn(airwallex)).toBe("airwallex");
    expect(providerColumn(fake)).toBe("stripe");
  });

  it("serves a row by its own provider: injected resolver, else the injected provider, else the registry", () => {
    expect(boundProvider({ provider: fake }, "stripe")).toBe(fake);
    expect(
      boundProvider({ provider: fake, providers: () => airwallex }, "stripe"),
    ).toBe(airwallex);
    expect(() => boundProvider({ provider: fake }, "paypal")).toThrow(
      ProviderNotRegistered,
    );
    expect(() => providerFor("mollie")).toThrow(ProviderNotRegistered);
  });
});

describe("payment.provider_unavailable (AC-20)", () => {
  const T = new Date("2026-11-20T10:00:00.000Z");
  const at = (seconds: number) => new Date(T.getTime() + seconds * 1000);

  function counter() {
    const raised: { alert: string; fields: unknown; fingerprint: unknown }[] =
      [];
    const c = createProviderErrorCounter((alert, fields, options) => {
      raised.push({ alert, fields, fingerprint: options?.fingerprint });
    });
    return { c, raised };
  }

  it("two errors raise nothing; the third within five minutes raises one; a fourth adds none", () => {
    const { c, raised } = counter();
    expect(c.record("stripe", at(0))).toBe(false);
    expect(c.record("stripe", at(60))).toBe(false);
    expect(raised).toEqual([]);
    expect(c.record("stripe", at(120))).toBe(true);
    expect(c.record("stripe", at(180))).toBe(false);
    expect(raised).toEqual([
      {
        alert: "payment.provider_unavailable",
        fields: { provider: "stripe", errors: 3 },
        fingerprint: ["payment.provider_unavailable", "stripe"],
      },
    ]);
  });

  it("three errors spread over six minutes raise nothing; each processor counts its own", () => {
    const { c, raised } = counter();
    c.record("stripe", at(0));
    c.record("stripe", at(180));
    c.record("stripe", at(360));
    c.record("airwallex", at(361));
    c.record("airwallex", at(362));
    expect(raised).toEqual([]);
    expect(PROVIDER_ERROR_WINDOW_MS).toBe(300_000);
  });
});
