/**
 * Per-task brief files — AC-34 / T-35 (spec 001 §14 A15, TASK-086).
 *
 * A task row used to carry up to 12 KB of prose in its "Blockers / notes" cell: every binding
 * clause, every carry-forward from every `/review`, every escalation, on one markdown line. That
 * made `TASKS.md` 344 KB, made an unescaped `|` a red test, and made an agent read a wall of text
 * to find the three sentences that bind it.
 *
 * The notes now live in `docs/tasks/TASK-NNN.md` under fixed headings and the cell keeps a link
 * plus one summary sentence, at most 400 characters (`scripts/tasks-open-decisions.ts` enforces
 * both the cap and the presence of the brief, and, through `checkBriefShapes` here, that every
 * committed brief keeps `BRIEF_HEADINGS` in order with nothing below `## Result`: TASK-141).
 *
 * Two entry points:
 *   `pnpm tasks:brief TASK-NNN`  scaffolds a brief from `docs/tasks/_template.md`;
 *   `pnpm tasks:migrate`         moves every un-migrated row's notes into its brief and rewrites
 *                                the cell. It is idempotent: a row already in brief form is left
 *                                alone, so it can be re-run after a rebase or a merge conflict.
 *
 * The migration is **lossless**: `concatNotes(parseBrief(brief))` reproduces the original cell
 * byte for byte, and `tests/unit/tasks-brief.test.ts` asserts that for every task id in the
 * committed ledger.
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  parseTaskRows,
  readLedger,
  TASK_NOTES_LIMIT,
  type TaskRow,
} from "./tasks-open-decisions.ts";

/** Where briefs live, relative to the repository root. */
export const BRIEF_DIR = "docs/tasks";
/** The scaffold `pnpm tasks:brief` copies. */
export const BRIEF_TEMPLATE = `${BRIEF_DIR}/_template.md`;
/** The maximum length of a "Blockers / notes" cell (AC-34), from the ledger parser. */
export const NOTES_LIMIT = TASK_NOTES_LIMIT;
/** The headings every brief carries, in order. */
export const BRIEF_HEADINGS = [
  "Binding",
  "Read",
  "Carry-forwards",
  "Escalations",
  "Result",
] as const;
/** Placeholder body for a section with nothing in it yet. */
export const EMPTY_SECTION = "_None recorded._";

/**
 * The appended `/review` fragments. Only the three shapes the ledger actually uses are treated as
 * carry-forwards; anything else stays in `## Binding` verbatim, because moving prose the parser
 * does not understand is how a migration loses text.
 */
export const CARRY_FORWARD_MARKER =
  /\*\*(?:From|Carried from|Inherited from) `\/review [^*]*?\*\*/g;

export function briefPath(id: string): string {
  return `${BRIEF_DIR}/${id}.md`;
}

export interface Notes {
  /** Everything before the first carry-forward marker, verbatim. */
  readonly binding: string;
  /** One fragment per appended `/review` note, verbatim, marker included. */
  readonly carryForwards: string[];
}

/** Splits a notes cell into its binding prose and its appended `/review` fragments. */
export function splitNotes(notes: string): Notes {
  const starts = [...notes.matchAll(CARRY_FORWARD_MARKER)].map(
    (match) => match.index,
  );
  if (starts.length === 0) return { binding: notes.trim(), carryForwards: [] };
  const first = starts[0] ?? 0;
  const carryForwards = starts.map((start, index) =>
    notes.slice(start, starts[index + 1] ?? notes.length).trim(),
  );
  return { binding: notes.slice(0, first).trim(), carryForwards };
}

/** The inverse of `splitNotes`: the original cell, reassembled. */
export function concatNotes(notes: Notes): string {
  return [notes.binding, ...notes.carryForwards]
    .filter((part) => part !== "")
    .join(" ");
}

/** The `## <heading>` body of a brief, trimmed, or `""` when the section is absent or empty. */
export function sectionOf(markdown: string, heading: string): string {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => line.trim() === `## ${heading}`);
  if (start === -1) return "";
  const body: string[] = [];
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (line.startsWith("## ")) break;
    body.push(line);
  }
  const text = body.join("\n").trim();
  return text === EMPTY_SECTION || text === "_Pending._" ? "" : text;
}

