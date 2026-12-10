/**
 * The start route takes the card message typed on the product page (spec 010 §14
 * A-orchestrator-2026-12-10e, AC-109; spec 009 §14 A-orchestrator-2026-12-10d; TASK-627): the unit
 * half of T-109, with no database. The executor is a recorder: it answers the one `INSERT` the
 * start writes with a draft id, so the statement's parameters show what the new line keeps.
 *
 *  - The message is read by step 2's own rule (NFC, trimmed, at most 200 graphemes, blank is
 *    absent) and stored in the line's `card` as `{ cardMessage, signAs: "" }`.
 *  - A 201-grapheme message is an invalid start: 303 back to the product page and **no statement**.
 *  - No `Location`, `Set-Cookie` or log line carries the message.
 *  - The plan page's start has no card field (`PlanStartSchema` refuses one).
 */
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { CARD_MESSAGE_MAX } from "../../src/config/card-message.ts";
import { logger } from "../../src/lib/logger.ts";
import { priceProjection } from "../../src/modules/catalog";
import type { CheckoutFlagReader } from "../../src/modules/checkout/mode.ts";
import {
  CheckoutStartSchema,
  PlanStartSchema,
} from "../../src/modules/checkout/schemas.ts";
import { startCheckout } from "../../src/modules/checkout/start.ts";

const HOST = "flowersoverseas.test";
const PRODUCT_PAGE = "/en-gb/poland/product/amber-hour";
/** The AC's sample: a Latin letter with a stroke and a family emoji (one grapheme, 8 units). */
const MESSAGE = "Alles Gute, Oma ł 👨‍👩‍👧";
const NOW = new Date("2026-09-09T07:00:00Z");
const OPEN: CheckoutFlagReader = () => Promise.resolve(true);
const dialect = new PgDialect();

afterEach(() => {
  vi.restoreAllMocks();
});

async function fields(
  extra: Record<string, string> = {},
): Promise<Record<string, string>> {
  const shown = await priceProjection("en-gb", {
    productId: "FO-BQ-001",
    tierKey: "stems_15",
    countryIso: "PL",
    now: NOW,
  });
  return {
    locale: "en-gb",
    countryIso: "PL",
    sku: "FO-BQ-001",
    tier: "stems_15",
    "expect-stems_15": String(shown.displayPrice.amountMinor),
    expectedCurrency: shown.displayPrice.currency,
    then: "checkout",
    ...extra,
  };
}

