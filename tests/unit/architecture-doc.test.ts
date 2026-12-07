/**
 * AC-3 (the "and `docs/architecture.md` lists the same set" half) and AC-30 (TASK-012).
 *
 * `docs/architecture.md` is the one document an implementer or a reviewer reads before touching a
 * module, and `plan/12` §9 makes it a deliverable that "any spec adding a module updates". A doc
 * that says eleven modules while the tree has twelve is worse than no doc, so the module table is
 * checked against the *same* manifest `pnpm check-layout` enforces (`scripts/check-layout.ts`)
 * and against the owning-spec comment in each module's public barrel. Drift in either
 * direction fails here.
 *
 * The Mermaid block and the deferred-decision list are asserted too: they are the AC-30 clauses
 * and the place §7/§8 of spec 001 send the 003/004 implementers looking for their removal items.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  CONFIG_FILES,
  MODULES,
  REQUIRED_DIRS,
} from "../../scripts/check-layout.ts";
import { parseTables } from "../../scripts/tasks-open-decisions.ts";

const repoRoot = resolve(__dirname, "../..");
const doc = readFileSync(resolve(repoRoot, "docs/architecture.md"), "utf8");

/** The one table whose first column is the module name. */
const moduleTable = parseTables(doc).find(
  (table) => table.header[0] === "Module",
);
const moduleRows = moduleTable?.rows ?? [];

/** The owning-spec sentence from a module's public barrel; the doc repeats it verbatim. */
function ownedBy(module: string): string {
  const barrel = readFileSync(
    resolve(repoRoot, `src/modules/${module}/index.ts`),
    "utf8",
  );
  const match = /Owned by: ([^*]+?)\./.exec(barrel);
  if (match?.[1] === undefined) {
    throw new Error(
      `src/modules/${module}/index.ts has no "Owned by:" comment`,
    );
  }
  return match[1];
}

