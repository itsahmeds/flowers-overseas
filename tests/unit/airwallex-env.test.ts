/**
 * The `AIRWALLEX_*` group (spec 014 §5.2 "Environment variables", AC-10, T-10; TASK-500).
 */
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  AIRWALLEX_KEYS,
  airwallexConfig,
  airwallexEnvIssues,
} from "../../src/lib/env.airwallex.ts";
import { ENV_KEYS } from "../../src/lib/env.schema.ts";
import { airwallexProviderFromEnv } from "../../src/modules/payments/provider-env.ts";

const APP_ENVS = [
  "development",
  "test",
  "preview",
  "staging",
  "production",
] as const;

function group(mode: string): Record<string, string> {
  return {
    AIRWALLEX_ENV: mode,
    AIRWALLEX_CLIENT_ID: "placeholder-client-id",
    AIRWALLEX_API_KEY: "placeholder-api-key",
    AIRWALLEX_WEBHOOK_SECRET: "placeholder-webhook-secret",
  };
}

describe("all four or none", () => {
  it("none set: no issue and no config, in every APP_ENV", () => {
    for (const appEnv of APP_ENVS) {
      expect(airwallexEnvIssues({}, appEnv)).toEqual([]);
      expect(airwallexConfig({}, appEnv)).toBeNull();
      expect(
        airwallexEnvIssues(
          { AIRWALLEX_ENV: "  ", AIRWALLEX_API_KEY: "" },
          appEnv,
        ),
      ).toEqual([]);
    }
  });

  it("every partial set is refused, naming each missing key and never a value", () => {
    const full = group("demo");
    for (let mask = 1; mask < 15; mask += 1) {
      const source = Object.fromEntries(
        AIRWALLEX_KEYS.filter((_key, index) => (mask >> index) & 1).map(
          (key) => [key, full[key] ?? ""],
        ),
      );
      for (const appEnv of APP_ENVS) {
        const issues = airwallexEnvIssues(source, appEnv);
        expect(issues.map((issue) => issue.key).sort()).toEqual(
          AIRWALLEX_KEYS.filter((key) => !(key in source)).sort(),
        );
        expect(JSON.stringify(issues)).not.toContain("placeholder-");
        expect(airwallexConfig(source, appEnv)).toBeNull();
      }
    }
  });
});

describe("the environment matrix", () => {
  it("prod only in production; demo everywhere but production", () => {
    for (const appEnv of APP_ENVS) {
      const prodIssues = airwallexEnvIssues(group("prod"), appEnv);
      const demoIssues = airwallexEnvIssues(group("demo"), appEnv);
      if (appEnv === "production") {
        expect(prodIssues).toEqual([]);
        expect(demoIssues.map((issue) => issue.key)).toEqual(["AIRWALLEX_ENV"]);
        expect(airwallexConfig(group("prod"), appEnv)).toMatchObject({
          environment: "prod",
        });
      } else {
        expect(prodIssues.map((issue) => issue.key)).toEqual(["AIRWALLEX_ENV"]);
        expect(demoIssues).toEqual([]);
        expect(airwallexConfig(group("demo"), appEnv)).toEqual({
          environment: "demo",
          clientId: "placeholder-client-id",
          apiKey: "placeholder-api-key",
          webhookSecret: "placeholder-webhook-secret",
        });
      }
    }
  });

  it("any other AIRWALLEX_ENV value is refused", () => {
    for (const mode of ["sandbox", "PROD", "live", "Demo"]) {
      expect(
        airwallexEnvIssues(group(mode), "staging").map((issue) => issue.key),
      ).toEqual(["AIRWALLEX_ENV"]);
    }
  });
});

describe("wiring", () => {
  it("the four keys are in the env contract and in .env.example with no value", () => {
    const example = readFileSync(".env.example", "utf8");
    for (const key of AIRWALLEX_KEYS) {
      expect(ENV_KEYS).toContain(key);
      expect(example).toMatch(new RegExp(`^${key}=$`, "m"));
    }
  });

  it("airwallexProviderFromEnv: null with none set or a refused set, an adapter otherwise", () => {
    expect(airwallexProviderFromEnv({ APP_ENV: "staging" })).toBeNull();
    expect(
      airwallexProviderFromEnv({ APP_ENV: "staging", ...group("prod") }),
    ).toBeNull();
    expect(
      airwallexProviderFromEnv({ APP_ENV: "staging", ...group("demo") })?.name,
    ).toBe("airwallex");
  });
});
