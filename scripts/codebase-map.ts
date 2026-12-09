/**
 * The codebase map — AC-33 / T-34 (spec 001 §14 A15, TASK-086).
 *
 * `docs/codebase-map.md` is the one file an agent reads to find out where something lives, so it
 * does not have to open `docs/architecture.md` (41 KB) and grep `src/`. It is generated, never
 * hand-written above the "Where does X live?" heading: every module barrel, every `src/config/`
 * module, every `src/app/**` route file and every `scripts/*.ts` gets one line with its purpose
 * (the first doc-comment line, or an explicit `@purpose` tag), its owning spec (an explicit
 * `@spec NNN` tag, the barrel's `Owned by: spec NNN` sentence, or the `spec NNN` reference in the
 * purpose line) and the test files that import it, resolved statically from the relative import
 * specifiers under `tests/`.
 *
 * Since TASK-577 the map is an index plus one file per area: `docs/codebase-map.md` lists the
 * areas (one line each, with a link), the test layers and the hand-maintained table, and each
 * `docs/codebase-map/<area>.md` holds the entries of one area (`AREAS`). Every file, the index and
 * each area, is held under `FILE_CAP_BYTES`; an area that outgrows it is split in `AREAS`.
 *
 * A file with no doc comment renders as `TODO purpose` and `pnpm codebase:map --check` fails, so
 * the map cannot rot into a list of paths. The tail of the index — the hand-maintained
 * "Where does X live?" table — is copied through verbatim; the generator never rewrites it.
 *
 * Run `pnpm codebase:map` to rewrite every file and `pnpm codebase:map --check` to fail when any
 * committed file is stale or over the cap. `tests/unit/codebase-map.test.ts` drives the functions.
 */
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** The heading the hand-maintained tail starts at; everything from here down is preserved. */
export const HAND_MAINTAINED_HEADING = "## Where does X live?";
/** Where the map lives, relative to the repository root. */
export const MAP_PATH = "docs/codebase-map.md";
/** Rendered when a file has no first doc-comment line and no `@purpose` tag. */
export const MISSING_PURPOSE = "TODO purpose";
/**
 * Purposes longer than this are cut; the map is an index, not the documentation.
 *
 * 100 until TASK-056, when the four files spec 004's last task adds took the generated file to
 * 12 748 B against AC-33's ≤ 12 KB target (it had 76 B of slack). The target exists because every
 * subagent reads this file before its first useful action (spec 001 §14, the orientation
 * measurement), so the honest lever is a tighter index rather than a wider budget: at 80 the map
 * is 12 086 B, every row still names what the file is for, and the sentence that was cut was
 * never the documentation — the file's own doc comment is.
 *
 * 56 since TASK-275: the map had grown to 20 402 B against the 20 480 B hard cap (spec 001 §14
 * A21), so every PR that added a file tripped it and agents were trimming `@purpose` lines by hand.
 * The same reasoning holds at 56: the row names what the file is for, the doc comment says the rest.
 *
 * 48 since TASK-211 (PR 326; first written in TASK-350's PR 403): the 0021..0028 backend stack
 * (PRs 384 to 411) took the map to 20 943 B against the same 20 480 B cap, and PR 326 alone, on
 * main fc74ec5d (the basket page), to 20 774 B; at 48 the top of that stack is about 20 000 B.
 */
export const PURPOSE_LIMIT = 48;
/**
 * At most this many test files are named per entry, then `+N` for the rest. 3 until TASK-275; the
 * reader opens the barrel's tests from the first two names and finds the rest by the same prefix.
 */
export const TESTS_LISTED = 2;
/** The test layers enumerated at the end of the generated half. */
export const TEST_LAYERS = [
  "unit",
  "integration",
  "contract",
  "e2e",
  "a11y",
  "visual",
  "dev-os",
  "fixtures",
  "msw",
] as const;

export interface MapEntry {
  /** Repository-relative path. */
  readonly path: string;
  /** Display label (the module name, the file name, the route). */
  readonly label: string;
  readonly purpose: string;
  readonly spec: string;
  readonly tests: string[];
  /** The `pnpm` script that runs this file, for `scripts/*.ts`. */
  readonly script?: string;
}