describe("docs/architecture.md (AC-30)", () => {
  it("contains a mermaid diagram", () => {
    expect(doc).toMatch(/```mermaid\n[\s\S]+?```/);
  });

  it("diagrams the plan/01 §1 system overview: buyer, app, and every dependency", () => {
    const mermaid = /```mermaid\n([\s\S]+?)```/.exec(doc)?.[1] ?? "";
    for (const node of [
      "Buyer",
      "Googlebot",
      "Vercel",
      "Neon",
      "R2",
      "Stripe",
      "Mollie",
      "Resend",
      "pg-boss",
      "Sentry",
      "florist",
    ]) {
      expect(mermaid.toLowerCase(), node).toContain(node.toLowerCase());
    }
  });

  it("has no Supabase node (spec 002 AC-33: Neon and R2 replaced it, ADR-0015)", () => {
    const mermaid = /```mermaid\n([\s\S]+?)```/.exec(doc)?.[1] ?? "";
    expect(mermaid.toLowerCase()).not.toContain("supabase");
  });

  it("has a module table with the four documented columns", () => {
    expect(moduleTable?.header).toEqual([
      "Module",
      "Responsibility (`plan/01` §5)",
      "Owned by spec",
      "Status",
    ]);
    expect(moduleTable?.malformed).toEqual([]);
  });

  it("lists exactly the modules of the check-layout manifest", () => {
    expect(moduleRows).toHaveLength(MODULES.length);
    expect(moduleRows.map((cells) => cells[0])).toEqual(
      MODULES.map((module) => `\`${module}\``),
    );
  });

  it("repeats each barrel's owning spec, so the two cannot drift", () => {
    for (const [index, module] of MODULES.entries()) {
      expect(moduleRows[index]?.[2], module).toBe(ownedBy(module));
    }
  });

  it("gives every module a responsibility and a status", () => {
    for (const cells of moduleRows) {
      expect(cells[1], cells[0]).not.toBe("");
      expect(cells[3], cells[0]).not.toBe("");
    }
  });

  it("states the rule that a spec adding a module updates the table and the manifest", () => {
    expect(doc).toContain("scripts/check-layout.ts");
    expect(doc.toLowerCase()).toContain("adds a module");
  });

  it("lists the same tree as the check-layout manifest (AC-3)", () => {
    for (const dir of REQUIRED_DIRS) expect(doc, dir).toContain(dir);
  });

  it("lists the config modules of the check-layout manifest (TASK-033)", () => {
    for (const file of CONFIG_FILES) {
      expect(doc, file).toContain(file.replace("src/config/", ""));
    }
  });

  it("records the deferred decisions with the spec that lifts each", () => {
    const deferred = doc.slice(doc.indexOf("## 4."));
    const table = deferred.slice(
      deferred.indexOf("| Decision |"),
      deferred.indexOf("## 5."),
    );
    // A wrapped row continues on lines that do *not* start with `|`, so one chunk is one row.
    const rows = table.split("\n|");
    for (const [item, spec] of [
      ["No browser Sentry SDK", "spec 013"],
    ] as const) {
      const row = rows.find((candidate) => candidate.includes(item));
      expect(row, item).toBeDefined();
      expect(row, item).toContain(spec);
    }
  });

  /**
   * TASK-097 (spec 040 AC-1 / AC-2) discharged the `deploymentEnvironment()` Railway caveat: the
   * environment is keyed on an explicit `APP_ENV` rather than on the platform's own variable, which
   * is exactly what the row named as the thing that would lift it. Same inverse assertion as the
   * CSP row below — what is pinned is that the row is *gone* and that the facts it carried survive
   * in prose: the function that replaced it, the host-independent key, the gate that keeps the
   * abstraction honest, and the ADR whose cutover it was blocking.
   */
  describe("§4 no longer defers the deployment environment (spec 040 AC-1)", () => {
    const deferred = doc.slice(doc.indexOf("## 4."));
    const table = deferred.slice(
      deferred.indexOf("| Decision |"),
      deferred.indexOf("## 5."),
    );

    it("has no deferred row for the deployment environment", () => {
      expect(table).not.toContain("deploymentEnvironment()");
      expect(table).not.toContain("Railway caveat");
    });

    it("records the discharge with its date, its task and its mechanism", () => {
      expect(deferred).toContain(
        "discharged, not deferred** (2026-09-16, TASK-097",
      );
      expect(deferred).toContain("appEnvironment(source)");
      expect(deferred).toContain("hostPlatform()");
      expect(deferred).toContain("pnpm check:no-vercel-env");
      expect(deferred).toContain("ADR-0012");
    });
  });

  /**
   * Spec 002 AC-2 (TASK-013) discharged the placeholder-env row: the escape hatch that let
   * `.env.example` values pass validation in a deployed environment is deleted from the schema,
   * `.env.example`, the Vercel runbook and both Vercel environments, now that Neon and R2 provide
   * real values. What is pinned is the *absence* of the row and of the key, the same inverse
   * assertion TASK-046's CSP row uses below.
   */
  it("§4 no longer defers the placeholder env hatch (spec 002 AC-2)", () => {
    expect(doc).not.toContain("ALLOW_PLACEHOLDER_ENV");
    const deferred = doc.slice(doc.indexOf("## 4."));
    expect(deferred).not.toContain("placeholder");
  });

  /**
   * TASK-046 discharged the "CSP with nonces" row. The inverse assertion replaces it, the same way
   * TASK-034's `lang` row was replaced by the assertion of its absence: what is pinned now is that
   * the row is gone, that the decision it deferred is recorded as ADR-0016, and that the two facts
   * spec 001 left with it — the `vercel.live` allowance and `plan/01` §9's superseded "nonces"
   * sentence — are stated rather than dropped.
   */
  describe("§4 no longer defers the CSP (spec 004 AC-23)", () => {
    const deferred = doc.slice(doc.indexOf("## 4."));

    it("has no deferred row for the CSP", () => {
      const rows = deferred
        .split("\n")
        .filter((line) => line.startsWith("| **"));
      for (const row of rows) expect(row).not.toContain("CSP");
      expect(deferred).not.toContain("CSP with nonces** — no");
    });

    it("points at ADR-0016 and names the header that ships instead", () => {
      expect(deferred).toContain("ADR-0016");
      expect(deferred).toContain("Content-Security-Policy-Report-Only");
      expect(deferred).toContain("src/lib/csp.ts");
      expect(deferred).toContain("CSP_REPORT_ONLY=false");
    });

    it("keeps the vercel.live position and the superseded plan/01 §9 sentence on the record", () => {
      expect(deferred).toContain("vercel.live");
      expect(deferred).toMatch(/preview/);
      expect(deferred).toMatch(/superseded, not edited/);
      expect(deferred).toContain("'strict-dynamic'");
    });
  });

  /**
   * TASK-046: §2 must record the zod removal it performed, with the measured numbers — both
   * halves of it. `/review 26` found the first half reported as the whole, so the second (the
   * lazily fetched island chunk) is pinned here by name: a §2 that documents only the
   * `global-error` narrowing is the state the review rejected.
   */
  it("records the global-error import narrowing and the zod removal (§2)", () => {
    const section = doc.slice(
      doc.indexOf("## 2. Repository layout"),
      doc.indexOf("## 3. Modules"),
    );
    expect(section).toContain("@/modules/i18n/error-document");
    expect(section).toContain("src/config/locales.data.ts");
    // The browser-measured Brotli totals of `/` and of a locale document, in bytes.
    expect(section).toContain("116 393");
    expect(section).toContain("129 638");
    expect(section).toContain("next/dynamic");
    expect(section).toContain("i18n-hints-zod-free.test.ts");
  });

  /**
   * TASK-085, the same rule as TASK-046's assertion above: §2 records what the client graph costs
   * with the **measured** numbers, so a later change that reintroduces a provider or a catalogue
   * import has to edit a documented figure rather than quietly grow a chunk.
   */
  it("records the provider and catalogue removal with its measured numbers (§2)", () => {
    const section = doc.slice(
      doc.indexOf("## 2. Repository layout"),
      doc.indexOf("## 3. Modules"),
    );
    expect(section).toContain("error-copy.data.ts");
    expect(section).toContain("NextIntlClientProvider");
    // The Brotli totals after the removal, in bytes: `/` and a locale document.
    expect(section).toContain("116 778");
    expect(section).toContain("122 360");
    expect(section).toContain("client-message-graph.test.ts");
    expect(section).toContain("client-js-budget.spec.ts");
  });

  /**
   * The inverse of the spec 001 assertion this replaces (TASK-034): spec 003 §2 required the
   * `lang` literal and its deferred-decision row to disappear together, and AC-32 (TASK-043)
   * re-checks that neither came back. The row is gone, so what is pinned now is its absence and
   * the document shape that replaced it (spec 003 §5.3's "recorded in `docs/architecture.md` §2").
   */
  it("no longer defers the locale literal, and records the chosen document shape (AC-6)", () => {
    expect(doc).not.toContain('lang="en"');
    expect(doc).not.toContain("src/app/(chooser)/layout.tsx");
    expect(doc).toContain("src/lib/root-redirect.ts");
    expect(doc).toContain("src/app/[locale]/layout.tsx");
    for (const group of ["(marketing)", "(shop)", "(checkout)", "(account)"]) {
      expect(doc, group).toContain(group);
    }
  });

  /**
   * `/review 15`: §2 must record the shape that *shipped*, not the one spec 003 §5.3 recommended
   * and the implementation rejected. The shipped shape is a pass-through `src/app/layout.tsx`
   * plus one document per leaf, the 404 among them, so all three are named here; the phrase "two
   * root layouts" is allowed only inside the paragraph that explains why that shape was rejected.
   */
  describe("§2 document shape", () => {
    const section = doc.slice(
      doc.indexOf("## 2. Repository layout"),
      doc.indexOf("## 3. Modules"),
    );

    it("names src/app/layout.tsx as the pass-through root that renders no document", () => {
      expect(section).toContain("src/app/layout.tsx");
      expect(section).toMatch(/pass-through root/i);
      expect(section).toMatch(/renders no document/i);
      expect(section).toContain("noindex,nofollow");
    });

    it("names the documents, the 404 included, and `/` as a redirect with none (spec 003 §14 A16)", () => {
      expect(section).toMatch(/`\/` has \*\*no document\*\*/u);
      expect(section).not.toContain("src/app/(chooser)/");
      for (const file of [
        "src/app/[locale]/layout.tsx",
        "src/app/not-found.tsx",
      ]) {
        expect(section, file).toContain(file);
      }
    });

    it("mentions the two-root-layout shape only as the rejected one", () => {
      const paragraphs = section
        .split(/\n\s*\n/)
        .filter((paragraph) => paragraph.includes("two root layouts"));
      expect(paragraphs.length).toBeGreaterThan(0);
      for (const paragraph of paragraphs) {
        expect(paragraph, paragraph.slice(0, 60)).toMatch(/rejected/i);
        expect(paragraph, paragraph.slice(0, 60)).toContain("Next 16.3.4");
      }
    });

    it("records the central dynamicParams = false gate on the [locale] layout", () => {
      // TASK-035 replaced TASK-034's per-page obligation with one export on the layout; the doc
      // must say where the gate lives, not merely that one is needed.
      expect(section).toContain("dynamicParams = false");
      expect(section).toMatch(/x-default/);
      expect(section).toMatch(/duplicate/i);
      expect(section).toMatch(/exported once/i);
      expect(section).toContain("src/app/[locale]/layout.tsx");
    });

    it("names the global 500 document and the every-document title rule (AC-25)", () => {
      expect(section).toContain("src/app/global-error.tsx");
      expect(section).toMatch(/non-empty localised `<title>`/);
    });
  });
});
