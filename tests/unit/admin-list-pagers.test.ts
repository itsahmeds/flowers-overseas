/**
 * TASK-596: no admin list stops silently. Each read below counts the rows its filters match,
 * then reads one page of them with `LIMIT` and `OFFSET`, and returns where that page sits, so the
 * list can say "{first} to {last} of {total}" and offer the rest. One test per finding:
 *
 *  - ADM-8, `/admin/media` (spec 012b §2.7): was the newest 200 with no offset;
 *  - ADM-9, `/admin/reviews` (spec 022a AC-16): was the oldest 100 of each tab; oldest first stays;
 *  - ADM-13, `/admin/audit` (spec 012 §2.3): was the newest 100; the entity filter now offers every
 *    table the audit trigger is attached to, and one row of it by id;
 *  - ADM-16, `/admin/applications` (spec 012 §2.5): was every application on every open and every
 *    move; the detail and each move now read the one row by id;
 *  - ADM-17, `/admin/catalogue/products` (spec 012b §5.3): was every product, read twice; now one
 *    aggregate read gives every count, then one page, and `q` finds a SKU or a name.
 *
 * No database: the raw `sql` reads are captured through `PgDialect`, the query-builder reads
 * through drizzle's `pg-proxy` driver, and each answers with the counts the test needs.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pg-proxy";
import { describe, expect, it } from "vitest";

import {
  AUDIT_ENTITIES,
  AUDIT_PAGE_SIZE,
  listAuditEntries,
  parseAuditFilter,
} from "../../src/modules/admin/audit.ts";
import {
  CATALOGUE_PAGE_SIZE,
  CatalogueListFilterSchema,
  catalogueList,
} from "../../src/modules/admin/catalogue.ts";
import {
  MEDIA_PAGE_SIZE,
  MediaListFilterSchema,
  mediaList,
} from "../../src/modules/admin/media.ts";
import type { AdminRunner } from "../../src/modules/admin/users.ts";
import {
  APPLICATIONS_PAGE_SIZE,
  applicationById,
  listApplications,
  markApplicationContacted,
} from "../../src/modules/partners/admin/applications.ts";
import type { PartnerAdminRunner } from "../../src/modules/partners/admin/commands.ts";
import {
  REVIEW_QUEUE_PAGE_SIZE,
  reviewQueue,
} from "../../src/modules/reviews/moderate.ts";

const dialect = new PgDialect();
const repoRoot = resolve(__dirname, "../..");

interface Statement {
  readonly sql: string;
  readonly params: unknown[];
}

/** A raw-`sql` runner: every statement captured, each answered by `answer`. */
function rawHarness(
  answer: (sql: string) => readonly Readonly<Record<string, unknown>>[],
) {
  const statements: Statement[] = [];
  const executor = {
    execute: (query: SQL) => {
      const { sql, params } = dialect.sqlToQuery(query);
      statements.push({ sql, params });
      return Promise.resolve(answer(sql));
    },
  };
  const run = ((_context, fn) => fn(executor as never)) as AdminRunner;
  return { statements, executor, run };
}

/** A query-builder runner over `pg-proxy`: every statement captured, each answered by `answer`. */
function proxyHarness(answer: (sql: string) => unknown[][]) {
  const statements: Statement[] = [];
  const db = drizzle((sql, params) => {
    statements.push({ sql, params });
    return Promise.resolve({ rows: answer(sql) });
  });
  const run = ((_context, fn) => fn(db as never)) as AdminRunner &
    PartnerAdminRunner;
  return { statements, run };
}

/** The `LIMIT` and `OFFSET` values a statement binds, read from its last two placeholders. */
function window(statement: Statement | undefined): [unknown, unknown] {
  const match = /limit \$(\d+) offset \$(\d+)\s*$/iu.exec(
    statement?.sql.trim() ?? "",
  );
  if (match === null) return [undefined, undefined];
  return [
    statement?.params[Number(match[1]) - 1],
    statement?.params[Number(match[2]) - 1],
  ];
}

const admin = { userId: "u", requestId: "r", roles: ["admin"] as const };