function isDir(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** Every file under `dir` matching one of `extensions`, repository-relative and sorted. */
export function filesUnder(
  root: string,
  dir: string,
  extensions: readonly string[],
): string[] {
  const absolute = join(root, dir);
  if (!isDir(absolute)) return [];
  const out: string[] = [];
  const walk = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true }).sort(
      (a, b) => a.name.localeCompare(b.name),
    )) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name.startsWith(".")) {
          continue;
        }
        walk(full);
        continue;
      }
      if (extensions.some((extension) => entry.name.endsWith(extension))) {
        out.push(relative(root, full).split("\\").join("/"));
      }
    }
  };
  walk(absolute);
  return out.sort();
}

/**
 * The purpose of a file: an explicit `@purpose` tag wins, otherwise the first content line of the
 * first `/** ` block (which may sit after `"use client"` or after the imports, as the route files
 * do). Empty string when there is neither.
 */
export function purposeOf(source: string): string {
  const tagged = /@purpose\s+(.+)/.exec(source);
  if (tagged?.[1] !== undefined) return clean(tagged[1]);
  const block = /\/\*\*\s*\n([\s\S]*?)\*\//.exec(source);
  const body = block?.[1];
  if (body === undefined) {
    // A one-line doc comment: `/** … */`.
    const single = /\/\*\*\s*(.+?)\s*\*\//.exec(source);
    return single?.[1] === undefined ? "" : clean(single[1]);
  }
  for (const line of body.split("\n")) {
    const text = line.replace(/^\s*\*\s?/, "").trim();
    if (text !== "") return clean(text);
  }
  return "";
}

function clean(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/\|/g, "\\|")
    .trim()
    .replace(/[.\s]+$/, "");
}

/** The owning spec of a file, as `spec NNN`, or `—` when nothing names one. */
export function specOf(source: string): string {
  const head = source.slice(0, 4000);
  const tagged = /@spec\s+(\d{3})/.exec(head);
  if (tagged?.[1] !== undefined) return `spec ${tagged[1]}`;
  const owned = /Owned by: ([^*.]+)/.exec(head);
  if (owned?.[1] !== undefined) {
    const specs = [...owned[1].matchAll(/spec (\d{3})/g)].map(
      (match) => match[1] ?? "",
    );
    if (specs.length > 0) return `spec ${[...new Set(specs)].join(", ")}`;
  }
  const mentioned = /spec[s]? (\d{3})/.exec(head);
  return mentioned?.[1] === undefined ? "—" : `spec ${mentioned[1]}`;
}

/** Strips the barrel's `Owned by: …` sentence from the purpose; the spec has its own column. */
function withoutOwner(purpose: string): string {
  return purpose.replace(/\s*Owned by:.*$/, "").replace(/[.\s]+$/, "");
}

/**
 * The purpose as the map prints it (TASK-275): the spec has its own column and the task trail lives
 * in the file, so a parenthetical that cites a spec or a task (`(spec 007 §5.2; TASK-087)`) is
 * dropped, and so is bold markup outside code spans (`src/app/**` is a glob, not bold), before
 * the line is cut to `PURPOSE_LIMIT`. Every other parenthetical stays: `(admin queries and
 * actions)` is what the module is for. A purpose that is nothing but a citation is kept whole.
 */
