/**
 * Migration `0011` read as text, against `db/rls.ts` and the Drizzle mirror (spec 002 §2 "RLS and
 * roles", AC-16, AC-17, AC-18; TASK-023). The connected half is
 * `tests/integration/rls-policies.test.ts`.
 *
 * Coverage is the property: every table the mirror declares has RLS enabled and its staff policy;
 * every table is classified in `db/rls.ts`; each class gets exactly the policies its class says,
 * and no other; the rollback undoes every policy, every `ENABLE` and every helper.
 */
import { readdirSync } from "node:fs";

import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import * as schema from "../../db/schema/index.ts";
import {
  BUILD_ROLE_BLOG_TABLES,
  BUILD_ROLE_FILTERED_TABLES,
  BUILD_ROLE_READ_TABLES,
  BUILD_ROLE_SIGNAL_TABLES,
  CUSTOMER_SCOPED_TABLES,
  CUSTOMER_VIEWS,
  PARTNER_FILTERED_TABLES,
  PARTNER_SCOPED_TABLES,
  PARTNER_VIEWS,
  PUBLIC_FILTERED_TABLES,
  PUBLIC_INSERT_ONLY_TABLES,
  PUBLIC_REFERENCE_TABLES,
  PUBLIC_VIEWS,
  RLS_EXEMPT_TABLES,
  SELF_SCOPED_TABLES,
  STAFF_ONLY_TABLES,
  SYSTEM_ONLY_TABLES,
  SYSTEM_WRITE_ADMIN_READ_TABLES,
  SYSTEM_WRITE_PUBLIC_READ_TABLES,
} from "../../db/rls.ts";
import {
  MIGRATIONS_DIR,
  createdTables,
  readMigration,
} from "./support/migration-sql.ts";

/**
 * The RLS of a table created **after** `0011` lives in the migration that creates it (spec 012's
 * `0014_admin_identity`, TASK-217): its `ENABLE ROW LEVEL SECURITY` and staff policy are read
 * from there, and its rollback drops the table (and the policies with it) instead of disabling
 * RLS in `0011`'s rollback.
 */
const LATER_MIGRATIONS = readdirSync(MIGRATIONS_DIR)
  .filter((file) => /^\d{4}_[a-z0-9_]+\.sql$/.test(file))
  .filter((file) => !file.endsWith(".down.sql") && file > "0011_")
  .filter((file) => !file.startsWith("0011_"))
  .sort();
const LATER_TABLES = new Set(
  LATER_MIGRATIONS.flatMap((file) => createdTables(readMigration(file))),
);
const LATER_DOWNS = LATER_MIGRATIONS.map((file) =>
  readMigration(file.replace(/\.sql$/, ".down.sql")),
).join("\n");

const up0011 = readMigration("0011_rls_policies.sql");
const up = [up0011, ...LATER_MIGRATIONS.map(readMigration)].join("\n");
const down = readMigration("0011_rls_policies.down.sql");

const MIRROR = Object.values(schema)
  .filter(
    (value) =>
      value !== null &&
      typeof value === "object" &&
      Symbol.for("drizzle:IsDrizzleTable") in value,
  )
  .map((table) => getTableConfig(table as PgTable).name)
  .sort();

const ref = (table: string): string =>
  table === "order" ? 'public\\."order"' : `public\\.${table}`;

interface Policy {
  name: string;
  table: string;
  command: string;
  using: string;
  check: string;
}

/** Every `TO app_web` policy any forward migration creates, in file order. */
const CREATED_POLICIES: Policy[] = [
  ...up.matchAll(
    /CREATE POLICY (\w+) ON public\.(?:"(\w+)"|(\w+)) FOR (\w+) TO app_web\s+USING \(([\s\S]*?)\)(?:\s+WITH CHECK \(([\s\S]*?)\))?;/g,
  ),
].map((m) => ({
  name: m[1] ?? "",
  table: m[2] ?? m[3] ?? "",
  command: m[4] ?? "",
  using: (m[5] ?? "").replace(/\s+/g, " "),
  check: (m[6] ?? "").replace(/\s+/g, " "),
}));

