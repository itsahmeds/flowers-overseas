/**
 * T-03 / AC-2 (spec 007 §9, §10; TASK-087): `pnpm corridor:check`.
 *
 * The order is the acceptance criterion's: the committed corpus passes, then **one deliberately
 * failing fixture per rule** (nineteen) fails with the file, the field and the rule named, then
 * the published-set summary, then the wiring (`package.json`, CI, `check:no-db`).
 *
 * Three assertions here are the ones worth defending in review:
 *
 *  - **every case's rule set is asserted exactly**, not "contains". A fixture that quietly trips a
 *    second rule is a fixture that could pass for the wrong reason, so a case declares `alsoRules`
 *    with a written reason and this suite holds it to that list.
 *  - **every rule has a case, and every case names a rule that exists.** A nineteenth rule added
 *    without a fixture fails here, which is what keeps AC-2's list and the implementation in step.
 *  - **the committed corpus is checked as committed** — no fixture corpus, no temp directory. The
 *    guide that ships is the guide the gate runs on, and every fixture is a one-field overlay on
 *    it, so a reworded Poland guide cannot leave a stale fixture passing.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";
import { parse } from "yaml";

import {
  parseCorridorContent,
  splitCorridorFile,
} from "../../src/modules/geo/content/parse.ts";
import { RELATED_MAX } from "../../src/modules/geo/content/schemas.ts";
import {
  COUNTRY_VOCABULARY,
  CORRIDOR_CHECK_RULES,
  type CorridorCheckRule,
  type CorridorCorpus,
  CountryVocabularySchema,
  GUIDE_SECTIONS_MIN,
  SHINGLE_DISTINCTNESS_MIN,
  SHINGLE_SIZE,
  checkCorridorCorpus,
  corridorCheckExitCode,
  corridorSummary,
  corridorSummaryRows,
  formatCorridorProblems,
  guideOnlyDestinations,
  guideSectionCount,
  mergeNames,
  otherCountryProblems,
  parseCheckRecord,
  readCorridorCheckCorpus,
  shingleDistinctness,
  shinglesOf,
} from "../../scripts/corridor-check.ts";
import {
  CORRIDOR_CHECK_CASES,
  type CorridorCheckCase,
  applyCorridorCheckCase,
} from "../../scripts/corridor-check-cases.ts";
import { SCANNED_PATHS } from "../../scripts/check-no-db-imports.ts";
import { SPEC_051_CASES } from "../fixtures/corridor-check/cases-051.ts";
import {
  CHECKED_RECORD,
  NO_TABLE_RECORD,
  OPEN_RECORD,
  UNKNOWN_STATUS_RECORD,
  confirmedWithout,
} from "../fixtures/corridor-check/check-records.ts";
import {
  NEW_DESTINATIONS,
  PRICED_SEVEN,
  VOCABULARY_28,
  names28,
  registry28,
} from "../fixtures/corridor-check/destinations-28.ts";

const repoRoot = resolve(__dirname, "../..");
const corpus = readCorridorCheckCorpus(repoRoot);

/** The rules a case's problem list actually trips, de-duplicated, in rule order. */
function rulesOf(
  problems: readonly { rule: CorridorCheckRule }[],
): CorridorCheckRule[] {
  return CORRIDOR_CHECK_RULES.filter((rule) =>
    problems.some((problem) => problem.rule === rule),
  );
}

describe("the committed corpus passes (AC-2)", () => {
  it("has no problem in any of the nineteen rules", () => {
    const problems = checkCorridorCorpus(corpus);
    expect(formatCorridorProblems(problems)).toBe("");
    expect(corridorCheckExitCode(problems)).toBe(0);
  });

  it("is not empty — a clean run over nothing would prove nothing", () => {
    expect(corpus.files.length).toBeGreaterThan(0);
  });

  it("reports one line per problem, naming file, rule and field", () => {
    const machineDrafted = CORRIDOR_CHECK_CASES.find(
      (testCase) => testCase.rule === "source-human",
    );
    if (machineDrafted === undefined) throw new Error("missing case");
    const problems = checkCorridorCorpus({
      files: applyCorridorCheckCase(corpus.files, machineDrafted),
      names: corpus.names,
    });
    const line = formatCorridorProblems(problems).split("\n")[0] ?? "";
    expect(line).toMatch(
      /^content\/corridors\/en\/pl-guide\.md: \[source-human\] `source`/u,
    );
  });
});