export function concisePurpose(purpose: string): string {
  const whole = withoutOwner(purpose);
  const concise = whole
    .replace(/(`[^`]*`)|\*\*/g, (_match, code?: string) => code ?? "")
    .replace(/\s*\([^()]*\b(?:spec \d{3}|TASK-\d+)[^()]*\)/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.,;:\s—-]+$/, "");
  // A purpose that was nothing but a citation keeps it rather than rendering as `TODO purpose`.
  return concise === "" ? whole : concise;
}

export function truncate(text: string, limit = PURPOSE_LIMIT): string {
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit);
  const space = cut.lastIndexOf(" ");
  return `${(space > limit * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * Which test files import which source file. Only relative specifiers are resolved (the repository
 * has no path aliases in tests), and a specifier without an extension is matched against the
 * candidate paths with `.ts`, `.tsx` and `/index.ts` appended.
 */
export function testIndex(root: string): Map<string, string[]> {
  const index = new Map<string, string[]>();
  const testFiles = filesUnder(root, "tests", [".ts", ".tsx"]);
  for (const file of testFiles) {
    const source = readFileSync(join(root, file), "utf8");
    const specifiers = [
      ...source.matchAll(/from\s+"([^"]+)"/g),
      ...source.matchAll(/import\(\s*"([^"]+)"/g),
    ]
      .map((match) => match[1] ?? "")
      .filter((specifier) => specifier.startsWith("."));
    for (const specifier of new Set(specifiers)) {
      const resolved = relative(
        root,
        resolve(dirname(join(root, file)), specifier),
      )
        .split("\\")
        .join("/");
      for (const candidate of [
        resolved,
        `${resolved}.ts`,
        `${resolved}.tsx`,
        `${resolved}/index.ts`,
      ]) {
        const bucket = index.get(candidate);
        if (bucket === undefined) index.set(candidate, [file]);
        else if (!bucket.includes(file)) bucket.push(file);
      }
    }
  }
  for (const bucket of index.values()) bucket.sort();
  return index;
}

/** The `pnpm` script that runs each `scripts/*.ts` file, keyed by repository-relative path. */
export function scriptNames(root: string): Map<string, string[]> {
  const manifest: unknown = JSON.parse(
    readFileSync(join(root, "package.json"), "utf8"),
  );
  const scripts =
    typeof manifest === "object" &&
    manifest !== null &&
    "scripts" in manifest &&
    typeof manifest.scripts === "object" &&
    manifest.scripts !== null
      ? (manifest.scripts as Record<string, string>)
      : {};
  const byPath = new Map<string, string[]>();
  for (const [name, command] of Object.entries(scripts)) {
    for (const match of command.matchAll(/(?:scripts|seed)\/[\w./-]+\.ts/g)) {
      const path = match[0];
      const bucket = byPath.get(path);
      if (bucket === undefined) byPath.set(path, [name]);
      else if (!bucket.includes(name)) bucket.push(name);
    }
  }
  return byPath;
}

function entryFor(
  root: string,
  path: string,
  label: string,
  tests: Map<string, string[]>,
  scripts?: Map<string, string[]>,
): MapEntry {
  const source = readFileSync(join(root, path), "utf8");
  const purpose = concisePurpose(purposeOf(source));
  const script = scripts?.get(path)?.[0];
  return {
    path,
    label,
    purpose: purpose === "" ? MISSING_PURPOSE : truncate(purpose),
    spec: specOf(source),
    tests: tests.get(path) ?? [],
    ...(script === undefined ? {} : { script }),
  };
}

export interface CodebaseMap {
  readonly modules: MapEntry[];
  readonly config: MapEntry[];
  readonly routes: MapEntry[];
  readonly scripts: MapEntry[];
  readonly layers: { readonly layer: string; readonly files: number }[];
}

/** Every entry the map lists, collected from the tree. */
export function collect(root: string): CodebaseMap {
  const tests = testIndex(root);
  const scripts = scriptNames(root);

  const modules = filesUnder(root, "src/modules", [".ts"])
    .filter((path) => /^src\/modules\/[^/]+\/index\.ts$/.test(path))
    .map((path) =>
      entryFor(root, path, path.split("/")[2] ?? path, testIndex1(tests, path)),
    );

  const config = filesUnder(root, "src/config", [".ts"]).map((path) =>
    entryFor(root, path, path.replace("src/config/", ""), tests),
  );

  const routes = filesUnder(root, "src/app", [".ts", ".tsx"]).map((path) =>
    entryFor(root, path, path.replace("src/app/", ""), tests),
  );

  const scriptEntries = filesUnder(root, "scripts", [".ts"]).map((path) =>
    entryFor(root, path, path.replace("scripts/", ""), tests, scripts),
  );

  const layers = TEST_LAYERS.map((layer) => ({
    layer,
    files: filesUnder(root, `tests/${layer}`, [
      ".ts",
      ".tsx",
      ".json",
      ".md",
      ".css",
    ]).length,
  })).filter((entry) => entry.files > 0);

  return { modules, config, routes, scripts: scriptEntries, layers };
}

/**
 * A module's tests are the tests importing anything under `src/modules/<name>/`, not only the
 * barrel — the unit suite imports `…/i18n/messages.ts` directly.
 */
function testIndex1(
  tests: Map<string, string[]>,
  barrel: string,
): Map<string, string[]> {
  const prefix = barrel.replace(/index\.ts$/, "");
  const files = new Set<string>();
  for (const [target, importers] of tests) {
    if (target.startsWith(prefix) && target.endsWith(".ts")) {
      for (const importer of importers) files.add(importer);
    }
  }
  return new Map([[barrel, [...files].sort()]]);
}

/** The spec column: the number alone (`005`, `015, 016`); the header already says "Spec". */
export function specCell(spec: string): string {
  return spec.replace(/^spec /, "");
}

/** The tests column: the first `TESTS_LISTED` files without the `tests/` prefix, then `+N`. */
export function testCell(tests: string[]): string {
  if (tests.length === 0) return "—";
  const shown = tests
    .slice(0, TESTS_LISTED)
    .map((test) => `\`${test.replace(/^tests\//, "")}\``)
    .join(", ");
  const rest = tests.length - TESTS_LISTED;
  return rest > 0 ? `${shown} +${String(rest)}` : shown;
}

function table(
  header: readonly string[],
  rows: readonly (readonly string[])[],
): string {
  return [
    `| ${header.join(" | ")} |`,
    `|${"---|".repeat(header.length)}`,
    ...rows.map((row) => `| ${row.join(" | ")} |`),
  ].join("\n");
}

/** The hard cap on every file the generator writes, the index and each area (spec 001 §14 A21). */
export const FILE_CAP_BYTES = 20 * 1024;

/** True when `text` fits the cap, counted in UTF-8 bytes rather than characters. */
export function withinCap(text: string, cap = FILE_CAP_BYTES): boolean {
  return Buffer.byteLength(text, "utf8") <= cap;
}

/** Which of the four collected lists an area draws its entries from. */
export type AreaKind = "modules" | "config" | "routes" | "scripts";

/**
 * One area file (TASK-577): the entries of one kind whose label `owns` accepts. Within a kind the
 * first area that owns a label takes it, and the last area of every kind owns everything, so each
 * entry lands in exactly one file and a new route can never fall through the index.
 */
export interface Area {
  readonly slug: string;
  readonly title: string;
  readonly purpose: string;
  readonly kind: AreaKind;
  readonly owns: (label: string) => boolean;
}

const everything = (): boolean => true;

/** The admin sections that edit what the site shows, as opposed to running orders and money. */
const ADMIN_CONTENT =
  /^admin\/\(signed-in\)\/(?:blog|catalogue|countries|feeds|flags|media|publish|search|translations)\//;
/** The locale route groups a buyer reaches after choosing a bouquet. */
const BUYER_GROUPS = /^\[locale\]\/\((?:account|checkout|review|track)\)\//;

/** The areas in index order. A route area splits off when its file nears `FILE_CAP_BYTES`. */
export const AREAS: readonly Area[] = [
  {
    slug: "modules",
    title: "Modules",
    purpose:
      "Module barrels (`src/modules/*/index.ts`) with the tests that import them",
    kind: "modules",
    owns: everything,
  },
  {
    slug: "config",
    title: "Config",
    purpose: "Config and datasets (`src/config/`)",
    kind: "config",
    owns: everything,
  },
  {
    slug: "routes-shop",
    title: "Routes: shop",
    purpose:
      "Public pages under `src/app/[locale]/`: shop, product, info, header slots",
    kind: "routes",
    owns: (label) => label.startsWith("[locale]/") && !BUYER_GROUPS.test(label),
  },
  {
    slug: "routes-buyer",
    title: "Routes: buyer",
    purpose:
      "Checkout, account, tracking and review routes under `src/app/[locale]/`",
    kind: "routes",
    owns: (label) => BUYER_GROUPS.test(label),
  },
  {
    slug: "routes-admin-content",
    title: "Routes: admin content",
    purpose:
      "Admin CMS sections: blog, catalogue, countries, media, feeds, translations",
    kind: "routes",
    owns: (label) => ADMIN_CONTENT.test(label),
  },
  {
    slug: "routes-admin",
    title: "Routes: admin operations",
    purpose:
      "Every other `src/app/admin/` route: orders, partners, finance, risk, sign-in",
    kind: "routes",
    owns: (label) => label.startsWith("admin/"),
  },
  {
    slug: "routes-platform",
    title: "Routes: platform",
    purpose:
      "API, vendor portal, dev pages, sitemaps, feeds and the root layout files",
    kind: "routes",
    owns: everything,
  },
  {
    slug: "scripts",
    title: "Scripts",
    purpose: "`scripts/*.ts` with the `pnpm` script that runs each",
    kind: "scripts",
    owns: everything,
  },
];

/** Where the area files live, relative to the repository root. */
export const AREA_DIR = "docs/codebase-map";

export function areaPath(area: Area): string {
  return `${AREA_DIR}/${area.slug}.md`;
}

/** Every entry of `map`, each assigned to the first area of its kind that owns its label. */
export function assignAreas(
  map: CodebaseMap,
  areas: readonly Area[] = AREAS,
): { readonly area: Area; readonly entries: MapEntry[] }[] {
  const assigned = areas.map((area) => ({ area, entries: [] as MapEntry[] }));
  for (const kind of ["modules", "config", "routes", "scripts"] as const) {
    for (const entry of map[kind]) {
      const home = assigned.find(
        ({ area }) => area.kind === kind && area.owns(entry.label),
      );
      if (home === undefined) {
        throw new Error(`${entry.path}: no ${kind} area owns it`);
      }
      home.entries.push(entry);
    }
  }
  return assigned;
}

/** The table an area prints, by the kind of entry it holds. */
function areaTable(kind: AreaKind, entries: readonly MapEntry[]): string {
  const name = (entry: MapEntry): string => `\`${entry.label}\``;
  switch (kind) {
    case "modules":
      return table(
        ["Module", "Purpose", "Spec", "Tests"],
        entries.map((entry) => [
          name(entry),
          entry.purpose,
          specCell(entry.spec),
          testCell(entry.tests),
        ]),
      );
    case "scripts":
      return table(
        ["Script", "`pnpm`", "Purpose"],
        entries.map((entry) => [
          name(entry),
          entry.script === undefined ? "—" : `\`${entry.script}\``,
          entry.purpose,
        ]),
      );
    case "config":
    case "routes":
      return table(
        ["File", "Purpose", "Spec"],
        entries.map((entry) => [
          name(entry),
          entry.purpose,
          specCell(entry.spec),
        ]),
      );
  }
}

const ROOT_OF: Record<AreaKind, string> = {
  modules: "src/modules/",
  config: "src/config/",
  routes: "src/app/",
  scripts: "scripts/",
};

/** One area file: a link back to the index, what the area holds, and its table. */
export function renderArea(area: Area, entries: readonly MapEntry[]): string {
  return [
    `# Codebase map: ${area.title}`,
    "",
    "Generated by `pnpm codebase:map`; do not edit. Change the file's doc comment and re-run the",
    "generator. The index is [`docs/codebase-map.md`](../codebase-map.md).",
    "",
    `${area.purpose}. Paths are relative to \`${ROOT_OF[area.kind]}\`.`,
    "",
    areaTable(area.kind, entries),
    "",
  ].join("\n");
}

/** The generated half of the index, ending with a blank line before the hand-maintained tail. */
export function renderIndex(
  map: CodebaseMap,
  assigned: readonly { readonly area: Area; readonly entries: MapEntry[] }[],
): string {
  return [
    "# Codebase map",
    "",
    "Generated by `pnpm codebase:map` from the module barrels, `src/config/`, `src/app/**`,",
    '`scripts/*.ts` and `tests/<layer>/`. **Do not edit above the "Where does X live?" heading** —',
    "edit the doc comment of the file instead and re-run the generator. `pnpm codebase:map --check`",
    "fails when this index or an area file is stale, over 20 KB, or when a file has no purpose",
    "(spec 001 §14 A15, AC-33).",
    "",
    "Read this index first, then only the area file your task touches: each lists one line per file",
    "with its purpose and owning spec, so you can open the two or three files the task needs.",
    "",
    "## Areas",
    "",
    table(
      ["Area", "What it holds", "Entries"],
      assigned.map(({ area, entries }) => [
        `[${area.title}](codebase-map/${area.slug}.md)`,
        area.purpose,
        String(entries.length),
      ]),
    ),
    "",
    "## Test layers (`tests/`)",
    "",
    table(
      ["Layer", "Files"],
      map.layers.map((entry) => [
        `\`tests/${entry.layer}/\``,
        String(entry.files),
      ]),
    ),
    "",
  ].join("\n");
}

/**
 * Every file the generator owns, path → contents: the index (its hand-maintained tail taken from
 * `committed`) and one file per area.
 */
export function renderFiles(
  map: CodebaseMap,
  committed: string,
): Map<string, string> {
  const assigned = assignAreas(map);
  const index = committed.indexOf(HAND_MAINTAINED_HEADING);
  const tail =
    index === -1
      ? `${HAND_MAINTAINED_HEADING}\n\n${table(["Question", "Where"], [["TODO", "TODO"]])}\n`
      : committed.slice(index);
  const files = new Map<string, string>([
    [MAP_PATH, `${renderIndex(map, assigned)}\n${tail.replace(/\n*$/, "\n")}`],
  ]);
  for (const { area, entries } of assigned) {
    files.set(areaPath(area), renderArea(area, entries));
  }
  return files;
}

function readOrEmpty(root: string, path: string): string {
  try {
    return readFileSync(join(root, path), "utf8");
  } catch {
    return "";
  }
}

export function readCommitted(root: string): string {
  return readOrEmpty(root, MAP_PATH);
}

/** The `.md` files under `AREA_DIR` the generator did not write. */
function strayAreaFiles(root: string, expected: Map<string, string>): string[] {
  return filesUnder(root, AREA_DIR, [".md"]).filter(
    (path) => !expected.has(path),
  );
}

/** Everything wrong with the committed index and area files (empty = healthy). */
export function checkMap(root: string, cap = FILE_CAP_BYTES): string[] {
  const problems: string[] = [];
  const committed = readCommitted(root);
  if (committed === "") {
    problems.push(`${MAP_PATH} is missing — run \`pnpm codebase:map\``);
    return problems;
  }
  if (!committed.includes(HAND_MAINTAINED_HEADING)) {
    problems.push(
      `${MAP_PATH} has no "${HAND_MAINTAINED_HEADING}" section — the hand-maintained table must stay`,
    );
  }
  const map = collect(root);
  for (const entry of [
    ...map.modules,
    ...map.config,
    ...map.routes,
    ...map.scripts,
  ]) {
    if (entry.purpose === MISSING_PURPOSE) {
      problems.push(
        `${entry.path}: no doc comment — add a first doc-comment line or an \`@purpose\` tag`,
      );
    }
  }
  const expected = renderFiles(map, committed);
  for (const [path, contents] of expected) {
    const onDisk = readOrEmpty(root, path);
    if (onDisk !== contents) {
      problems.push(
        `${path} is stale — run \`pnpm codebase:map\` and commit the result`,
      );
    }
    if (!withinCap(contents, cap)) {
      problems.push(
        `${path} is ${String(Buffer.byteLength(contents, "utf8"))} bytes, over the ${String(cap)}-byte cap — split its area in \`AREAS\``,
      );
    }
  }
  for (const path of strayAreaFiles(root, expected)) {
    problems.push(`${path} is not an area — run \`pnpm codebase:map\``);
  }
  return problems;
}

/**
 * Rewrites the index and every area file, preserving the index's hand-maintained tail, and
 * removes `.md` files under `AREA_DIR` that are no longer an area. Returns bytes per file.
 */
export function writeMap(root: string): Map<string, number> {
  const files = renderFiles(collect(root), readCommitted(root));
  mkdirSync(join(root, AREA_DIR), { recursive: true });
  for (const path of strayAreaFiles(root, files)) rmSync(join(root, path));
  const sizes = new Map<string, number>();
  for (const [path, contents] of files) {
    writeFileSync(join(root, path), contents, "utf8");
    sizes.set(path, Buffer.byteLength(contents, "utf8"));
  }
  return sizes;
}

const isMain =
  typeof process.argv[1] === "string" &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const args = process.argv.slice(2);
  const root = resolve(
    args.find((arg) => !arg.startsWith("--")) ?? process.cwd(),
  );
  if (args.includes("--check")) {
    const problems = checkMap(root);
    if (problems.length > 0) {
      for (const problem of problems)
        process.stderr.write(`codebase map: ${problem}\n`);
      process.exit(1);
    }
    const files = renderFiles(collect(root), readCommitted(root));
    const largest = Math.max(
      ...[...files.values()].map((text) => Buffer.byteLength(text, "utf8")),
    );
    process.stdout.write(
      `codebase map ok: ${MAP_PATH} and ${String(files.size - 1)} area file(s) are current ` +
        `(index ${String(Buffer.byteLength(files.get(MAP_PATH) ?? "", "utf8"))} bytes, ` +
        `largest file ${String(largest)} bytes)\n`,
    );
  } else {
    const sizes = writeMap(root);
    for (const [path, bytes] of sizes) {
      process.stdout.write(`wrote ${path}: ${String(bytes)} bytes\n`);
    }
  }
}