/**
 * The policies in force after every forward migration: a later migration's `DROP POLICY` removes
 * one an earlier file created (spec 022a's `0029` drops `0011`'s `review_read`). A drop is matched
 * against the creations of the files before it, so a drop and re-create keeps the new one.
 */
const DROPPED = new Set(
  LATER_MIGRATIONS.flatMap((file) =>
    [
      ...readMigration(file).matchAll(
        /^DROP POLICY (?:IF EXISTS )?(\w+) ON public\.(?:"(\w+)"|(\w+));/gm,
      ),
    ].map((m) => `${m[2] ?? m[3] ?? ""}.${m[1] ?? ""}`),
  ),
);
const POLICIES: Policy[] = CREATED_POLICIES.filter(
  (policy) =>
    !DROPPED.has(`${policy.table}.${policy.name}`) ||
    CREATED_POLICIES.filter(
      (other) => other.table === policy.table && other.name === policy.name,
    ).length > 1,
);

/** `0018`'s `TO app_build` read policies (spec 012b §5.1 item 1; TASK-292). */
const BUILD_POLICIES_WRITTEN: Policy[] = [
  ...up.matchAll(
    /CREATE POLICY (\w+) ON public\.(\w+) FOR (\w+) TO app_build\s+USING \(([\s\S]*?)\);/g,
  ),
].map((m) => ({
  name: m[1] ?? "",
  table: m[2] ?? "",
  command: m[3] ?? "",
  using: (m[4] ?? "").replace(/\s+/g, " "),
  check: "",
}));
/** In force: `0047` (TASK-373) drops `0018`'s `review_build_read`; the build reads `public_review`. */
const BUILD_POLICIES = BUILD_POLICIES_WRITTEN.filter(
  (policy) => !DROPPED.has(`${policy.table}.${policy.name}`),
);

/**
 * The policies in force after every migration: a later migration that drops and re-creates a
 * policy (`0026_payment_purchase`'s `payment_customer`, TASK-350) replaces the earlier text.
 */
/**
 * The policies alive after every migration, in migration order: a `DROP POLICY` with no later
 * `CREATE POLICY` of the same name removes it (`0029_reviews_close` drops `review_read`, so the
 * table is staff only and `public_review` is the public's read; TASK-368, TASK-522).
 */
const LIVE_POLICIES: ReadonlySet<string> = (() => {
  const live = new Set<string>();
  for (const m of up.matchAll(
    /(CREATE|DROP) POLICY (?:IF EXISTS )?(\w+) ON public\."?(\w+)"?/g,
  )) {
    const key = `${m[3] ?? ""}.${m[2] ?? ""}`;
    if (m[1] === "CREATE") live.add(key);
    else live.delete(key);
  }
  return live;
})();

const EFFECTIVE_POLICIES: Policy[] = [
  ...new Map(POLICIES.map((p) => [`${p.table}.${p.name}`, p])).values(),
].filter((p) => LIVE_POLICIES.has(`${p.table}.${p.name}`));

const policiesOf = (table: string): Policy[] =>
  EFFECTIVE_POLICIES.filter((p) => p.table === table);

/** Every `CREATE POLICY … ON <table>` name, whatever its shape (`FOR INSERT … WITH CHECK` too). */
const anyPolicyNamesOf = (table: string): string[] =>
  [
    ...up.matchAll(
      new RegExp(
        `CREATE POLICY (\\w+) ON ${ref(table)}\\s+(?:AS \\w+\\s+)?(?:FOR \\w+\\s+)?TO app_web\\b`,
        "g",
      ),
    ),
  ]
    .map((m) => m[1] ?? "")
    .filter((name) => LIVE_POLICIES.has(`${table}.${name}`));

/** `0022`'s insert-only policies: `FOR INSERT TO app_web WITH CHECK (…)` (spec 011 §5.1). */
const INSERT_POLICIES: Policy[] = [
  ...up.matchAll(
    /CREATE POLICY (\w+) ON public\.(\w+)\s+FOR INSERT TO app_web\s+WITH CHECK \(([\s\S]*?)\);/g,
  ),
].map((m) => ({
  name: m[1] ?? "",
  table: m[2] ?? "",
  command: "INSERT",
  using: "",
  check: (m[3] ?? "").replace(/\s+/g, " ").trim(),
}));

