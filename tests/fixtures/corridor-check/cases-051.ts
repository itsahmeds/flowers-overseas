/**
 * The pinned failing fixture for each rule spec 051 adds to `corridor:check` (AC-9, T-09;
 * TASK-659). `scripts/corridor-check-cases.ts` holds one case per spec 007 rule as an overlay on
 * the committed files; these two rules also read the check records, the registry and the pricing
 * set, so a case here is a function from the committed corpus to the fixture corpus.
 * `tests/unit/corridor-check.test.ts` holds both lists, together, to "every rule once".
 */
import type {
  CorridorCheckRule,
  CorridorCorpus,
} from "../../../scripts/corridor-check.ts";
import { OPEN_RECORD } from "./check-records.ts";

export interface Spec051Case {
  readonly rule: CorridorCheckRule;
  /** A substring of the message the gate must print. */
  readonly expect: string;
  readonly why: string;
  /** The repo-relative file every problem of the case names. */
  readonly files: readonly string[];
  readonly field: string;
  readonly build: (base: CorridorCorpus) => CorridorCorpus;
}

/** Demote every `##` heading after the third to `###`: the same words, three sections. */
export function keepThreeSections(body: string): string {
  let seen = 0;
  return body.replaceAll(/^## /gmu, (heading) => {
    seen += 1;
    return seen <= 3 ? heading : "### ";
  });
}

export const SPEC_051_CASES: readonly Spec051Case[] = [
  {
    rule: "guide-sections",
    expect: "body has 3 `##` section(s); at least 4 are required",
    why: "the Poland guide with its fourth and fifth headings demoted keeps every word, so only the section count moves.",
    files: ["content/corridors/en/pl-guide.md"],
    field: "body",
    build: (base) => ({
      ...base,
      files: base.files.map((file) =>
        file.path === "en/pl-guide.md"
          ? { ...file, source: keepThreeSections(file.source) }
          : file,
      ),
    }),
  },
  {
    rule: "check-record",
    expect:
      "is approved in the review ledger while content/corridors/checks/pl.md has 1 open item(s) (PL-02)",
    why: "both Poland guides are approved in the committed ledger; a record with one open item must take that approval back.",
    files: [
      "content/corridors/en-gb/pl-guide.md",
      "content/corridors/en/pl-guide.md",
    ],
    field: "-",
    build: (base) => ({
      ...base,
      checkRecords: [{ path: "checks/pl.md", source: OPEN_RECORD }],
    }),
  },
];