/**
 * A line that opens or closes a fenced code block (CommonMark §4.5): up to three spaces, then three
 * or more backticks or tildes. A closing fence uses the same character, at least as many of it, and
 * nothing else on the line.
 */
const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})/;
const FENCE_CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t\r]*$/;
/**
 * An ATX heading (CommonMark §4.2): up to three spaces, one to six `#`, then a space, a tab or the
 * end of the line. The text runs to the end of the line, `\r` and trailing spaces included, so the
 * caller trims it.
 */
const ATX_HEADING = /^ {0,3}(#{1,6})(?:[ \t\r]([^\n]*))?$/;

/** One heading of a brief: its level (1–6), its trimmed text and its 1-based line. */
export interface BriefHeading {
  readonly level: number;
  readonly text: string;
  readonly line: number;
}

export interface BriefOutline {
  readonly headings: BriefHeading[];
  /** The 1-based line of a code fence that is never closed, which hides every heading after it. */
  readonly unclosedFence: number | undefined;
}

/**
 * Every heading of a brief, at any level, in document order, skipping fenced code blocks. Reads
 * CRLF files, indented headings (up to three spaces), tab separators and a closing `#` sequence
 * as CommonMark does.
 */
export function briefOutline(markdown: string): BriefOutline {
  const headings: BriefHeading[] = [];
  let fence: { readonly marker: string; readonly line: number } | undefined;
  const lines = markdown.split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (fence !== undefined) {
      const close = FENCE_CLOSE.exec(line)?.[1];
      if (
        close !== undefined &&
        close[0] === fence.marker[0] &&
        close.length >= fence.marker.length
      ) {
        fence = undefined;
      }
      continue;
    }
    const open = FENCE_OPEN.exec(line)?.[1];
    if (open !== undefined) {
      fence = { marker: open, line: index + 1 };
      continue;
    }
    const match = ATX_HEADING.exec(line);
    if (match?.[1] !== undefined) {
      const text = (match[2] ?? "").replace(/[ \t]+#+[ \t\r]*$/, "").trim();
      headings.push({ level: match[1].length, text, line: index + 1 });
    }
  }
  return { headings, unclosedFence: fence?.line };
}

/** The `## ` (level-2) headings of a brief, in document order, skipping fenced code blocks. */
export function briefHeadings(markdown: string): string[] {
  return briefOutline(markdown)
    .headings.filter((heading) => heading.level === 2)
    .map((heading) => heading.text);
}

/**
 * The template heading a lower-level heading's text names, if any: the name itself, compared
 * case-insensitively, or the name followed by anything that is not a letter or digit
 * (`Carry-forwards (round 2)`, `Escalations:`). `Readiness` does not name `Read`.
 */
function namedTemplateHeading(
  text: string,
  names: readonly string[],
): string | undefined {
  const lower = text.toLowerCase();
  return names.find((name) => {
    const prefix = name.toLowerCase();
    if (!lower.startsWith(prefix)) return false;
    const next = lower.charAt(prefix.length);
    return next === "" || !/[\p{L}\p{N}]/u.test(next);
  });
}

/**
 * The shape of a committed brief (TASK-141), as problems; empty means the brief is in shape.
 *
 * The rule: every heading of `required` (by default `BRIEF_HEADINGS`) appears exactly once as a
 * `##` heading, in `required`'s order; no `#` or `##` heading follows the last of them,
 * `## Result`; no heading of any level inside `## Result` names another template section
 * (`### Carry-forwards`, `#### escalations`); and no code fence is left open. Any other heading
 * above `## Result` is allowed, and so is any other sub-heading inside it.
 *
 * Why the line sits there. Briefs grow (`## Progress`, `## Done when`, a narrative round), and a
 * gate that forbids every extra heading would be fought and then disabled. What cost PR 90 a round
 * was not an extra heading but one **below `## Result`**: a reader who has reached the result
 * stops, so anything after it is stranded. Telling "review output" from "narrative" by a section's
 * title cannot be done mechanically (TASK-137's stranded section was titled "Round 2"), so the
 * gate does not try: no section goes after `## Result`. Sub-headings inside the result are the
 * result's own structure and stay allowed, except one that names a template section, which is
 * that section written in the place nobody reads. A template heading written twice fails too,
 * because `sectionOf` and a reader both stop at the first, so the second is never read. The
 * order is compared as a sequence; compared as a set, Carry-forwards and Escalations could swap.
 * An unclosed fence fails because it hides every heading after it from this check.
 */
export function briefShapeProblems(
  markdown: string,
  required: readonly string[] = BRIEF_HEADINGS,
): string[] {
  const outline = briefOutline(markdown);
  const found = outline.headings
    .filter((heading) => heading.level === 2)
    .map((heading) => heading.text);
  const problems: string[] = [];
  for (const heading of required) {
    const count = found.filter((name) => name === heading).length;
    if (count === 0) problems.push(`missing "## ${heading}"`);
    if (count > 1) {
      problems.push(
        `"## ${heading}" appears ${String(count)} times; a reader stops at the first`,
      );
    }
  }
  const expected = required.filter((heading) => found.includes(heading));
  const actual = found.filter(
    (heading, index) =>
      required.includes(heading) && found.indexOf(heading) === index,
  );
  if (actual.join("\n") !== expected.join("\n")) {
    problems.push(
      `template headings out of order: ${actual.join(", ")}; expected ${expected.join(", ")}`,
    );
  }
  const closing = required[required.length - 1];
  const end =
    closing === undefined
      ? -1
      : outline.headings.findIndex(
          (heading) => heading.level === 2 && heading.text === closing,
        );
  if (closing !== undefined && end !== -1) {
    const others = required.filter((name) => name !== closing);
    for (const heading of outline.headings.slice(end + 1)) {
      const marker = `${"#".repeat(heading.level)} ${heading.text}`;
      if (heading.level <= 2) {
        if (heading.level === 2 && heading.text === closing) continue;
        problems.push(
          `"${marker}" sits below "## ${closing}", where nobody reads it; move it above "## ${closing}"`,
        );
        continue;
      }
      const named = namedTemplateHeading(heading.text, others);
      if (named !== undefined) {
        problems.push(
          `"${marker}" (line ${String(heading.line)}) repeats "## ${named}" inside "## ${closing}", ` +
            `where nobody reads it; move it under "## ${named}"`,
        );
      }
    }
  }
  if (outline.unclosedFence !== undefined) {
    problems.push(
      `the code fence opened at line ${String(outline.unclosedFence)} is never closed, ` +
        "so every heading after it is hidden",
    );
  }
  return problems;
}

/** The committed briefs, `TASK-NNN.md` file names under `BRIEF_DIR`, sorted (the template is not one). */
export function committedBriefs(root: string): string[] {
  const dir = join(root, BRIEF_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => /^TASK-\d{3,}\.md$/.test(name))
    .sort();
}

/** Every committed brief's shape problems, each prefixed with the brief's path. `pnpm tasks:check` runs it. */
export function checkBriefShapes(root: string): string[] {
  return committedBriefs(root).flatMap((name) =>
    briefShapeProblems(readFileSync(join(root, BRIEF_DIR, name), "utf8")).map(
      (problem) => `${BRIEF_DIR}/${name}: ${problem}`,
    ),
  );
}

/** Reads back what `renderBrief` wrote, so the migration can be proved lossless. */
export function parseBrief(markdown: string): Notes {
  const binding = sectionOf(markdown, "Binding");
  const carryForwards = sectionOf(markdown, "Carry-forwards")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("- "))
    .map((line) => line.slice(2).trim());
  return { binding, carryForwards };
}