function request(body: Record<string, string>): Request {
  return new Request(`http://${HOST}/api/checkout/start`, {
    method: "POST",
    headers: {
      host: HOST,
      origin: `http://${HOST}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(body).toString(),
  });
}

/** Runs the start with a recording executor; returns the response and every statement. */
async function start(body: Record<string, string>) {
  const statements: { sql: string; params: unknown[] }[] = [];
  const executor = {
    execute(query: SQL) {
      const { sql, params } = dialect.sqlToQuery(query);
      statements.push({ sql, params });
      return Promise.resolve(
        /INSERT INTO checkout_draft_line/u.test(sql)
          ? [{ draft_id: "00000000-0000-4000-8000-000000000001" }]
          : [],
      );
    },
  };
  const info = vi.spyOn(logger, "info").mockImplementation(() => undefined);
  const error = vi.spyOn(logger, "error").mockImplementation(() => undefined);
  const response = await startCheckout(request(body), {
    now: () => NOW,
    connection: { executor },
    flags: OPEN,
  });
  const logged = JSON.stringify([...info.mock.calls, ...error.mock.calls]);
  return { response, statements, logged };
}

/** The `card` the new line's `INSERT` binds, parsed, or `null` when it binds none. */
function storedCard(
  statements: readonly { sql: string; params: unknown[] }[],
): unknown {
  const insert = statements.find((statement) =>
    /INSERT INTO checkout_draft_line/u.test(statement.sql),
  );
  expect(insert, "the start writes its line").toBeDefined();
  const json = insert?.params.find(
    (param) => typeof param === "string" && param.includes('"cardMessage"'),
  );
  return json === undefined ? null : JSON.parse(String(json));
}

describe("CheckoutStartSchema reads the card message by step 2's rule (AC-109)", () => {
  const base = {
    locale: "en-gb",
    countryIso: "PL",
    sku: "FO-BQ-001",
    tierKey: "stems_15",
    expectedTotalMinor: "4690",
    expectedCurrency: "GBP",
  };

  it("keeps the AC's sample exactly, and normalises a decomposed letter to NFC", () => {
    const sample = CheckoutStartSchema.parse({ ...base, cardMessage: MESSAGE });
    expect(sample.cardMessage).toBe(MESSAGE);
    const decomposed = CheckoutStartSchema.parse({
      ...base,
      cardMessage: "Schéne Grüße",
    });
    expect(decomposed.cardMessage).toBe("Schéne Grüße");
    expect(decomposed.cardMessage).toBe("Schéne Grüße".normalize("NFC"));
  });

  it("takes 200 graphemes and refuses 201, never cutting", () => {
    const at = "👨‍👩‍👧".repeat(10) + "a".repeat(CARD_MESSAGE_MAX - 10);
    expect(
      CheckoutStartSchema.parse({ ...base, cardMessage: at }).cardMessage,
    ).toBe(at);
    const over = CheckoutStartSchema.safeParse({
      ...base,
      cardMessage: `${at}b`,
    });
    expect(over.success).toBe(false);
  });

  it("reads a blank or whitespace-only message as absent", () => {
    for (const blank of ["", "   ", "\n\t "]) {
      const parsed = CheckoutStartSchema.parse({ ...base, cardMessage: blank });
      expect("cardMessage" in parsed, JSON.stringify(blank)).toBe(false);
    }
    expect("cardMessage" in CheckoutStartSchema.parse(base)).toBe(false);
  });

  it("refuses a control character, as step 2 does", () => {
    expect(
      CheckoutStartSchema.safeParse({ ...base, cardMessage: "Hi\u0007" })
        .success,
    ).toBe(false);
  });

  it("the plan page's start takes no card message", () => {
    const plan = {
      ...base,
      kind: "subscription",
      deliveries: "3",
    };
    expect(PlanStartSchema.safeParse(plan).success).toBe(true);
    expect(
      PlanStartSchema.safeParse({ ...plan, cardMessage: MESSAGE }).success,
    ).toBe(false);
  });
});

describe("the start route stores the message on the new line, and nowhere else (AC-109)", () => {
  for (const then of ["checkout", "basket"] as const) {
    it(`then=${then}: the line's card is the message with no sign-off; no Location, cookie or log line carries it`, async () => {
      const { response, statements, logged } = await start(
        await fields({ then, cardMessage: MESSAGE }),
      );
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe(
        then === "checkout" ? "/en-gb/checkout" : "/en-gb/basket",
      );
      expect(storedCard(statements)).toEqual({
        cardMessage: MESSAGE,
        signAs: "",
      });
      const outward = [
        response.headers.get("location") ?? "",
        ...response.headers.getSetCookie(),
        logged,
      ].join("\n");
      expect(outward).not.toContain("Oma");
      expect(outward).not.toContain(encodeURIComponent("Oma ł"));
      expect(outward).not.toContain("cardMessage");
    });
  }

  it("a blank message stores no card, so step 2 opens empty", async () => {
    const { statements } = await start(await fields({ cardMessage: "  " }));
    expect(storedCard(statements)).toBeNull();
  });

  it("takes a 200-grapheme message longer than 256 code units (step 2's own bound)", async () => {
    const long = "👨‍👩‍👧".repeat(60) + "a".repeat(CARD_MESSAGE_MAX - 60);
    expect(long.length).toBeGreaterThan(256);
    const { statements } = await start(await fields({ cardMessage: long }));
    expect(storedCard(statements)).toEqual({ cardMessage: long, signAs: "" });
  });

  it("a 201-grapheme message is an invalid start: back to the product page, nothing written", async () => {
    const { response, statements, logged } = await start(
      await fields({ cardMessage: "a".repeat(CARD_MESSAGE_MAX + 1) }),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(PRODUCT_PAGE);
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(statements).toEqual([]);
    expect(logged).not.toContain("aaaa");
  });
});