describe("one deliberately failing fixture per rule (T-03)", () => {
  it("covers all twenty-one rules, once each (spec 007's nineteen, spec 051's two)", () => {
    expect([
      ...CORRIDOR_CHECK_CASES.map((testCase) => testCase.rule),
      ...SPEC_051_CASES.map((testCase) => testCase.rule),
    ]).toStrictEqual([...CORRIDOR_CHECK_RULES]);
  });

  it.each(
    CORRIDOR_CHECK_CASES.map((testCase) => [testCase.rule, testCase] as const),
  )("%s fails with its rule named", (rule, testCase) => {
    const problems = checkCorridorCorpus({
      files: applyCorridorCheckCase(corpus.files, testCase),
      names: corpus.names,
    });
    const named = problems.filter((problem) => problem.rule === rule);
    expect(
      named.length,
      `${rule} tripped nothing; the gate said: ${formatCorridorProblems(problems)}`,
    ).toBeGreaterThan(0);
    expect(named.map((problem) => problem.message).join("\n")).toContain(
      testCase.expect,
    );
    for (const problem of named) {
      expect(problem.file).toMatch(/^content\/corridors\//u);
      expect(problem.field.length).toBeGreaterThan(0);
    }
    expect(rulesOf(problems)).toStrictEqual(
      CORRIDOR_CHECK_RULES.filter(
        (candidate) =>
          candidate === rule || (testCase.alsoRules ?? []).includes(candidate),
      ),
    );
    expect(corridorCheckExitCode(problems)).toBe(1);
  });

  it("explains every second rule it trips", () => {
    for (const testCase of CORRIDOR_CHECK_CASES) {
      if ((testCase.alsoRules ?? []).length > 0) {
        expect(testCase.why.length, testCase.rule).toBeGreaterThan(40);
      }
    }
  });
});

/**
 * **The second branch of three rules** (TASK-143). One case per rule is pinned above, but these
 * rules report from two places and the pinned case reaches one: neutering the other left all 54
 * cases green. `seoTitle` and `seoDescription` can be over-long *or absent*; another destination
 * can be *named* or appear as a *URL slug* — `rumaenien` is the German ASCII fold of Rumänien, so
 * no name matches it and only the slug branch can. (`related-targets`' "not a destination" branch
 * has no case because it cannot be reached: the parse schema rejects the value first, as `parses`.)
 */
const SECOND_BRANCH_CASES: readonly CorridorCheckCase[] = [
  {
    rule: "seo-title",
    expect: "seoTitle is absent",
    why: "a guide with no authored title falls back to whatever the template writes.",
    file: "en/pl-guide.md",
    ops: [{ op: "unsetField", field: "seoTitle" }],
  },
  {
    rule: "seo-description",
    expect: "seoDescription is absent",
    why: "a guide with no authored description hands the snippet to the crawler.",
    file: "en/pl-guide.md",
    ops: [{ op: "unsetField", field: "seoDescription" }],
  },
  {
    rule: "other-country-in-body",
    expect: "another destination's URL slug `rumaenien` (RO)",
    why: "a pasted link to another destination's page is the fleurop.de failure in URL form.",
    file: "en/pl-guide.md",
    ops: [
      {
        op: "appendBody",
        text: "Some buyers reach us through /de/rumaenien first.",
      },
    ],
  },
];

describe("the second branch of a two-branch rule (TASK-143)", () => {
  it.each(
    SECOND_BRANCH_CASES.map((testCase) => [testCase.expect, testCase] as const),
  )("%s", (_expect, testCase) => {
    const problems = checkCorridorCorpus({
      files: applyCorridorCheckCase(corpus.files, testCase),
      names: corpus.names,
    });
    const named = problems.filter((problem) => problem.rule === testCase.rule);
    expect(
      named.map((problem) => problem.message).join("\n"),
      formatCorridorProblems(problems),
    ).toContain(testCase.expect);
  });
});

/**
 * Rule 5 after spec 007 §14 A4, which replaced the token-multiset overlap with 5-gram shingle
 * distinctness. The metric is asserted three ways: on its arithmetic, on two real guides (which
 * must clear the floor), and on a templated page (which must not).
 */
describe("token-distinctness is 5-gram shingle distinctness (rule 5, §14 A4)", () => {
  it("is the Jaccard distance between the two 5-gram shingle sets", () => {
    expect(SHINGLE_SIZE).toBe(5);
    expect(SHINGLE_DISTINCTNESS_MIN).toBe(0.8);
    // Identical text: every shingle shared, so nothing is distinct.
    expect(shingleDistinctness("a b c d e f", "a b c d e f")).toBe(0);
    // No five-word run in common.
    expect(shingleDistinctness("a b c d e", "f g h i j")).toBe(1);
    // Under five tokens there is no shingle to share, so the union is empty.
    expect(shingleDistinctness("a b c", "a b c")).toBe(1);
    // `a b c d e f` has shingles {a b c d e, b c d e f}; `a b c d e x` has {a b c d e, b c d e x}.
    // One of three union members is shared → 1 − 1/3.
    expect(shingleDistinctness("a b c d e f", "a b c d e x")).toBeCloseTo(
      2 / 3,
      10,
    );
  });

  it("builds contiguous shingles as a set, so a repeated phrase counts once", () => {
    expect([...shinglesOf("a b c d e a b c d e")]).toStrictEqual([
      "a b c d e",
      "b c d e a",
      "c d e a b",
      "d e a b c",
      "e a b c d",
    ]);
  });

  it("scores two genuine guides above the floor and a templated page below it", () => {
    const bodyOf = (path: string): string => {
      const file = corpus.files.find((candidate) => candidate.path === path);
      if (file === undefined) throw new Error(`missing corpus file: ${path}`);
      const split = splitCorridorFile(file.path, file.source);
      if (!split.ok) throw new Error(`does not split: ${path}`);
      return split.body;
    };

    const poland = bodyOf("en/pl-guide.md");
    const germany = bodyOf("en/de-guide.md");
    expect(shingleDistinctness(poland, germany)).toBeGreaterThanOrEqual(
      SHINGLE_DISTINCTNESS_MIN,
    );

    // The templated page: the same guide with the place names swapped, which is the failure
    // plan/02 §1 catalogues. It keeps every sentence, so it shares nearly every shingle.
    const templated = poland
      .replaceAll("Poland", "the Netherlands")
      .replaceAll("Polish", "Dutch");
    expect(shingleDistinctness(poland, templated)).toBeLessThan(
      SHINGLE_DISTINCTNESS_MIN,
    );
  });

  it("measures every committed body against every sibling in its locale", () => {
    for (const locale of ["en", "en-gb"]) {
      const bodies = corpus.files
        .filter((file) => file.path.startsWith(`${locale}/`))
        .map((file) => {
          const split = splitCorridorFile(file.path, file.source);
          if (!split.ok) throw new Error(`does not split: ${file.path}`);
          return split.body;
        });
      expect(bodies).toHaveLength(7);
      for (const own of bodies) {
        for (const other of bodies) {
          if (own === other) continue;
          expect(shingleDistinctness(own, other)).toBeGreaterThanOrEqual(
            SHINGLE_DISTINCTNESS_MIN,
          );
        }
      }
    }
  });

  it("has no trace of the multiset metric it replaced — a dead metric is a second answer", () => {
    const source = readFileSync(
      resolve(repoRoot, "scripts/corridor-check.ts"),
      "utf8",
    );
    expect(source).not.toContain("tokenDistinctness");
    expect(source).not.toContain("TOKEN_DISTINCTNESS_MIN");
  });
});

describe("the rules that need the whole corpus", () => {
  /**
   * Rule 18 after spec 007 §14 A3. The failing fixture above is the free-slot half; this is the
   * other half, and it has to be asserted here because the committed corpus depends on it: `NL`
   * names `FR`, `FR` names `DE`, `ES` and `IT`, and that edge is one-way by parity, not by
   * omission. A gate that failed it would have no clean corpus to accept.
   */
  it("passes a one-way edge whose target is already full (§14 A3)", () => {
    const parsed = corpus.files.flatMap((file) => {
      const result = parseCorridorContent(file.path, file.source);
      return result.ok ? [result.content] : [];
    });
    const netherlands = parsed.find(
      (content) => content.locale === "en" && content.iso2 === "NL",
    );
    const france = parsed.find(
      (content) => content.locale === "en" && content.iso2 === "FR",
    );

    // Non-vacuous: the edge really is one-way, and the target really is full.
    expect(netherlands?.relatedIso2).toContain("FR");
    expect(france?.relatedIso2).not.toContain("NL");
    expect(france?.relatedIso2).toHaveLength(RELATED_MAX);

    expect(
      checkCorridorCorpus(corpus).filter(
        (problem) => problem.rule === "related-targets",
      ),
    ).toStrictEqual([]);
  });

  it("lets the same body under two locales through — those are alternates, not duplicates", () => {
    const problems = checkCorridorCorpus({
      files: applyCorridorCheckCase(corpus.files, {
        rule: "token-distinctness",
        expect: "-",
        why: "an en-gb file inheriting the en body is the hreflang pair of plan/02 §4.2, not a duplicate.",
        file: "en/pl-guide.md",
        as: "en-gb/pl-guide.md",
        ops: [
          {
            op: "setField",
            field: "seoTitle",
            value: "Sending flowers to Poland",
          },
          {
            op: "setField",
            field: "seoDescription",
            value:
              "What flowers mean in Poland and what we can honestly do there today.",
          },
        ],
      }),
      names: corpus.names,
    });
    expect(rulesOf(problems)).toStrictEqual([]);
  });
});

/**
 * Rule 15 in detail, because `/review 63` found it blind to the one destination that has a corpus
 * file. JS `\b` is ASCII-only, so a currency branch ending in `ł` had no trailing boundary and
 * every `129 zł` form walked through the gate; the rule now closes on `(?![\p{L}\p{N}])`. These
 * run through the gate, not against the pattern, so the assertion is the behaviour, not the source.
 */
describe("price-literal is Unicode-aware (rule 15)", () => {
  /** The `price-literal` problems the corpus raises once `sentence` is appended to the guide. */
  function priceProblemsFor(sentence: string): readonly { message: string }[] {
    return checkCorridorCorpus({
      files: applyCorridorCheckCase(corpus.files, {
        rule: "price-literal",
        expect: "price literal",
        why: "a single appended sentence, so the only thing under test is the currency pattern.",
        file: "en/pl-guide.md",
        ops: [{ op: "appendBody", text: sentence }],
      }),
      names: corpus.names,
    }).filter((problem) => problem.rule === "price-literal");
  }

  it.each([
    "Bouquets start at 129 zł.",
    "Bukiety od 129 zł",
    "od 129zł",
    "129 złotych",
    "129 PLN",
    "€29",
    "35 EUR",
    "99 lei",
  ])("catches %j", (sentence) => {
    expect(priceProblemsFor(sentence).length).toBeGreaterThan(0);
  });

  it.each(["8 March", "1 November", "2027", "We wrote this in 2027."])(
    "leaves %j alone — a date is not a price",
    (sentence) => {
      expect(priceProblemsFor(sentence)).toStrictEqual([]);
    },
  );

  it("names the literal it found, so the failure is actionable", () => {
    expect(priceProblemsFor("Bouquets start at 129 zł.")[0]?.message).toContain(
      "`129 zł`",
    );
  });
});

describe("the published-set summary (spec 007 §11, spec 051 §11)", () => {
  const SEVEN = ["DE", "ES", "FR", "IT", "NL", "PL", "RO"];

  it("counts guide files, approved files, open records, existing and indexable pages per launch locale", () => {
    // The founder marked every `en` and `en-gb` guide reviewed on 2026-09-16 (decisions log), so
    // every committed file is approved; `de` and `pl` have no corridor page until a human writes
    // one (plan/02 §12, §13 Q1). Indexable leaves the deployment term out (see the row's doc).
    expect(
      corridorSummaryRows({ ...corpus, isLocaleIndexable: () => true }),
    ).toStrictEqual([
      {
        locale: "en",
        guideFiles: 7,
        approved: 7,
        recordsWithOpenItems: 0,
        existingPages: 7,
        indexablePages: 7,
        countries: SEVEN,
      },
      {
        locale: "en-gb",
        guideFiles: 7,
        approved: 7,
        recordsWithOpenItems: 0,
        existingPages: 7,
        indexablePages: 7,
        countries: SEVEN,
      },
      {
        locale: "de",
        guideFiles: 0,
        approved: 0,
        recordsWithOpenItems: 0,
        existingPages: 0,
        indexablePages: 0,
        countries: [],
      },
      {
        locale: "pl",
        guideFiles: 0,
        approved: 0,
        recordsWithOpenItems: 0,
        existingPages: 0,
        indexablePages: 0,
        countries: [],
      },
    ]);
  });

  it("moves each column on its own term: an open record, an unpublished guide, an edited file, a locale below the bar", () => {
    const registry = registry28().map((country) =>
      country.iso2 === "DE" ? { ...country, guidePublished: false } : country,
    );
    const rows = corridorSummaryRows({
      ...corpus,
      registry,
      files: corpus.files.map((file) =>
        file.path === "en/it-guide.md"
          ? { ...file, source: `${file.source}\nOne more sentence.\n` }
          : file,
      ),
      checkRecords: [{ path: "checks/pl.md", source: OPEN_RECORD }],
      isLocaleIndexable: (locale) => locale === "en",
    });
    expect(rows.slice(0, 2)).toStrictEqual([
      // IT edited: not approved; DE unpublished: not existing; PL has an open record.
      {
        locale: "en",
        guideFiles: 7,
        approved: 6,
        recordsWithOpenItems: 1,
        existingPages: 6,
        indexablePages: 5,
        countries: SEVEN,
      },
      {
        locale: "en-gb",
        guideFiles: 7,
        approved: 7,
        recordsWithOpenItems: 1,
        existingPages: 6,
        indexablePages: 0,
        countries: SEVEN,
      },
    ]);
  });

  it("renders a markdown table with the five counts", () => {
    expect(
      corridorSummary({ ...corpus, isLocaleIndexable: () => true }).split("\n"),
    ).toStrictEqual([
      "| locale | guide files | approved | records with open items | existing pages | indexable pages | countries |",
      "|---|---:|---:|---:|---:|---:|---|",
      "| `en` | 7 | 7 | 0 | 7 | 7 | DE, ES, FR, IT, NL, PL, RO |",
      "| `en-gb` | 7 | 7 | 0 | 7 | 7 | DE, ES, FR, IT, NL, PL, RO |",
      "| `de` | 0 | 0 | 0 | 0 | 0 | - |",
      "| `pl` | 0 | 0 | 0 | 0 | 0 | - |",
    ]);
  });
});

describe("the gate is wired in (AC-2, AC-28)", () => {
  it("is a `pnpm` script", () => {
    const manifest = JSON.parse(
      readFileSync(resolve(repoRoot, "package.json"), "utf8"),
    ) as { scripts: Record<string, string> };
    expect(manifest.scripts["corridor:check"]).toBe(
      "node scripts/corridor-check.ts",
    );
  });

  it("is a CI job on `needs: typecheck`, beside the other content gates", () => {
    const workflow = parse(
      readFileSync(resolve(repoRoot, ".github/workflows/ci.yml"), "utf8"),
    ) as {
      jobs: Record<string, { needs?: string | string[]; steps: unknown[] }>;
    };
    const job = workflow.jobs["corridor-check"];
    expect(job).toBeDefined();
    expect(job?.needs).toBe("typecheck");
    expect(JSON.stringify(job?.steps)).toContain("corridor:check");
  });

  it("is covered by `pnpm check:no-db` (AC-1, T-02)", () => {
    expect([...SCANNED_PATHS]).toContain("src/modules/geo");
    expect([...SCANNED_PATHS]).toContain("scripts/corridor-check.ts");
  });

  it("is documented in the README", () => {
    expect(readFileSync(resolve(repoRoot, "README.md"), "utf8")).toContain(
      "corridor:check",
    );
  });
});

/**
 * Spec 007 §14 A-founder-2026-10-15a, AC-36 / T-37 (TASK-242): `dash-in-head` over the three head
 * fields of a guide. The rule's pinned case above is the em dash in `seoTitle`; these are the other
 * three of AC-36's four fixtures, each named by its file and field (the FAQ item by index).
 */
const DASH_IN_HEAD_CASES: readonly (CorridorCheckCase & {
  readonly field: string;
})[] = [
  {
    rule: "dash-in-head",
    field: "seoDescription",
    expect: "carries an em dash (U+2014)",
    why: "the meta description is head copy too.",
    file: "en/pl-guide.md",
    ops: [
      {
        op: "setField",
        field: "seoDescription",
        value: "What is given in Poland \u2014 and what is never given.",
      },
    ],
  },
  {
    rule: "dash-in-head",
    field: "faq[2].q",
    expect: "carries an em dash (U+2014)",
    why: "a FAQ question is the FAQPage Question.name in the JSON-LD.",
    file: "en/pl-guide.md",
    ops: [
      {
        op: "setFaqQuestion",
        index: 2,
        q: "Can I send flowers to Poland \u2014 on a Sunday?",
      },
    ],
  },
  {
    rule: "dash-in-head",
    field: "seoTitle",
    expect: "carries an em dash (U+2014)",
    why: "the en-gb guides write their own head copy (breaker r1 on PR 266, hole 6).",
    file: "en-gb/pl-guide.md",
    ops: [
      {
        op: "setField",
        field: "seoTitle",
        value: "Send flowers to Poland \u2014 a British guide",
      },
    ],
  },
  {
    rule: "dash-in-head",
    field: "seoDescription",
    expect: "carries a horizontal bar (U+2015)",
    why: "every dash character counts, not only U+2014 (hole 1).",
    file: "en/pl-guide.md",
    ops: [
      {
        op: "setField",
        field: "seoDescription",
        value: "What is given in Poland \u2015 and what is never given.",
      },
    ],
  },
  {
    rule: "dash-in-head",
    field: "seoTitle",
    expect: "carries a spaced hyphen",
    why: "swapping the em dash for a hyphen does not meet the ruling.",
    file: "en/pl-guide.md",
    ops: [
      {
        op: "setField",
        field: "seoTitle",
        value: "Send flowers to Poland - a guide",
      },
    ],
  },
];

describe("spec 007 AC-36: `dash-in-head` names the file and the field (T-37)", () => {
  it("the pinned case names `content/corridors/en/pl-guide.md` and `seoTitle`", () => {
    const testCase = CORRIDOR_CHECK_CASES.find(
      (candidate) => candidate.rule === "dash-in-head",
    );
    if (testCase === undefined) throw new Error("no dash-in-head case");
    const problems = checkCorridorCorpus({
      files: applyCorridorCheckCase(corpus.files, testCase),
      names: corpus.names,
    });
    expect(formatCorridorProblems(problems)).toBe(
      'content/corridors/en/pl-guide.md: [dash-in-head] `seoTitle` "Send flowers to Poland \u2014 a guide" carries an em dash (U+2014): it reaches the `<title>`, the meta description or the `FAQPage` `Question.name`, so it takes a colon or a full stop (spec 007 §14 A-founder-2026-10-15a)',
    );
  });

  it.each(
    DASH_IN_HEAD_CASES.map((testCase) => [testCase.field, testCase] as const),
  )("%s", (field, testCase) => {
    const problems = checkCorridorCorpus({
      files: applyCorridorCheckCase(corpus.files, testCase),
      names: corpus.names,
    });
    expect(
      problems.map((problem) => [problem.file, problem.field, problem.rule]),
      formatCorridorProblems(problems),
    ).toStrictEqual([
      [`content/corridors/${testCase.file}`, field, "dash-in-head"],
    ]);
    expect(problems[0]?.message).toContain(testCase.expect);
    expect(corridorCheckExitCode(problems)).toBe(1);
  });

  it('passes a hyphenated word and a colon: "Send flowers to Poland: a hand-tied guide"', () => {
    const problems = checkCorridorCorpus({
      files: applyCorridorCheckCase(corpus.files, {
        rule: "dash-in-head",
        expect: "",
        why: "the passing shape.",
        file: "en/pl-guide.md",
        ops: [
          {
            op: "setField",
            field: "seoTitle",
            value: "Send flowers to Poland: a hand-tied guide",
          },
        ],
      }),
      names: corpus.names,
    });
    expect(formatCorridorProblems(problems)).toBe("");
  });
});

/* -------------------------------------------------------------------------- */
/* Spec 051: corridor:check at 28 destinations (TASK-659).                    */
/* -------------------------------------------------------------------------- */

/** The committed corpus seen against the fixture registry of 28 (spec 051 T-09, T-10). */
function at28(base: CorridorCorpus = corpus): CorridorCorpus {
  return {
    ...base,
    registry: registry28(),
    names: names28(base.names),
    vocabulary: VOCABULARY_28,
    pricedIso2: PRICED_SEVEN,
  };
}

describe("spec 051 AC-9: `guide-sections` and `check-record` (T-09)", () => {
  it("passes the 14 committed files unchanged against a registry of 28", () => {
    const problems = checkCorridorCorpus(at28());
    expect(corpus.files).toHaveLength(14);
    expect(formatCorridorProblems(problems)).toBe("");
  });

  it.each(SPEC_051_CASES.map((testCase) => [testCase.rule, testCase] as const))(
    "%s: the pinned case fails naming file, field and rule, and nothing else",
    (_rule, testCase) => {
      const problems = checkCorridorCorpus(testCase.build(corpus));
      expect(
        problems.map((entry) => [entry.file, entry.field, entry.rule]),
        formatCorridorProblems(problems),
      ).toStrictEqual(
        testCase.files.map((file) => [file, testCase.field, testCase.rule]),
      );
      for (const entry of problems)
        expect(entry.message).toContain(testCase.expect);
      expect(corridorCheckExitCode(problems)).toBe(1);
    },
  );

  it("counts level-two headings only", () => {
    expect(GUIDE_SECTIONS_MIN).toBe(4);
    expect(
      guideSectionCount("## a\n\ntext\n\n### b\n\n## c\n#### d\n##e\n"),
    ).toBe(2);
  });

  it("lets an open record through while the guide is not approved: approval is what it takes back", () => {
    const testCase = SPEC_051_CASES.find(
      (entry) => entry.rule === "check-record",
    );
    if (testCase === undefined) throw new Error("missing check-record case");
    const edited = testCase.build({
      ...corpus,
      files: corpus.files
        .filter((file) => file.path.endsWith("/pl-guide.md"))
        .map((file) => ({
          ...file,
          source: `${file.source}\nOne more sentence.\n`,
        })),
    });
    expect(
      checkCorridorCorpus(edited).filter(
        (entry) => entry.rule === "check-record",
      ),
    ).toStrictEqual([]);
  });

  it("passes a fully checked record, a cited `corrected` and `removed` item and an escaped pipe included", () => {
    const parsed = parseCheckRecord("checks/pl.md", CHECKED_RECORD);
    expect(
      parsed.ok && parsed.record.items.map((item) => item.status),
    ).toStrictEqual(["confirmed", "corrected", "removed"]);
    expect(parsed.ok && parsed.record.items[2]?.source).toBe(
      "Retail trading act | summary",
    );
    expect(
      formatCorridorProblems(
        checkCorridorCorpus({
          ...corpus,
          checkRecords: [{ path: "checks/pl.md", source: CHECKED_RECORD }],
        }),
      ),
    ).toBe("");
  });

  it.each(["source", "checker", "date"] as const)(
    "fails a `confirmed` item without `%s`, naming the record and the field",
    (missing) => {
      const problems = checkCorridorCorpus({
        ...corpus,
        checkRecords: [
          { path: "checks/pl.md", source: confirmedWithout(missing) },
        ],
      });
      expect(
        problems.map((entry) => [entry.file, entry.field, entry.rule]),
      ).toStrictEqual([
        [
          "content/corridors/checks/pl.md",
          `items[0].${missing}`,
          "check-record",
        ],
      ]);
      expect(problems[0]?.message).toContain(
        `item \`PL-01\` is \`confirmed\` without \`${missing}\``,
      );
    },
  );

  it.each([
    [
      "no record table",
      "checks/pl.md",
      NO_TABLE_RECORD,
      "-",
      "no table with the columns",
    ],
    [
      "an unknown status",
      "checks/pl.md",
      UNKNOWN_STATUS_RECORD,
      "items[0].status",
      "Invalid option",
    ],
    [
      "an uppercase file name",
      "checks/PL.md",
      CHECKED_RECORD,
      "-",
      "a check record is `checks/{iso2}.md`",
    ],
    [
      "a record for a non-destination",
      "checks/at.md",
      CHECKED_RECORD,
      "-",
      "`AT` is not a destination of the registry",
    ],
  ] as const)("fails %s", (_name, path, source, field, message) => {
    const problems = checkCorridorCorpus({
      ...corpus,
      checkRecords: [{ path, source }],
    });
    expect(
      problems.map((entry) => [entry.file, entry.field, entry.rule]),
    ).toStrictEqual([[`content/corridors/${path}`, field, "check-record"]]);
    expect(problems[0]?.message).toContain(message);
  });

  it("reads the 21 as the guide-only destinations: demo, and absent from the pricing data", () => {
    expect(guideOnlyDestinations(registry28(), PRICED_SEVEN)).toStrictEqual(
      NEW_DESTINATIONS.map((country) => country.iso2),
    );
    // The committed registry and pricing data have none.
    expect(
      guideOnlyDestinations(registry28().slice(0, 7), PRICED_SEVEN),
    ).toStrictEqual([]);
  });

  it("fails a guide of a guide-only destination with no check record, and passes it with one", () => {
    // RO, priced today, read as guide-only by leaving it out of the pricing set: the branch the
    // 21 take, run on committed files that parse before TASK-658 lands the registry rows.
    const unpriced = {
      ...at28(),
      pricedIso2: PRICED_SEVEN.filter((iso2) => iso2 !== "RO"),
    };
    const problems = checkCorridorCorpus(unpriced);
    expect(
      problems.map((entry) => [entry.file, entry.field, entry.rule]),
    ).toStrictEqual([
      ["content/corridors/en-gb/ro-guide.md", "-", "check-record"],
      ["content/corridors/en/ro-guide.md", "-", "check-record"],
    ]);
    expect(problems[0]?.message).toContain(
      "has no check record `content/corridors/checks/ro.md`",
    );
    expect(
      formatCorridorProblems(
        checkCorridorCorpus({
          ...unpriced,
          checkRecords: [{ path: "checks/ro.md", source: CHECKED_RECORD }],
        }),
      ),
    ).toBe("");
  });

  it("reads the committed records beside the locale directories, never as guides", () => {
    const committed = readCorridorCheckCorpus(repoRoot);
    expect(
      committed.files.every((file) => !file.path.startsWith("checks/")),
    ).toBe(true);
    expect(committed.checkRecords).toBeDefined();
  });
});

describe("spec 051 AC-10: `other-country-in-body` at 28 (T-10)", () => {
  const context = {
    registry: registry28(),
    names: mergeNames(names28(corpus.names)),
    vocabulary: VOCABULARY_28,
  };
  const austria = "content/corridors/en/at-guide.md";
  const unitedKingdom = "content/corridors/en/gb-guide.md";

  it('passes an Austria guide saying "German-speaking": its own vocabulary is masked', () => {
    expect(
      otherCountryProblems(
        austria,
        "AT",
        "Austria is German-speaking, and a German phrase on the card is read everywhere.",
        context,
      ),
    ).toStrictEqual([]);
  });

  it('fails the same sentence once Austria\'s own vocabulary no longer carries "german" (the mask is the subject)', () => {
    const unmasked = {
      ...context,
      vocabulary: CountryVocabularySchema.parse({
        ...VOCABULARY_28,
        AT: { ...VOCABULARY_28["AT"], language: ["austrian german"] },
      }),
    };
    expect(
      otherCountryProblems(
        austria,
        "AT",
        "Austria is German-speaking.",
        unmasked,
      ).map((entry) => entry.message),
    ).toStrictEqual([
      "body names another destination (`german`, DE); a corridor guide is about one country (plan/02 §1, the fleurop.de failure)",
    ]);
  });

  it('fails an Austria guide containing "Germany"', () => {
    expect(
      otherCountryProblems(
        austria,
        "AT",
        "Many buyers send from Germany.",
        context,
      ).map((entry) => [entry.file, entry.field, entry.rule, entry.message]),
    ).toStrictEqual([
      [
        austria,
        "body",
        "other-country-in-body",
        "body names another destination (`Germany`, DE); a corridor guide is about one country (plan/02 §1, the fleurop.de failure)",
      ],
    ]);
  });

  it("never masks another destination's catalogue name, even when a vocabulary lists it", () => {
    const leaky = {
      ...context,
      vocabulary: CountryVocabularySchema.parse({
        ...VOCABULARY_28,
        AT: { ...VOCABULARY_28["AT"], language: ["german", "germany"] },
      }),
    };
    expect(
      otherCountryProblems(
        austria,
        "AT",
        "Many buyers send from Germany.",
        leaky,
      ).map((entry) => entry.message),
    ).toStrictEqual([
      "body names another destination (`Germany`, DE); a corridor guide is about one country (plan/02 §1, the fleurop.de failure)",
    ]);
  });

  it('passes a United Kingdom guide naming "Northern Ireland", and fails it naming Ireland alone', () => {
    expect(
      otherCountryProblems(
        unitedKingdom,
        "GB",
        "Belfast is in Northern Ireland, where the postcodes begin with BT.",
        context,
      ),
    ).toStrictEqual([]);
    expect(
      otherCountryProblems(
        unitedKingdom,
        "GB",
        "Some buyers send to Ireland too.",
        context,
      ).map((entry) => entry.message),
    ).toStrictEqual([
      "body names another destination (`Ireland`, IE); a corridor guide is about one country (plan/02 §1, the fleurop.de failure)",
    ]);
  });

  it.each([
    [
      "United Kingdom",
      "We also send to the United Kingdom.",
      "body names another destination (`United Kingdom`, GB)",
    ],
    [
      "Vereinigtes Königreich",
      "Wir liefern auch ins Vereinigtes Königreich.",
      "body names another destination (`Vereinigtes Königreich`, GB)",
    ],
    [
      "/united-kingdom",
      "See /en/send-flowers-to/united-kingdom for more.",
      "body contains another destination's URL slug `united-kingdom` (GB)",
    ],
  ])("fails a Spain guide containing %j", (_term, sentence, message) => {
    const problems = checkCorridorCorpus({
      ...at28(),
      files: applyCorridorCheckCase(corpus.files, {
        rule: "other-country-in-body",
        expect: message,
        why: "one appended sentence on the committed Spain guide.",
        file: "en/es-guide.md",
        ops: [{ op: "appendBody", text: sentence }],
      }),
    });
    expect(
      problems.map((entry) => [entry.file, entry.field, entry.rule]),
    ).toStrictEqual([
      ["content/corridors/en/es-guide.md", "body", "other-country-in-body"],
    ]);
    expect(problems[0]?.message).toContain(message);
  });

  it("fails the committed en-gb guides once GB's reader terms are scanned (the reader terms are the subject)", () => {
    const gb = COUNTRY_VOCABULARY["GB"];
    if (gb === undefined) throw new Error("GB vocabulary missing");
    const withoutReaderTerms = Object.fromEntries(
      Object.entries(gb).filter(([field]) => field !== "readerTerms"),
    );
    const problems = checkCorridorCorpus({
      ...at28(),
      vocabulary: CountryVocabularySchema.parse({
        ...VOCABULARY_28,
        GB: withoutReaderTerms,
      }),
    });
    expect(problems.length).toBeGreaterThan(0);
    expect(new Set(problems.map((entry) => entry.rule))).toStrictEqual(
      new Set(["other-country-in-body"]),
    );
    expect(
      problems.some((entry) => entry.message.includes("(`british`, GB)")),
    ).toBe(true);
    expect(
      problems.some((entry) =>
        entry.file.startsWith("content/corridors/en-gb/"),
      ),
    ).toBe(true);
  });

  it("ships GB's committed entry with the reader terms spec 051 §2.2 names", () => {
    expect(COUNTRY_VOCABULARY["GB"]?.readerTerms).toStrictEqual([
      "britain",
      "british",
      "uk",
      "england",
      "english",
    ]);
  });
});