/**
 * The paths a brief points the agent at: the spec the row owns, the codebase map, and every
 * backticked path the notes already name. Derived by **copy**, never by moving text out of
 * `## Binding`, so it cannot make the migration lossy.
 */
export function readList(row: TaskRow): string[] {
  const paths = new Set<string>();
  const specMatch = /specs?\/(\d{3})/.exec(row.spec);
  if (specMatch?.[1] !== undefined) {
    paths.add(
      `\`specs/${specMatch[1]}-*.md\` — read \`## 0. Index\` first, then only the sections the ACs below name`,
    );
  }
  paths.add(
    "`docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches",
  );
  for (const match of row.notes.matchAll(
    /`((?:src|tests|docs|scripts|seed|supabase|messages|content|plan|specs)\/[\w./*[\]{}()-]+)`/g,
  )) {
    if (match[1] !== undefined) paths.add(`\`${match[1]}\``);
    if (paths.size >= 14) break;
  }
  return [...paths];
}

/** The brief for a row, with the notes split across the fixed headings. */
export function renderBrief(row: TaskRow, notes: Notes): string {
  const escalated = [notes.binding, ...notes.carryForwards].some((part) =>
    /\*\*ESCALATION/.test(part),
  );
  const sections = [
    `# ${row.id} — ${row.title}`,
    "",
    `Row: \`TASKS.md\` → ${row.id}. Brief written by \`pnpm tasks:migrate\` (spec 001 §14 A15, AC-34);`,
    "keep it current by editing this file, not the row.",
    "",
    "## Binding",
    "",
    notes.binding === "" ? EMPTY_SECTION : notes.binding,
    "",
    "## Read",
    "",
    ...readList(row).map((path) => `- ${path}`),
    "",
    "## Carry-forwards",
    "",
    notes.carryForwards.length === 0
      ? EMPTY_SECTION
      : notes.carryForwards.map((fragment) => `- ${fragment}`).join("\n"),
    "",
    "## Escalations",
    "",
    escalated
      ? "An escalation is recorded in the migrated prose above (search `ESCALATION`). New escalations go here, one dated bullet each."
      : EMPTY_SECTION,
    "",
    "## Result",
    "",
    row.status === "done"
      ? `Done. PR ${row.pr}; \`/review\` pass recorded in \`TASKS.md\`.`
      : "_Pending._",
    "",
  ];
  return sections.join("\n");
}