describe("migration 0011 — coverage", () => {
  it("opens with the ownership preamble, closes with RESET ROLE, and never forces RLS", () => {
    expect(up0011.trimStart().startsWith("SET LOCAL ROLE app_owner;")).toBe(
      true,
    );
    expect(up0011.trimEnd().endsWith("RESET ROLE;")).toBe(true);
    expect(up).not.toMatch(/FORCE ROW LEVEL SECURITY/);
  });

  it("every policy the file creates was parsed (none hides behind an odd layout)", () => {
    // The build role's policies (`0018`, spec 012b) and the insert-only ones (`0022`, spec 011)
    // are read by their own blocks below.
    expect(
      CREATED_POLICIES.length +
        BUILD_POLICIES_WRITTEN.length +
        INSERT_POLICIES.length,
    ).toBe([...up.matchAll(/CREATE POLICY/g)].length);
  });

  it("enables RLS on every table of the mirror, and on nothing else", () => {
    const enabled = [
      ...up.matchAll(
        /ALTER TABLE public\.(?:"(\w+)"|(\w+)) ENABLE ROW LEVEL SECURITY;/g,
      ),
    ]
      .map((m) => m[1] ?? m[2] ?? "")
      .sort();
    expect(enabled).toEqual(MIRROR);
    for (const table of Object.keys(RLS_EXEMPT_TABLES)) {
      expect(MIRROR).not.toContain(table);
    }
  });

  it("gives every table its staff policy: admin and system, everything", () => {
    const withoutStaff: readonly string[] = [
      ...SYSTEM_ONLY_TABLES,
      ...SYSTEM_WRITE_ADMIN_READ_TABLES,
      ...SYSTEM_WRITE_PUBLIC_READ_TABLES,
    ];
    for (const table of MIRROR.filter((name) => !withoutStaff.includes(name))) {
      expect(policiesOf(table), table).toContainEqual({
        name: `${table}_staff`,
        table,
        command: "ALL",
        using: "app_is_staff()",
        check: "app_is_staff()",
      });
    }
  });

  it("classifies every table in db/rls.ts", () => {
    const classified = new Set<string>([
      ...PUBLIC_REFERENCE_TABLES,
      ...Object.keys(PUBLIC_FILTERED_TABLES),
      ...Object.keys(PARTNER_FILTERED_TABLES),
      ...Object.keys(PUBLIC_INSERT_ONLY_TABLES),
      ...Object.keys(PARTNER_SCOPED_TABLES),
      ...Object.keys(CUSTOMER_SCOPED_TABLES),
      ...SELF_SCOPED_TABLES,
      ...STAFF_ONLY_TABLES,
      ...SYSTEM_ONLY_TABLES,
      ...SYSTEM_WRITE_ADMIN_READ_TABLES,
      ...SYSTEM_WRITE_PUBLIC_READ_TABLES,
    ]);
    expect([...classified].sort()).toEqual(MIRROR);
  });
});