describe("ADM-8 · /admin/media reads one page of the photos and says how many match", () => {
  const harness = () =>
    rawHarness((sql) =>
      sql.includes("AS photos")
        ? [{ photos: 260, waiting: 4, matched: 250 }]
        : [],
    );

  it("reads page 3 as rows 201 to 250 of the 250 that match, not a fixed newest 200", async () => {
    const h = harness();
    const view = await mediaList(
      admin,
      MediaListFilterSchema.parse({ state: "approved", page: "3" }),
      h.run,
    );
    expect(MEDIA_PAGE_SIZE).toBe(100);
    expect(window(h.statements.at(-1))).toEqual([100, 200]);
    expect(view.pager).toMatchObject({
      page: 3,
      first: 201,
      last: 250,
      count: 250,
    });
    expect(view.photoCount).toBe(260);
    expect(view.waitingCount).toBe(4);
  });

  it("counts the photos the filters match with the same filters as the page it reads", async () => {
    const h = harness();
    await mediaList(
      admin,
      MediaListFilterSchema.parse({ state: "pending" }),
      h.run,
    );
    const [counts, list] = h.statements;
    expect(counts?.sql).toContain("AS matched");
    expect(counts?.params).toContain("pending");
    expect(list?.params).toContain("pending");
    expect(window(list)).toEqual([100, 0]);
  });
});

describe("ADM-9 · /admin/reviews pages through every review of a tab, oldest first", () => {
  it("reads page 3 of 250 published reviews as rows 101 to 150, still oldest first (AC-16)", async () => {
    const h = rawHarness((sql) =>
      sql.includes("count(*) AS total") ? [{ total: "250" }] : [],
    );
    const page = await reviewQueue(h.executor, {
      status: "published",
      rating: 2,
      page: 3,
    });
    expect(REVIEW_QUEUE_PAGE_SIZE).toBe(50);
    const [counted, list] = h.statements;
    expect(counted?.params).toContain(2);
    expect(list?.sql).toMatch(/ORDER BY r\.created_at, r\.id\s+LIMIT/u);
    expect(window(list)).toEqual([50, 100]);
    expect(page.pager).toMatchObject({
      page: 3,
      pages: 5,
      first: 101,
      last: 150,
      count: 250,
    });
  });
});

describe("ADM-13 · /admin/audit pages through the log and filters by every audited table and one row", () => {
  it("reads page 2 of the matching rows as rows 101 to 200, newest first", async () => {
    const h = proxyHarness((sql) => (sql.includes("count(*)") ? [[340]] : []));
    const result = await listAuditEntries(
      { userId: "u" },
      parseAuditFilter({ entity: "review", page: "2" }),
      "Europe/Tallinn",
      h.run,
    );
    expect(AUDIT_PAGE_SIZE).toBe(100);
    expect(window(h.statements.at(-1))).toEqual([100, 100]);
    expect(result.pager).toMatchObject({
      page: 2,
      first: 101,
      last: 200,
      count: 340,
    });
  });

  it("narrows the log to one row by its id, in the count and in the page", async () => {
    const h = proxyHarness((sql) => (sql.includes("count(*)") ? [[3]] : []));
    const id = "3f2a8c4e-1b2d-4c3e-8f9a-0b1c2d3e4f5a";
    await listAuditEntries(
      { userId: "u" },
      parseAuditFilter({ entity: "admin_order_action", entityId: id }),
      "Europe/Tallinn",
      h.run,
    );
    for (const statement of h.statements) {
      expect(statement.sql).toContain('"entity_id" = $');
      expect(statement.params).toContain(id);
      expect(statement.params).toContain("admin_order_action");
    }
  });

  it("keeps a table spec 012's first list did not name, and drops an id that is free text", () => {
    expect(
      parseAuditFilter({
        entity: "review",
        entityId: "jane@example.com",
        page: "4",
      }),
    ).toEqual({ entity: "review", page: 4 });
    expect(
      parseAuditFilter({ entity: "product", entityId: "FO-BQ-031" }),
    ).toEqual({
      entity: "product",
      entityId: "FO-BQ-031",
    });
  });

  it("offers, once each, every table a migration attaches audit_row_change() to", () => {
    const dir = join(repoRoot, "db/migrations");
    const triggered = new Set<string>();
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".sql") || file.endsWith(".down.sql")) continue;
      const source = readFileSync(join(dir, file), "utf8");
      for (const match of source.matchAll(
        /CREATE TRIGGER \w+\s+AFTER [A-Z ]+ ON public\.(\w+)\s+FOR EACH ROW EXECUTE FUNCTION public\.audit_row_change\(/gu,
      )) {
        triggered.add(match[1] ?? "");
      }
    }
    expect(triggered.size).toBeGreaterThan(50);
    const offered = new Set<string>(AUDIT_ENTITIES);
    expect([...triggered].filter((table) => !offered.has(table))).toEqual([]);
    expect(offered.size).toBe(AUDIT_ENTITIES.length);
  });
});