/** The `<first sentence(s)>` summary that stays in the row, within the character budget. */
export function summarise(notes: string, budget: number): string {
  const sentences = notes.split(/(?<=[.!?])\s+/);
  let summary = "";
  for (const sentence of sentences) {
    const next = summary === "" ? sentence : `${summary} ${sentence}`;
    if (next.length > budget) break;
    summary = next;
  }
  if (summary === "") {
    summary = `${notes.slice(0, Math.max(budget - 1, 0)).trimEnd()}…`;
  }
  return summary;
}

/** The migrated cell: the brief link plus a summary, escaped for a markdown table. */
export function notesCell(id: string, notes: string): string {
  const link = `Brief: \`${briefPath(id)}\`.`;
  if (notes.trim() === "" || notes.trim() === "—") return link;
  const budget = NOTES_LIMIT - link.length - 1;
  const summary = summarise(notes.trim(), budget).replace(/\|/g, "\\|");
  return `${link} ${summary}`;
}

/** Whether a cell has already been migrated. */
export function isMigrated(notes: string): boolean {
  return notes.startsWith(`Brief: \`${BRIEF_DIR}/`);
}

/** Replaces the ninth cell of a task row in the raw ledger text. */
export function replaceNotesCell(
  markdown: string,
  id: string,
  cell: string,
): string {
  const lines = markdown.split("\n");
  const index = lines.findIndex((line) => line.startsWith(`| ${id} |`));
  if (index === -1) throw new Error(`no row for ${id}`);
  const line = lines[index] ?? "";
  const parts = line.trim().split(/(?<!\\)\|/);
  if (parts.length !== 11) {
    throw new Error(
      `row ${id} has ${String(parts.length - 2)} cell(s); refusing to rewrite it`,
    );
  }
  parts[9] = ` ${cell} `;
  lines[index] = parts.join("|");
  return lines.join("\n");
}