describe("migration 0011 — each class gets exactly its policies", () => {
  it("system-only tables have exactly one policy, for app.role = 'system' (spec 010 §5.1 B)", () => {
    expect(SYSTEM_ONLY_TABLES.length).toBeGreaterThan(0);
    for (const table of SYSTEM_ONLY_TABLES) {
      expect(policiesOf(table), table).toEqual([
        {
          name: `${table}_system`,
          table,
          command: "ALL",
          using: "public.app_current_role() = 'system'",
          check: "public.app_current_role() = 'system'",
        },
      ]);
    }
  });

  it("system-write, admin-read tables have exactly those two policies (spec 010 §14 A-founder-2026-10-22)", () => {
    expect(SYSTEM_WRITE_ADMIN_READ_TABLES).toEqual([
      "purchase",
      "basket_reminder",
      "risk_identity",
      "risk_assessment",
      "risk_pause",
      "waitlist_signup",
      // spec 046 §5.1 (0055, TASK-454): the feed parity runs.
      "merchant_feed_check",
      // spec 045 §5.1 (0064, TASK-407): site search's anonymised counts.
      "search_query_daily",
      "search_day_total",
    ]);
    for (const table of SYSTEM_WRITE_ADMIN_READ_TABLES) {
      expect(policiesOf(table), table).toEqual([
        {
          name: `${table}_system`,
          table,
          command: "ALL",
          using: "public.app_current_role() = 'system'",
          check: "public.app_current_role() = 'system'",
        },
        {
          name: `${table}_admin`,
          table,
          command: "SELECT",
          using: "public.app_current_role() = 'admin'",
          check: "",
        },
      ]);
    }
  });

  it("system-write, public-read tables: the system writes, public, customer and admin read, a partner nothing (spec 045 §5.1, AC-18)", () => {
    expect(SYSTEM_WRITE_PUBLIC_READ_TABLES).toEqual(["product_rank_signal"]);
    for (const table of SYSTEM_WRITE_PUBLIC_READ_TABLES) {
      expect(policiesOf(table), table).toEqual([
        {
          name: `${table}_system`,
          table,
          command: "ALL",
          using: "public.app_current_role() = 'system'",
          check: "public.app_current_role() = 'system'",
        },
        {
          name: `${table}_public`,
          table,
          command: "SELECT",
          using: "public.app_current_role() IN ('public', 'customer', 'admin')",
          check: "",
        },
      ]);
      expect(anyPolicyNamesOf(table), table).toEqual([
        `${table}_system`,
        `${table}_public`,
      ]);
    }
  });

  it("staff-only tables have no other policy (deny by default)", () => {
    for (const table of STAFF_ONLY_TABLES) {
      expect(
        policiesOf(table).map((p) => p.name),
        table,
      ).toEqual([`${table}_staff`]);
      // Whatever the policy's shape: an insert-only or a restrictive policy counts too.
      expect(anyPolicyNamesOf(table), table).toEqual([`${table}_staff`]);
    }
  });

  it("the public reference set is readable by everyone, unconditionally, and writable by staff only", () => {
    for (const table of PUBLIC_REFERENCE_TABLES) {
      expect(policiesOf(table), table).toEqual([
        expect.objectContaining({ name: `${table}_staff` }),
        {
          name: `${table}_read`,
          table,
          command: "SELECT",
          using: "true",
          check: "",
        },
      ]);
    }
  });

  it("media_asset and media_variant are public only where their condition holds; review is not public at all", () => {
    expect(
      policiesOf("media_asset").find((p) => p.name === "media_asset_read")
        ?.using,
    ).toBe("visibility = 'public'");
    // Spec 022a §5.1 (`0029`, AC-19): the public reads published reviews through
    // `public_review`, never the table.
    expect(DROPPED.has("review.review_read")).toBe(true);
    expect(policiesOf("review").map((p) => p.name)).toEqual(["review_staff"]);
    expect(
      policiesOf("media_variant").find((p) => p.name === "media_variant_read")
        ?.using,
    ).toMatch(/a\.visibility = 'public'/);
  });

  it("partner-scoped tables are keyed on a partner lookup, FOR ALL only for coverage and blackouts", () => {
    for (const [table, mode] of Object.entries(PARTNER_SCOPED_TABLES)) {
      const policy = policiesOf(table).find(
        (p) => p.name === `${table}_partner`,
      );
      expect(policy, table).toBeDefined();
      expect(policy?.using, table).toMatch(
        /^app_(is_partner_of|partner_owns_payout|partner_sees_order)\(\w+\)$/,
      );
      expect(policy?.command, table).toBe(mode === "write" ? "ALL" : "SELECT");
      if (mode === "write") expect(policy?.check).toBe(policy?.using);
    }
    expect(
      Object.entries(PARTNER_SCOPED_TABLES)
        .filter(([, mode]) => mode === "write")
        .map(([table]) => table)
        .sort(),
    ).toEqual(["partner_blackout", "partner_capacity_day", "partner_coverage"]);
    // Item 1: no row policy lets a partner at the order row or its lines.
    for (const table of ["order", "order_line"]) {
      expect(
        policiesOf(table).filter((p) => /partner/.test(p.using)),
        table,
      ).toEqual([]);
    }
  });

  it("customer-scoped tables are keyed on a customer lookup", () => {
    for (const [table, mode] of Object.entries(CUSTOMER_SCOPED_TABLES)) {
      const policies = policiesOf(table).filter((p) =>
        p.name.startsWith(`${table}_customer`),
      );
      expect(policies.length, table).toBeGreaterThan(0);
      for (const policy of policies) {
        expect(policy.using, table).toMatch(
          /^app_(is_customer_user|customer_owns\w*)\(\w+\)$/,
        );
      }
      const commands = policies.map((p) => p.command).sort();
      expect(commands, table).toEqual(
        mode === "write"
          ? ["ALL"]
          : mode === "read_update"
            ? ["SELECT", "UPDATE"]
            : ["SELECT"],
      );
    }
  });

  it("self-scoped tables match app_is_self(…), which needs a signed-in role", () => {
    for (const table of SELF_SCOPED_TABLES) {
      expect(
        policiesOf(table).find((p) => p.name === `${table}_self`)?.using,
        table,
      ).toMatch(/^app_is_self\(\w+\)$/);
    }
    expect(up).toMatch(
      /SELECT app_current_role\(\) IN \('customer', 'partner'\) AND person IS NOT NULL/,
    );
  });

  it("the ownership lookups are SECURITY DEFINER with a pinned search_path (item 3)", () => {
    for (const lookup of [
      "app_partner_sees_order",
      "app_partner_owns_payout",
      "app_customer_owns",
      "app_customer_owns_recipient",
      "app_customer_owns_order",
      "app_customer_owns_payment",
    ]) {
      expect(up, lookup).toMatch(
        new RegExp(
          `CREATE FUNCTION public\\.${lookup}\\(target uuid\\) RETURNS boolean\\s+LANGUAGE sql STABLE\\s+SECURITY DEFINER\\s+SET search_path = pg_catalog, public`,
        ),
      );
    }
    expect(up).toMatch(/AND \(a\.response IS NULL OR a\.response = 'accept'\)/);
  });

  it("the five views are security_barrier, list exactly db/rls.ts's columns, and are read-only to app_web", () => {
    for (const [view, columns] of Object.entries({
      ...PARTNER_VIEWS,
      ...CUSTOMER_VIEWS,
      ...PUBLIC_VIEWS,
    })) {
      // The view as the last migration that (re)creates it wrote it: `0047` (TASK-373) replaces
      // `0029`'s `public_review` with one more column.
      const match = [
        ...up.matchAll(
          new RegExp(
            `CREATE (?:OR REPLACE )?VIEW public\\.${view} WITH \\(security_barrier = true\\) AS\\s+SELECT ([\\s\\S]*?)\\s+FROM`,
            "g",
          ),
        ),
      ].at(-1);
      expect(match, view).not.toBeNull();
      expect(
        (match?.[1] ?? "").split(/,(?![^(]*\))/).map((c) =>
          c
            .trim()
            // `0044`'s `saleable_offer` reads `SELECT DISTINCT m.product_id, …, ci.country_id`.
            .replace(/^DISTINCT\s+/, "")
            .replace(/^\w+\./, "")
            .replace(/^[\s\S]* AS (\w+)$/, "$1"),
        ),
        view,
      ).toEqual([...columns]);
    }
    expect(up).toMatch(
      /REVOKE INSERT, UPDATE, DELETE ON public\.public_review FROM app_web;/,
    );
    expect(up).toMatch(
      /REVOKE INSERT, UPDATE, DELETE ON public\.partner_order, public\.partner_order_line,\s+public\.customer_order_event FROM app_web;/,
    );
  });

  it("the helpers read the session variables transaction-locally and parse what withDbContext writes", () => {
    expect(up).toContain("current_setting('app.role', true)");
    expect(up).toContain("current_setting('app.user_id', true)");
    expect(up).toContain("current_setting('app.partner_ids', true)");
    expect(up).toMatch(/string_to_array\(btrim\(/);
    expect(up).toContain("REVOKE CREATE ON SCHEMA public FROM PUBLIC;");
  });
});

describe("rollback 0011", () => {
  it("drops the views, every policy, RLS on every table, and every function it created", () => {
    // `0011`'s own policies; a later migration's policy on an `0011` table is dropped by that
    // migration's rollback (`0022_florists_v0`, below).
    for (const policy of POLICIES.filter(
      (p) =>
        !LATER_TABLES.has(p.table) &&
        up0011.includes(`CREATE POLICY ${p.name} `),
    )) {
      expect(down, policy.name).toMatch(
        new RegExp(
          `DROP POLICY IF EXISTS ${policy.name} ON ${ref(policy.table)};`,
        ),
      );
    }
    for (const table of MIRROR) {
      if (LATER_TABLES.has(table)) {
        // A guarded rollback (`0048_product_origin`: guard first, then the table) reads the
        // table before it drops it, so it says `DROP TABLE public.x;` without `IF EXISTS`.
        expect(LATER_DOWNS, table).toMatch(
          new RegExp(`DROP TABLE (IF EXISTS )?public\\.${table};`),
        );
        continue;
      }
      expect(down, table).toMatch(
        new RegExp(`ALTER TABLE ${ref(table)} DISABLE ROW LEVEL SECURITY;`),
      );
    }
    const helpers = [
      ...up0011.matchAll(/CREATE FUNCTION public\.(\w+)\(/g),
    ].map((m) => m[1]);
    expect(helpers).toHaveLength(14);
    for (const view of [
      ...Object.keys(PARTNER_VIEWS),
      ...Object.keys(CUSTOMER_VIEWS),
    ]) {
      expect(down).toContain(`DROP VIEW IF EXISTS public.${view};`);
    }
    expect(down).toMatch(
      /^DROP TRIGGER IF EXISTS customer_self_update_guard ON public\.customer;$/m,
    );
    for (const helper of helpers) {
      expect(down).toMatch(
        new RegExp(`DROP FUNCTION IF EXISTS public\\.${helper ?? ""}\\(`),
      );
    }
  });
});

/** Public reference tables created after `0018`, each granted to the build by its own migration. */
const LATER_BUILD_GRANTS: readonly string[] = [
  "country_calendar_day",
  ...BUILD_ROLE_SIGNAL_TABLES,
];

describe("migration 0018 — the build role reads the public set (spec 012b AC-4; TASK-292)", () => {
  const up0018 = readMigration("0018_catalogue_build_role.sql");
  const down0018 = readMigration("0018_catalogue_build_role.down.sql");

  it("gives app_build one SELECT policy per table of its set, with the public render's condition", () => {
    const tables = [
      ...BUILD_ROLE_READ_TABLES,
      ...Object.keys(BUILD_ROLE_FILTERED_TABLES),
      ...BUILD_ROLE_BLOG_TABLES,
      ...BUILD_ROLE_SIGNAL_TABLES,
    ].sort();
    expect(BUILD_POLICIES.map((p) => p.table).sort()).toEqual(tables);
    for (const policy of BUILD_POLICIES) {
      expect(policy.name).toBe(`${policy.table}_build_read`);
      expect(policy.command).toBe("SELECT");
      // As the public render's policy was written: `review_read` (`0011`) is dropped by `0029`,
      // whose `public_review` view filters on the same condition.
      const publicRead = CREATED_POLICIES.find(
        (p) => p.table === policy.table && p.name === `${policy.table}_read`,
      );
      // The flag tables have no public read for app_web: the build's is unconditional.
      expect(policy.using, policy.table).toBe(publicRead?.using ?? "true");
    }
  });

  it("grants SELECT on exactly that set, and no other privilege on any table", () => {
    const grant = /GRANT SELECT ON([\s\S]*?)TO app_build;/u.exec(up0018);
    const granted = (grant?.[1] ?? "")
      .split(",")
      .map((name) => name.trim().replace(/^public\./u, ""))
      .filter((name) => name !== "")
      .sort();
    expect(granted).toEqual(
      [
        ...BUILD_ROLE_READ_TABLES.filter(
          (table) => !LATER_BUILD_GRANTS.includes(table),
        ),
        ...Object.keys(BUILD_ROLE_FILTERED_TABLES),
        // Granted by `0018`, revoked by `0047` (TASK-373): the build reads `public_review`.
        "review",
      ].sort(),
    );
    expect(up0018).not.toMatch(/GRANT (?:INSERT|UPDATE|DELETE|TRUNCATE|ALL)/u);
    expect(up0018).toMatch(/NOLOGIN[^;]*NOBYPASSRLS/u);
    // No role default for `app.role`: unset already reads as `public`, and a non-superuser
    // migration login cannot set a placeholder default (see the migration's header).
    expect(up0018).not.toMatch(/^\s*ALTER ROLE app_build SET/mu);
  });

  it("rolls back every policy it creates, revokes the grants and drops the role", () => {
    const blog: readonly string[] = BUILD_ROLE_BLOG_TABLES;
    for (const policy of BUILD_POLICIES.filter(
      (p) => !blog.includes(p.table) && !LATER_BUILD_GRANTS.includes(p.table),
    )) {
      expect(down0018).toContain(
        `DROP POLICY IF EXISTS ${policy.name} ON public.${policy.table};`,
      );
    }
    const revoke = /REVOKE ALL ON([\s\S]*?)FROM app_build;/u.exec(down0018);
    const grant = /GRANT SELECT ON([\s\S]*?)TO app_build;/u.exec(up0018);
    expect(revoke?.[1]?.trim()).toBe(grant?.[1]?.trim());
    expect(down0018).toContain("DROP ROLE app_build;");
  });
});

describe("migration 0024 — the blog (spec 044 §5.1 item 7, AC-2; TASK-321)", () => {
  const up0024 = readMigration("0024_blog.sql");
  const down0024 = readMigration("0024_blog.down.sql");

  it("grants app_build SELECT on the four blog tables and the author view, and nothing else", () => {
    const grant =
      /GRANT SELECT ON (public\.blog_post,[\s\S]*?)TO app_build;/u.exec(up0024);
    const granted = (grant?.[1] ?? "")
      .split(",")
      .map((name) => name.trim().replace(/^public\./u, ""))
      .filter((name) => name !== "")
      .sort();
    expect(granted).toEqual([...BUILD_ROLE_BLOG_TABLES].sort());
    expect(up0024).toContain(
      "GRANT SELECT ON public.blog_author_public TO app_build;",
    );
    expect(up0024).not.toMatch(/GRANT (?:INSERT|UPDATE|DELETE|TRUNCATE|ALL)/u);
    expect(up0024).not.toMatch(/GRANT SELECT[^;]*public\.blog_author\b(?!_)/u);
  });

  it("public reads: posts once published, revisions only as the published one, authors only through the view", () => {
    expect(
      policiesOf("blog_post").find((p) => p.name === "blog_post_read")?.using,
    ).toBe("status = 'published'");
    expect(
      policiesOf("blog_post_revision").find(
        (p) => p.name === "blog_post_revision_read",
      )?.using,
    ).toContain("p.published_revision_id = blog_post_revision.id");
    expect(anyPolicyNamesOf("blog_author")).toEqual(["blog_author_staff"]);
    expect(PUBLIC_VIEWS.blog_author_public).toEqual(["id", "display_name"]);
    expect(up0024).toMatch(
      /CREATE VIEW public\.blog_author_public WITH \(security_barrier = true\) AS\s+SELECT a\.id, a\.display_name\s/u,
    );
    expect(up0024).toContain(
      "REVOKE ALL ON public.blog_author_public FROM app_web;",
    );
  });

  it("the rollback drops the five tables and the view, and restores the ledger check NOT VALID", () => {
    for (const table of [
      "blog_post_occasion",
      "blog_post_country",
      "blog_post_revision",
      "blog_post",
      "blog_author",
    ]) {
      expect(down0024).toContain(`DROP TABLE IF EXISTS public.${table};`);
    }
    expect(down0024).toContain(
      "DROP VIEW IF EXISTS public.blog_author_public;",
    );
    expect(down0024).toMatch(/'media_asset'\s*\)\) NOT VALID;/u);
  });
});

describe("migration 0055: business enquiry (spec 048 §5.1, AC-17; TASK-479)", () => {
  const up0055 = readMigration("0054_business_enquiry.sql");
  const down0055 = readMigration("0054_business_enquiry.down.sql");

  it("business_enquiry: staff, plus one public insert-only policy pinning a new or link-rule spam row", () => {
    expect(anyPolicyNamesOf("business_enquiry").sort()).toEqual([
      "business_enquiry_public_insert",
      "business_enquiry_staff",
    ]);
    expect(
      INSERT_POLICIES.filter((p) => p.table === "business_enquiry"),
    ).toEqual([
      {
        name: "business_enquiry_public_insert",
        table: "business_enquiry",
        command: "INSERT",
        using: "",
        check:
          "app_current_role() = 'public' AND (status = 'new' OR (status = 'spam' AND status_reason = 'links'))",
      },
    ]);
    expect(up0055).toContain(
      "WHEN 'business_enquiry' THEN\n      ARRAY['company_name', 'contact_name', 'email', 'phone', 'message', 'status_reason']",
    );
    expect(down0055).toContain("DROP TABLE IF EXISTS public.business_enquiry;");
    expect(down0055).not.toContain("'business_enquiry' THEN");
  });
});

describe("migration 0022 — florists v0 (spec 011 §5.1, AC-14; TASK-211)", () => {
  const up0022 = readMigration("0022_florists_v0.sql");
  const down0022 = readMigration("0022_florists_v0.down.sql");

  it("partner_application: staff, plus one public insert-only policy whose check pins status, partner and decision", () => {
    expect(Object.keys(PUBLIC_INSERT_ONLY_TABLES)).toEqual([
      "partner_application",
      "business_enquiry",
    ]);
    expect(anyPolicyNamesOf("partner_application").sort()).toEqual([
      "partner_application_public_insert",
      "partner_application_staff",
    ]);
    expect(
      INSERT_POLICIES.filter((p) => p.table === "partner_application"),
    ).toEqual([
      {
        name: "partner_application_public_insert",
        table: "partner_application",
        command: "INSERT",
        using: "",
        check:
          "app_current_role() = 'public' AND status = 'new' AND converted_partner_id IS NULL AND decided_at IS NULL",
      },
    ]);
    expect(up0022).toContain("CHECK (cardinality(media_asset_ids) = 0)");
  });

  it("media_asset: the partner reads delivery photos through a SECURITY DEFINER lookup on its open or accepted offers", () => {
    expect(Object.keys(PARTNER_FILTERED_TABLES)).toEqual(["media_asset"]);
    expect(
      policiesOf("media_asset")
        .map((p) => p.name)
        .sort(),
    ).toEqual(["media_asset_partner", "media_asset_read", "media_asset_staff"]);
    expect(
      policiesOf("media_asset").find((p) => p.name === "media_asset_partner"),
    ).toEqual({
      name: "media_asset_partner",
      table: "media_asset",
      command: "SELECT",
      using: "kind = 'delivery_proof' AND app_partner_sees_media(id)",
      check: "",
    });
    expect(up0022).toMatch(
      /CREATE FUNCTION public\.app_partner_sees_media\(target uuid\) RETURNS boolean\s+LANGUAGE sql STABLE\s+SECURITY DEFINER\s+SET search_path = pg_catalog, public/,
    );
    expect(up0022).toMatch(
      /WHERE p\.media_asset_id = target AND app_partner_sees_order\(p\.order_id\)/,
    );
  });

  it("the rollback drops both policies, the lookup, the column, the constraints and the retention rows", () => {
    for (const statement of [
      "DROP POLICY IF EXISTS media_asset_partner ON public.media_asset;",
      "DROP FUNCTION IF EXISTS public.app_partner_sees_media(uuid);",
      "DROP POLICY IF EXISTS partner_application_public_insert ON public.partner_application;",
      "DROP COLUMN IF EXISTS locale_code;",
      "DROP CONSTRAINT IF EXISTS partner_application_media_asset_ids_empty_check,",
      "DROP COLUMN IF EXISTS contact_name;",
    ]) {
      expect(down0022).toContain(statement);
    }
    expect(down0022).toMatch(
      /DELETE FROM public\.retention_policy\s+WHERE key IN \('partner_application', 'auth_session', 'auth_verification_token'\);/,
    );
  });
});

describe("migration 0053 — the calendar and florist capacity (spec 024 §5.1; TASK-496)", () => {
  const up0053 = readMigration("0053_calendar_capacity.sql");

  it("grants the build SELECT on the calendar and nothing on florist capacity", () => {
    expect(up0053).toContain(
      "GRANT SELECT ON public.country_calendar_day TO app_build;",
    );
    expect(up0053).toContain(
      "REVOKE ALL ON public.partner_capacity_day FROM app_build;",
    );
    expect(up0053).not.toMatch(/GRANT (?:INSERT|UPDATE|DELETE|TRUNCATE|ALL)/u);
  });
});
