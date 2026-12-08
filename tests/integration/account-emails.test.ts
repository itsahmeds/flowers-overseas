/**
 * T-68 and T-69 against a migrated PG16 (spec 018 §14 A-founder-2026-10-25a S.3 item 9, S.4;
 * AC-68, AC-69; TASK-416): `requestAddEmail`'s four refusals and its one claim; the link's `GET`
 * with its own, another and no session; the `POST`'s three outcomes, its replay, its hour and a
 * `POST` from another user; the link time behind "Added {date}"; Remove; Disconnect; and the list, RLS and profile source for a primary
 * with two added customers.
 *
 * Every module call runs in a savepoint under `system`, as `asSystemEmails` does; the list reads
 * under the buyer's `customer` role. Reserved fiction only.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createBuyerAuth, resolveBuyerContext } from "@/lib/auth/buyer";
import {
  type AccountRunner,
  confirmEmailClaim,
  disconnectProvider,
  readAccountEmails,
  readEmailClaim,
  removeAddedEmail,
  requestAddEmail,
} from "@/modules/customers";
import { ownedOrderIds } from "@/modules/orders/account-orders";

import { insertPlacedOrder } from "../fixtures/order-state.ts";
import { drizzleOver } from "./support/drizzle-tx.ts";
import { orderParents, recipient, unique } from "./support/rows.ts";
import {
  asApp,
  probeLocalServer,
  rolledBack,
  scratchDatabase,
  type ScratchDatabase,
  type Tx,
} from "./support/scratch-db.ts";
import { runnerOf } from "./support/sql-runner.ts";

const server = await probeLocalServer();
const MIGRATION_MS = 180_000;
const NOW = new Date("2026-11-20T10:00:00.000Z");
const HOUR = 3_600_000;

let db: ScratchDatabase | undefined;

beforeAll(async () => {
  if (server.url !== undefined) {
    db = await scratchDatabase(server.url, "account_emails");
  }
}, MIGRATION_MS);

afterAll(async () => {
  await db?.drop();
});

/** Each call in its own savepoint as `system`, back to the owner after. */
function systemOf(tx: Tx): AccountRunner {
  return (fn) =>
    tx.savepoint(async (sp) => {
      await asApp(sp, { role: "system" });
      try {
        return await fn(runnerOf(sp));
      } finally {
        await sp.unsafe("RESET ROLE");
      }
    }) as never;
}

interface Account {
  readonly userId: string;
  readonly customerId: string;
  readonly recipientId: string;
  readonly countryId: string;
  readonly email: string;
}

async function account(tx: Tx, email?: string): Promise<Account> {
  const userId = randomUUID();
  const address = email ?? `${unique("u")}@example.test`;
  await tx`INSERT INTO users (id, email) VALUES (${userId}, ${address})`;
  const parents = await orderParents(tx, userId);
  await tx`UPDATE customer SET email_normalised = ${address} WHERE id = ${parents.customerId}`;
  return { userId, email: address, ...parents };
}