export interface MigrationReport {
  readonly migrated: string[];
  readonly alreadyMigrated: string[];
  readonly problems: string[];
}

/**
 * Moves every un-migrated row's notes into its brief. Writes nothing when `write` is false, so the
 * check can run in a test. A row whose brief already exists is only rewritten when the brief
 * reproduces the cell exactly — otherwise the row is reported and left untouched.
 */
export function migrate(root: string, write = true): MigrationReport {
  const markdown = readLedger(root);
  const rows = parseTaskRows(markdown);
  const migrated: string[] = [];
  const alreadyMigrated: string[] = [];
  const problems: string[] = [];
  let ledger = markdown;

  mkdirSync(join(root, BRIEF_DIR), { recursive: true });

  for (const row of rows) {
    const path = join(root, briefPath(row.id));
    if (isMigrated(row.notes)) {
      alreadyMigrated.push(row.id);
      if (!existsSync(path)) {
        problems.push(
          `${row.id}: row points at ${briefPath(row.id)}, which is missing`,
        );
      }
      continue;
    }
    const notes = splitNotes(row.notes);
    if (concatNotes(notes) !== row.notes.trim()) {
      problems.push(
        `${row.id}: notes would not survive the split — migration refused`,
      );
      continue;
    }
    if (existsSync(path)) {
      const existing = parseBrief(readFileSync(path, "utf8"));
      if (concatNotes(existing) !== row.notes.trim()) {
        problems.push(
          `${row.id}: ${briefPath(row.id)} exists and does not reproduce the row's notes — merge it by hand`,
        );
        continue;
      }
    } else if (write) {
      writeFileSync(path, renderBrief(row, notes), "utf8");
    }
    ledger = replaceNotesCell(ledger, row.id, notesCell(row.id, row.notes));
    migrated.push(row.id);
  }

  if (write && migrated.length > 0) {
    writeFileSync(join(root, "TASKS.md"), ledger, "utf8");
  }
  return { migrated, alreadyMigrated, problems };
}

/** Scaffolds one brief from the template. */
export function scaffold(root: string, id: string): string {
  if (!/^TASK-\d{3,}$/.test(id)) throw new Error(`not a task id: ${id}`);
  const path = join(root, briefPath(id));
  if (existsSync(path)) throw new Error(`${briefPath(id)} already exists`);
  const row = parseTaskRows(readLedger(root)).find((task) => task.id === id);
  const template = readFileSync(join(root, BRIEF_TEMPLATE), "utf8");
  const body = template
    .replace(/TASK-NNN/g, id)
    .replace("<task title>", row?.title ?? "<task title>");
  mkdirSync(join(root, BRIEF_DIR), { recursive: true });
  writeFileSync(path, body, "utf8");
  return briefPath(id);
}

const isMain =
  typeof process.argv[1] === "string" &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const args = process.argv.slice(2);
  const root = resolve(process.env["REPO_ROOT"] ?? process.cwd());
  if (args.includes("--migrate")) {
    const report = migrate(root, !args.includes("--dry-run"));
    for (const problem of report.problems)
      process.stderr.write(`tasks:migrate: ${problem}\n`);
    process.stdout.write(
      `tasks:migrate: ${String(report.migrated.length)} row(s) migrated, ` +
        `${String(report.alreadyMigrated.length)} already in brief form\n`,
    );
    if (report.problems.length > 0) process.exit(1);
  } else {
    const id = args.find((arg) => arg.startsWith("TASK-"));
    if (id === undefined) {
      process.stderr.write("usage: pnpm tasks:brief TASK-NNN\n");
      process.exit(1);
    }
    process.stdout.write(`wrote ${scaffold(root, id)}\n`);
  }
}
