/**
 * T-39 and T-41 (spec 041 §14 A-founder-2026-10-23, AC-37, AC-40; ADR-0021; TASK-559).
 *
 * T-39's unit half: no public module reads a person's name, and the US EIN, set through the
 * environment, reaches no view model, no JSON-LD node and no log line. The message and content
 * name scans and the `{representativeName}` parse failure are `tests/unit/legal-pages.test.tsx`'s
 * "AC-37 (content half)" block; the built-HTML scan is the e2e half (CI).
 *
 * T-41: the RoPA opens with the controller block, `.env.example` lists `COMPANY_US_EIN` with no
 * value, and the env schema takes `NN-NNNNNNN` only. The `company.ts` header assertion is in
 * `tests/unit/company-config.test.ts`.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { COMPANY } from "../../src/config/company.ts";
import { serverEnvSchema } from "../../src/lib/env.schema.ts";
import { infoPageView } from "../../src/modules/content/index.ts";
import { organization } from "../../src/modules/seo/index.ts";
import { consentView } from "../../src/modules/ui/consent/consentView.ts";
import { footerView } from "../../src/modules/ui/layout/footerView.ts";

const ROOT = resolve(__dirname, "../..");
const EIN = "12-3456789";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(?:ts|tsx)$/u.test(name) ? [path] : [];
  });
}

describe("T-39 / AC-37: no person's name and no EIN on a public surface", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("no public module reads `representative`", () => {
    const publicDirs = [
      "src/app/[locale]",
      "src/modules/ui",
      "src/modules/content",
      "src/modules/seo",
      "src/modules/catalog",
    ];
    const readers = publicDirs
      .flatMap((dir) => sourceFiles(resolve(ROOT, dir)))
      .filter((path) =>
        /\.representative\b|\[\s*["']representative["']\s*\]|\{\s*[^}]*\brepresentative\b[^}]*\}\s*=\s*(?:company|COMPANY)\b/u.test(
          readFileSync(path, "utf8"),
        ),
      )
      .map((path) => path.slice(ROOT.length + 1));
    expect(readers).toEqual([]);
  });

  it("only the env schema reads COMPANY_US_EIN; the contract module names it as a key", () => {
    const readers = sourceFiles(resolve(ROOT, "src"))
      .filter((path) =>
        /COMPANY_US_EIN\s*[:\]]|\.COMPANY_US_EIN\b|["']COMPANY_US_EIN["']/u.test(
          readFileSync(path, "utf8"),
        ),
      )
      .map((path) => path.slice(ROOT.length + 1))
      .sort();
    expect(readers).toEqual(["src/lib/env.schema.ts", "src/lib/railway.ts"]);
  });

  it("with the EIN set, no view model, JSON-LD node or log line carries it", () => {
    vi.stubEnv("COMPANY_US_EIN", EIN);
    const lines: string[] = [];
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        lines.push(JSON.stringify(args));
      });
    }
    const translate = (key: string) => key;
    const surfaces = [
      footerView("en"),
      infoPageView("about", "en"),
      infoPageView("help", "en"),
      organization(COMPANY, { baseUrl: "https://flowersoverseas.com" }),
      consentView(translate),
      COMPANY,
    ];
    expect(JSON.stringify(surfaces)).not.toContain(EIN);
    expect(JSON.stringify(surfaces)).not.toContain("3456789");
    expect(lines.join("\n")).not.toContain(EIN);
  });
});

describe("T-41 / AC-40: the records", () => {
  it("the RoPA opens with the controller block: the LLC, both representatives not appointed, ADR-0021", () => {
    const ropa = readFileSync(resolve(ROOT, "docs/compliance/ropa.md"), "utf8");
    const firstHeading = ropa.indexOf("\n## ");
    const block = ropa.slice(
      firstHeading,
      ropa.indexOf("\n## ", firstHeading + 1),
    );
    expect(block).toMatch(/^\n## Controller/u);
    for (const fact of [
      "Flowers Overseas LLC",
      "Wyoming Secretary of State",
      "2026-002113883",
      "30 N Gould St Ste R, Sheridan, WY 82801",
      "+1 (213) 592-5150",
      "ADR-0021",
    ]) {
      expect(block, fact).toContain(fact);
    }
    expect(block.match(/not appointed/giu)).toHaveLength(2);
    expect(block).not.toMatch(/Hameed|Tahoor|Sheikh/u);
    // Clause 7d: the DPAs accepted before the LLC existed.
    expect(ropa).toMatch(/before Flowers Overseas LLC existed/u);
  });

  it(".env.example lists COMPANY_US_EIN with no value", () => {
    const example = readFileSync(resolve(ROOT, ".env.example"), "utf8");
    expect(example).toMatch(/^COMPANY_US_EIN=$/mu);
  });

  it("the env schema takes an optional NN-NNNNNNN EIN and nothing else", () => {
    const ein = serverEnvSchema.shape.COMPANY_US_EIN;
    expect(ein.safeParse(EIN).success).toBe(true);
    expect(ein.safeParse(undefined).success).toBe(true);
    expect(ein.safeParse("").success).toBe(true);
    for (const bad of ["123456789", "12-345678", "AB-1234567", "12 3456789"]) {
      expect(ein.safeParse(bad).success, bad).toBe(false);
    }
  });
});
