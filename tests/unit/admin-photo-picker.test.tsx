/**
 * TASK-597 (ADM-7): the product editor's "Attach a photo" shows each photo (spec 012b §2.7
 * "Attach"). No database: the editor's reads are mocked, the guard is real.
 *
 *  - the picker is a grid of radio buttons named `assetId`, one per attachable photo, each with
 *    its thumbnail from `/admin/api/media/[id]/thumb`, its short id and review state; no select;
 *  - `productPhotos` offers every attachable photo, newest first, with no cap: the query has no
 *    `LIMIT`, and 150 rows come back as 150 choices.
 */
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AdminSession } from "../../src/lib/auth/admin.ts";
import type { ProductEditorView } from "../../src/modules/admin/index.ts";
import { productPhotos } from "../../src/modules/admin/media.ts";
import type { AdminRunner } from "../../src/modules/admin/users.ts";
import { renderServerMarkup } from "./support/render-server.ts";

vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");

const PRODUCT = "00000000-0000-4000-8000-0000000000aa";
const APPROVED = "3f9a2c1b-0000-4000-8000-000000000001";
const PENDING = "7c4d9e2f-0000-4000-8000-000000000002";

const session = vi.hoisted(() => ({ current: null as AdminSession | null }));
const reads = vi.hoisted(() => ({ attachable: [] as unknown[] }));

vi.mock("@/lib/auth/admin", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/auth/admin.ts")>()),
  getAdminSession: () => Promise.resolve(session.current),
}));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined }),
}));
vi.mock("@/modules/admin", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../src/modules/admin/index.ts")
  >()),
  productEditorView: () => Promise.resolve(VIEW),
  productPhotos: () =>
    Promise.resolve({ photos: [], attachable: reads.attachable }),
  catalogueBackupWarning: () => Promise.resolve(false),
}));

const VIEW = {
  id: PRODUCT,
  sku: "FO-TEST-1",
  details: {},
  status: "draft",
  source: "real",
  coreRank: null,
  firstActiveAt: null,
  updatedAt: new Date("2026-12-01T10:00:00Z"),
  tiers: [],
  copy: [],
  prices: [],
  mappings: [],
  exposed: false,
  windowOpen: false,
  unmet: [],
  countries: [],
  florists: [],
  reviewerLocales: [],
} as unknown as ProductEditorView;

beforeEach(() => {
  session.current = {
    userId: "00000000-0000-4000-8000-000000000001",
    displayName: "Content Test",
    roles: ["content"],
    timeZone: "Europe/Tallinn",
  };
  reads.attachable = [
    { id: APPROVED, shortId: "3f9a", state: "approved" },
    { id: PENDING, shortId: "7c4d", state: "pending" },
  ];
});

async function photosTab(): Promise<string> {
  const page =
    await import("../../src/app/admin/(signed-in)/catalogue/products/[sku]/page.tsx");
  return renderServerMarkup(
    await page.default({
      params: Promise.resolve({ sku: VIEW.sku }),
      searchParams: Promise.resolve({ tab: "photos" }),
    }),
  );
}

describe("Attach a photo: a grid of thumbnails (ADM-7)", () => {
  it("offers each photo as a radio button with its thumbnail, short id and state", async () => {
    const html = await photosTab();
    expect(html).not.toMatch(/<select[^>]*name="assetId"/u);
    const radios = [
      ...html.matchAll(/<input[^>]*type="radio"[^>]*name="assetId"[^>]*>/gu),
    ].map((m) => m[0]);
    expect(radios).toHaveLength(2);
    expect(radios[0]).toContain(`value="${APPROVED}"`);
    expect(radios[1]).toContain(`value="${PENDING}"`);
    for (const radio of radios) expect(radio).toContain("required");
    for (const id of [APPROVED, PENDING]) {
      expect(html).toContain(`src="/admin/api/media/${id}/thumb"`);
    }
    expect(html).toContain("3f9a… · Approved");
    expect(html).toContain("7c4d… · Waiting for review");
    // Each thumbnail sits inside the label of its own radio button.
    const card = html.slice(
      html.lastIndexOf(
        "<label",
        html.indexOf(`/admin/api/media/${PENDING}/thumb`),
      ),
    );
    expect(card.slice(0, card.indexOf("</label>"))).toContain(
      `value="${PENDING}"`,
    );
  });
});

describe("productPhotos: every attachable photo, no cap (ADM-7)", () => {
  const dialect = new PgDialect();

  it("asks for every attachable photo, newest first, without a LIMIT, and returns them all", async () => {
    const statements: string[] = [];
    const rows = Array.from({ length: 150 }, (_, index) => ({
      id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
      state: "approved",
    }));
    const db = {
      execute(query: SQL) {
        const text = dialect.sqlToQuery(query).sql;
        statements.push(text);
        return Promise.resolve(text.includes("NOT EXISTS") ? rows : []);
      },
    };
    const run = ((_context: unknown, fn: (db: unknown) => Promise<unknown>) =>
      fn(db)) as unknown as AdminRunner;
    const view = await productPhotos(
      { userId: "u", requestId: "r", roles: ["content"] },
      PRODUCT,
      run,
    );
    const attachable = statements.find((text) => text.includes("NOT EXISTS"));
    expect(attachable).toMatch(/ORDER BY a\.created_at DESC\s*$/u);
    expect(attachable).not.toMatch(/\bLIMIT\b/u);
    expect(view.attachable).toHaveLength(150);
    expect(view.attachable[149]).toEqual({
      id: rows[149]?.id,
      shortId: "0000",
      state: "approved",
    });
  });
});