async function guest(tx: Tx, email: string, userId: string | null = null) {
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO customer (email_normalised, user_id, name, phone_e164)
    VALUES (${email}, ${userId}, 'Guest Example', '+48500000301') RETURNING id`;
  return row!.id;
}

async function claimCount(tx: Tx, userId: string): Promise<number> {
  const [row] = await tx<{ n: number }[]>`
    SELECT count(*)::int AS n FROM buyer_email_claim WHERE user_id = ${userId}`;
  return row?.n ?? -1;
}

async function claimToken(tx: Tx, who: Account, email: string) {
  const outcome = await systemOf(tx)((runner) =>
    requestAddEmail(runner, { userId: who.userId, email }, NOW),
  );
  if (!outcome.ok) throw new Error(`refused: ${outcome.reason}`);
  return outcome.token;
}

async function customerRow(tx: Tx, id: string) {
  const [row] = await tx<{ row: Record<string, unknown> }[]>`
    SELECT to_jsonb(c) AS row FROM customer c WHERE c.id = ${id}`;
  return row?.row;
}

/** The orders `who` may see, read under the buyer's own `customer` role (RLS). */
async function listed(tx: Tx, who: { userId: string }): Promise<string[]> {
  return tx.savepoint(async (sp) => {
    await asApp(sp, { role: "customer", userId: who.userId });
    try {
      return await ownedOrderIds((fn) => fn(runnerOf(sp)), ["live"]);
    } finally {
      await sp.unsafe("RESET ROLE");
    }
  }) as Promise<string[]>;
}

async function liveOrder(tx: Tx, customerId: string, who: Account, at: Date) {
  const recipientId = await recipient(tx, customerId);
  const id = await insertPlacedOrder(tx, {
    customerId,
    recipientId,
    countryId: who.countryId,
    mode: "live",
  });
  await tx`SET LOCAL session_replication_role = replica`;
  await tx`UPDATE "order" SET created_at = ${at.toISOString()} WHERE id = ${id}`;
  await tx`SET LOCAL session_replication_role = origin`;
  return id;
}

describe.skipIf(server.url === undefined)(
  "account emails and sign-in methods (TASK-416)",
  () => {
    describe("addEmail (T-68, AC-68)", () => {
      it.each([
        [
          "the sign-in address",
          (who: Account) => who.email.toUpperCase(),
          "primary",
        ],
        ["an address under invalid", () => "x@invalid", "invalid"],
        ["a subdomain of invalid", () => "x@mail.example.invalid", "invalid"],
        ["no address", () => "not an email", "malformed"],
      ])(
        "refuses %s with its reason, and writes no claim",
        async (_, entry, reason) => {
          await rolledBack(db!.sql, async (tx) => {
            const who = await account(tx);
            const outcome = await systemOf(tx)((runner) =>
              requestAddEmail(
                runner,
                { userId: who.userId, email: entry(who) },
                NOW,
              ),
            );
            expect(outcome).toEqual({ ok: false, reason });
            expect(await claimCount(tx, who.userId)).toBe(0);
          });
        },
      );

      it("refuses an address already added and a fourth one, writing no claim", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await account(tx);
          const added = [1, 2, 3].map((n) => `${unique(`a${n}`)}@example.test`);
          for (const email of added) await guest(tx, email, who.userId);
          const ask = (email: string) =>
            systemOf(tx)((runner) =>
              requestAddEmail(runner, { userId: who.userId, email }, NOW),
            );
          expect(await ask(` ${added[0]!.toUpperCase()} `)).toEqual({
            ok: false,
            reason: "already_added",
          });
          expect(await ask(`${unique("fourth")}@example.test`)).toEqual({
            ok: false,
            reason: "limit",
          });
          expect(await claimCount(tx, who.userId)).toBe(0);
        });
      });

      it("otherwise writes one claim for one hour, keyed by the token's SHA-256 only", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await account(tx);
          const email = `${unique("new")}@example.test`;
          const outcome = await systemOf(tx)((runner) =>
            requestAddEmail(
              runner,
              { userId: who.userId, email: `  ${email.toUpperCase()}` },
              NOW,
            ),
          );
          expect(outcome.ok && outcome.email).toBe(email);
          const token = outcome.ok ? outcome.token : "";
          expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/u);
          const rows = await tx<
            { email_normalised: string; token_hash: string; expires_at: Date }[]
          >`
            SELECT email_normalised, token_hash, expires_at FROM buyer_email_claim
            WHERE user_id = ${who.userId}`;
          expect(rows).toEqual([
            {
              email_normalised: email,
              token_hash: createHash("sha256").update(token).digest("hex"),
              expires_at: new Date(NOW.getTime() + HOUR),
            },
          ]);
        });
      });
    });

    describe("the link (T-68, AC-68)", () => {
      it("GET consumes nothing: the requester sees both addresses; no session and another user see sign_in", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await account(tx);
          const other = await account(tx);
          const email = `${unique("g")}@example.test`;
          const token = await claimToken(tx, who, email);
          const read = (userId: string | null) =>
            systemOf(tx)((runner) =>
              readEmailClaim(runner, token, userId, NOW),
            );
          expect(await read(who.userId)).toEqual({
            state: "confirm",
            primary: who.email,
            email,
          });
          expect(await read(null)).toEqual({ state: "sign_in" });
          expect(await read(other.userId)).toEqual({ state: "sign_in" });
          expect(await read(who.userId)).toMatchObject({ state: "confirm" });
          const [row] = await tx<{ used_at: Date | null }[]>`
            SELECT used_at FROM buyer_email_claim WHERE user_id = ${who.userId}`;
          expect(row?.used_at).toBeNull();
        });
      });

      it("POST links an unlinked guest customer, whose orders then list; a replay changes nothing", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await account(tx);
          const email = `${unique("ordered")}@example.test`;
          const guestId = await guest(tx, email);
          const orderId = await liveOrder(tx, guestId, who, NOW);
          expect(await listed(tx, who)).toEqual([]);
          const token = await claimToken(tx, who, email);
          const confirm = (userId: string, now = NOW) =>
            systemOf(tx)((runner) =>
              confirmEmailClaim(runner, token, userId, now),
            );
          expect(await confirm(who.userId)).toBe("added");
          const [linked] = await tx<{ user_id: string }[]>`
            SELECT user_id FROM customer WHERE id = ${guestId}`;
          expect(linked?.user_id).toBe(who.userId);
          expect(await listed(tx, who)).toEqual([orderId]);
          const later = new Date(NOW.getTime() + 60_000);
          expect(await confirm(who.userId, later)).toBe("invalid");
          const emails = await systemOf(tx)((runner) =>
            readAccountEmails(runner, who.userId),
          );
          expect(emails?.added).toEqual([
            { customerId: guestId, email, linkedAt: NOW },
          ]);
        });
      });

      it("POST with no customer creates one holding only the address and the user", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await account(tx);
          const email = `${unique("fresh")}@example.test`;
          const token = await claimToken(tx, who, email);
          expect(
            await systemOf(tx)((runner) =>
              confirmEmailClaim(runner, token, who.userId, NOW),
            ),
          ).toBe("added");
          const [row] = await tx<Record<string, unknown>[]>`
            SELECT user_id, user_linked_at, name, phone_e164, country_iso2, marketing_consent,
                   redacted
            FROM customer WHERE email_normalised = ${email}`;
          expect(row).toEqual({
            user_id: who.userId,
            user_linked_at: NOW,
            name: null,
            phone_e164: null,
            country_iso2: null,
            marketing_consent: false,
            redacted: false,
          });
        });
      });

      it("POST for an address of another user's customer is taken and changes nothing; the token stays usable", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await account(tx);
          const owner = await account(tx);
          const email = `${unique("theirs")}@example.test`;
          const theirs = await guest(tx, email, owner.userId);
          const token = await claimToken(tx, who, email);
          const before = await customerRow(tx, theirs);
          expect(
            await systemOf(tx)((runner) =>
              confirmEmailClaim(runner, token, who.userId, NOW),
            ),
          ).toBe("taken");
          expect(await customerRow(tx, theirs)).toEqual(before);
          const [claim] = await tx<{ used_at: Date | null }[]>`
            SELECT used_at FROM buyer_email_claim WHERE user_id = ${who.userId}`;
          expect(claim?.used_at).toBeNull();
          // Another account's sign-in address is taken too.
          const signIn = await claimToken(tx, who, owner.email);
          expect(
            await systemOf(tx)((runner) =>
              confirmEmailClaim(runner, signIn, who.userId, NOW),
            ),
          ).toBe("taken");
        });
      });

      it("POST after an hour, or from another user's session, changes nothing", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await account(tx);
          const other = await account(tx);
          const email = `${unique("late")}@example.test`;
          const guestId = await guest(tx, email);
          const token = await claimToken(tx, who, email);
          const confirm = (userId: string, now: Date) =>
            systemOf(tx)((runner) =>
              confirmEmailClaim(runner, token, userId, now),
            );
          expect(await confirm(other.userId, NOW)).toBe("sign_in");
          expect(
            await confirm(who.userId, new Date(NOW.getTime() + HOUR)),
          ).toBe("invalid");
          const [row] = await tx<{ user_id: string | null }[]>`
            SELECT user_id FROM customer WHERE id = ${guestId}`;
          expect(row?.user_id).toBeNull();
          expect(
            await confirm(who.userId, new Date(NOW.getTime() + HOUR - 1000)),
          ).toBe("added");
        });
      });

      it("a redacted customer of the address is never linked; a new one is created beside it", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await account(tx);
          const email = `${unique("gone")}@example.test`;
          const redacted = await guest(tx, email);
          await tx`UPDATE customer SET redacted = true, redacted_at = now() WHERE id = ${redacted}`;
          const token = await claimToken(tx, who, email);
          expect(
            await systemOf(tx)((runner) =>
              confirmEmailClaim(runner, token, who.userId, NOW),
            ),
          ).toBe("added");
          const rows = await tx<{ id: string; user_id: string | null }[]>`
            SELECT id, user_id FROM customer WHERE email_normalised = ${email} ORDER BY redacted`;
          expect(rows.map((r) => r.user_id)).toEqual([who.userId, null]);
          expect(rows[1]?.id).toBe(redacted);
        });
      });
    });

    describe("Remove and Disconnect (T-68, AC-68, S.3 item 9)", () => {
      it("Remove sets only user_id and its link time to null and the orders leave the list; the primary is never removed", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await account(tx);
          const addedId = await guest(
            tx,
            `${unique("rm")}@example.test`,
            who.userId,
          );
          await tx`UPDATE customer SET user_linked_at = ${NOW.toISOString()} WHERE id = ${addedId}`;
          const orderId = await liveOrder(tx, addedId, who, NOW);
          expect(await listed(tx, who)).toEqual([orderId]);
          const before = await customerRow(tx, addedId);
          const remove = (id: string) =>
            systemOf(tx)((runner) => removeAddedEmail(runner, who.userId, id));
          expect(await remove(addedId)).toBe(true);
          expect(before?.["user_linked_at"]).not.toBeNull();
          expect(await customerRow(tx, addedId)).toEqual({
            ...before,
            user_id: null,
            user_linked_at: null,
          });
          expect(await listed(tx, who)).toEqual([]);
          expect(await remove(who.customerId)).toBe(false);
          const [primary] = await tx<{ user_id: string }[]>`
            SELECT user_id FROM customer WHERE id = ${who.customerId}`;
          expect(primary?.user_id).toBe(who.userId);
        });
      });

      it("an address linked before the link time existed reads no date, never a made-up one", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await account(tx);
          const email = `${unique("old")}@example.test`;
          const addedId = await guest(tx, email, who.userId);
          const emails = await systemOf(tx)((runner) =>
            readAccountEmails(runner, who.userId),
          );
          expect(emails?.added).toEqual([
            { customerId: addedId, email, linkedAt: null },
          ]);
        });
      });

      it("Disconnect deletes that provider's accounts row only; the list shows each link with its date", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await account(tx);
          const linkedAt = new Date("2026-10-25T09:00:00.000Z");
          await tx`INSERT INTO accounts (user_id, type, provider, provider_account_id, linked_at)
                   VALUES (${who.userId}, 'oidc', 'google', ${unique("g")}, ${linkedAt.toISOString()}),
                          (${who.userId}, 'oidc', 'apple', ${unique("a")}, ${linkedAt.toISOString()})`;
          const read = () =>
            systemOf(tx)((runner) => readAccountEmails(runner, who.userId));
          expect((await read())?.providers).toEqual([
            { provider: "apple", linkedAt },
            { provider: "google", linkedAt },
          ]);
          expect(
            await systemOf(tx)((runner) =>
              disconnectProvider(runner, who.userId, "google"),
            ),
          ).toBe(true);
          expect((await read())?.providers.map((p) => p.provider)).toEqual([
            "apple",
          ]);
        });
      });
    });

    describe("the list and the profile (T-69, AC-69)", () => {
      it("lists the live orders of the primary and two added customers newest first; another user reads none; the context is the primary", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await account(tx);
          const other = await account(tx);
          const first = await guest(
            tx,
            `${unique("one")}@example.test`,
            who.userId,
          );
          const second = await guest(
            tx,
            `${unique("two")}@example.test`,
            who.userId,
          );
          const at = (h: number) => new Date(NOW.getTime() - h * HOUR);
          const a = await liveOrder(tx, who.customerId, who, at(3));
          const b = await liveOrder(tx, first, who, at(1));
          const c = await liveOrder(tx, second, who, at(2));
          expect(await listed(tx, who)).toEqual([b, c, a]);
          expect(await listed(tx, other)).toEqual([]);
          const emails = await systemOf(tx)((runner) =>
            readAccountEmails(runner, who.userId),
          );
          expect(emails?.added.map((e) => e.customerId).sort()).toEqual(
            [first, second].sort(),
          );
          // The session's context, which the profile, details and recipients read, is the primary.
          const token = `buyer.${randomBytes(24).toString("base64url")}`;
          await tx`INSERT INTO sessions (session_token, user_id, expires)
                   VALUES (${token}, ${who.userId}, ${new Date(NOW.getTime() + 24 * HOUR).toISOString()})`;
          // The added customers are older than the primary, so a first-row read would pick them.
          await tx`UPDATE customer SET created_at = ${at(100).toISOString()}
                   WHERE id IN (${first}, ${second})`;
          const run = <T>(
            fn: (d: ReturnType<typeof drizzleOver>) => Promise<T>,
          ) => fn(drizzleOver(tx, db!.sql));
          const auth = createBuyerAuth({ run, now: () => NOW });
          expect(await resolveBuyerContext(token, { auth, run })).toEqual({
            userId: who.userId,
            customerId: who.customerId,
          });
        });
      });
    });
  },
);