describe("ADM-16 · /admin/applications reads one page, and one application by id", () => {
  it("reads page 2 of the new applications as rows 51 to 100, with every status counted in one grouped read", async () => {
    const h = proxyHarness((sql) =>
      sql.includes("group by")
        ? [
            ["new", 120],
            ["rejected", 900],
          ]
        : [],
    );
    const result = await listApplications(
      { userId: "u" },
      { status: "new", page: 2 },
      h.run,
    );
    expect(APPLICATIONS_PAGE_SIZE).toBe(50);
    expect(result.counts).toEqual({
      new: 120,
      contacted: 0,
      rejected: 900,
      converted: 0,
    });
    expect(result.pager).toMatchObject({
      page: 2,
      first: 51,
      last: 100,
      count: 120,
    });
    const list = h.statements.at(-1);
    expect(list?.params).toContain("new");
    expect(window(list)).toEqual([50, 50]);
  });

  it("opens one application with one read of that row", async () => {
    const h = proxyHarness(() => []);
    const id = "5d1c2b3a-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
    expect(await applicationById({ userId: "u" }, id, h.run)).toBeUndefined();
    expect(h.statements).toHaveLength(1);
    expect(h.statements[0]?.sql).toMatch(
      /where "partner_application"\."id" = \$1$/u,
    );
    expect(h.statements[0]?.params).toEqual([id]);
  });

  it("checks a move against the one row, never the whole list", async () => {
    const h = proxyHarness(() => []);
    const id = "5d1c2b3a-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
    const result = await markApplicationContacted(
      { userId: "u" },
      { applicationId: id, updatedAt: "2026-12-01T10:00:00.000Z" },
      h.run,
    );
    expect(result).toEqual({ ok: false, reason: "not_found" });
    const reads = h.statements.filter((s) => s.sql.startsWith("select"));
    expect(reads).toHaveLength(1);
    expect(reads[0]?.params).toEqual([id]);
  });
});

describe("ADM-17 · /admin/catalogue/products reads the catalogue once, a page at a time, searchable", () => {
  const harness = () =>
    rawHarness((sql) =>
      sql.includes("AS matched")
        ? [{ products: 320, florist: 7, seed: 84, matched: 130 }]
        : [],
    );

  it("gives the header's counts and the filtered total from one read, then reads page 3 as rows 101 to 130", async () => {
    const h = harness();
    const view = await catalogueList(
      admin,
      CatalogueListFilterSchema.parse({ status: "active", page: "3" }),
      h.run,
    );
    expect(CATALOGUE_PAGE_SIZE).toBe(50);
    expect(h.statements).toHaveLength(2);
    expect(view.counts).toEqual({ products: 320, florist: 7, seed: 84 });
    expect(view.pager).toMatchObject({
      page: 3,
      first: 101,
      last: 130,
      count: 130,
    });
    expect(window(h.statements[1])).toEqual([50, 100]);
  });

  it("finds a SKU or a part of the English name with `q`, in the count and in the page", async () => {
    const h = harness();
    await catalogueList(
      admin,
      CatalogueListFilterSchema.parse({ q: " Amber Hour " }),
      h.run,
    );
    for (const statement of h.statements) {
      expect(statement.sql).toContain("strpos(lower(p.sku), lower(");
      expect(statement.sql).toContain(
        "strpos(lower(coalesce(t.name, '')), lower(",
      );
      expect(statement.params).toContain("Amber Hour");
    }
  });
});
