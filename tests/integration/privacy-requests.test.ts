/**
 * Spec 018 task 5 against a migrated PG16 (T-29, T-30, T-31, T-59, T-60; AC-29, AC-30, AC-31,
 * AC-59, AC-60; TASK-345): the export job and its link on day 6 and day 8, the sweep that deletes
 * the file; erasure behind a sign-in younger than 15 minutes (14 and 16, the second just
 * refreshed), the column scan for the buyer's markers outside the kept tables, the wait on an
 * order `in_production` and its finish through `privacy.resume` once walked to `closed`; erasure
 * with and without orders and the empty re-sign-up; the guest link's identical answer and its 24
 * hours; `due_at` on 10 March, 31 January 2027 and 31 January 2028; the SLA alert 5 days before
 * `due_at` and not 6; the inactive-account sweep at 729 and 731 days, with and without reminder
 * consent.
 *
 * Every call runs in a savepoint under `system`, as production does. Reserved fiction only.
 */
import { randomUUID } from "node:crypto";

import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  type AccountRunner,
  buildPrivacyExport,
  openExportLink,
  openPrivacyLink,
  PrivacyExportV1,
  privacyEmailHash,
  recordPrivacyRequest,
  requestGuestPrivacy,
  sessionCreatedAt,
  signedInRecently,
} from "@/modules/customers";
import type { MailMessage } from "@/modules/notifications";
import { InMemoryStorage } from "@/lib/storage";

import { hashIdentifier } from "../../src/lib/auth/tokens.ts";

import {
  closeInactiveAccounts,
  eraseInTransaction,
  resumeWaitingErasures,
  runPrivacyErase,
  runPrivacyExport,
  runPrivacySlaCheck,
} from "../../src/jobs/privacy.ts";
import { RETENTION_HANDLERS } from "../../src/jobs/retention.ts";
import { insertPlacedOrder, walkOrderTo } from "../fixtures/order-state.ts";
import { mediaAsset, orderParents, unique } from "./support/rows.ts";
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
const SECRET = "integration-signed-link-secret-0123456789";
const ORIGIN = "https://flowersoverseas.test";
const NOW = new Date("2027-03-10T09:00:00.000Z");
const DAY = 86_400_000;
const MIN = 60_000;
const BUCKET = "fo-private-test";

let db: ScratchDatabase | undefined;

beforeAll(async () => {
  if (server.url !== undefined) {
    db = await scratchDatabase(server.url, "privacy_requests");
  }
}, MIGRATION_MS);

afterAll(async () => {
  await db?.drop();
});

beforeEach(() => {
  vi.stubEnv("SIGNED_LINK_SECRET", SECRET);
});
afterEach(() => {
  vi.unstubAllEnvs();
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

interface Buyer {
  readonly userId: string;
  readonly customerId: string;
  readonly recipientId: string;
  readonly countryId: string;
  readonly email: string;
  readonly name: string;
  readonly phone: string;
}

/** A signed-up buyer with name and phone markers, a saved recipient, a reminder and a consent. */
async function buyer(tx: Tx): Promise<Buyer> {
  const userId = randomUUID();
  const email = `${unique("marker")}@example.test`;
  const name = `Zyxmarker ${unique("N")}`;
  const phone = `+4851${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
  await tx`INSERT INTO users (id, email) VALUES (${userId}, ${email})`;
  const parents = await orderParents(tx, userId);
  await tx`UPDATE customer SET email_normalised = ${email}, name = ${name}, phone_e164 = ${phone},
             last_signed_in_at = ${new Date(NOW.getTime() - DAY).toISOString()}
           WHERE id = ${parents.customerId}`;
  await tx`INSERT INTO address (customer_id, kind, lines, postal_code, city, country_iso2)
           VALUES (${parents.customerId}, 'billing', ARRAY['ul. Testowa 1'], '00-001', 'Warszawa', 'PL')`;
  await tx`INSERT INTO saved_recipient (customer_id, full_name, phone_e164, lines, city, country_id,
                                        last_used_at)
           VALUES (${parents.customerId}, 'Saved Person', '+48500000001', ARRAY['ul. Inna 2'],
                   'Warszawa', ${parents.countryId}, now())`;
  await tx`INSERT INTO occasion_reminder (customer_id, occasion_key, day, month, lead_days)
           VALUES (${parents.customerId}, 'birthday', 14, 3, 7)`;
  await tx`INSERT INTO consent_log (subject_kind, subject_ref, choices, policy_version, occurred_at)
           VALUES ('customer', ${parents.customerId}, '{"occasion_reminders": true}', 1, now())`;
  await tx`INSERT INTO sessions (session_token, user_id, expires, created_at)
           VALUES (${unique("tok")}, ${userId}, ${new Date(NOW.getTime() + 30 * DAY).toISOString()},
                   ${new Date(NOW.getTime() - 2 * MIN).toISOString()})`;
  return { userId, email, name, phone, ...parents };
}

/** A live order of `who` whose snapshots carry the buyer's markers, walked to `status`. */
async function order(tx: Tx, who: Buyer, status: string): Promise<string> {
  const id = await insertPlacedOrder(tx, { ...who, mode: "live" });
  await tx`SELECT set_config('app.allow_status_write', 'on', true)`;
  await tx`UPDATE "order"
           SET buyer_snapshot = ${tx.json({ name: who.name, email: who.email, phone: who.phone, country_iso2: "PL" })},
               recipient_snapshot = ${tx.json({ name: "Test Recipient", phone: "+48500000000", city: "Warszawa" })}
           WHERE id = ${id}`;
  await tx`SELECT set_config('app.allow_status_write', '', true)`;
  await walkOrderTo(tx, id, status);
  return id;
}

async function request(
  tx: Tx,
  who: Buyer,
  kind: "export" | "erase",
  now = NOW,
): Promise<{ id: string; dueAt: Date }> {
  return systemOf(tx)((runner) =>
    recordPrivacyRequest(runner, {
      kind,
      customerId: who.customerId,
      emailHash: privacyEmailHash(who.email, SECRET),
      channel: "account",
      now,
    }),
  );
}

/** A customer the account of `who` added (S.4), with its own markers. */
async function added(tx: Tx, who: Buyer): Promise<Buyer> {
  const email = `${unique("added")}@example.test`;
  const name = `Qwmarker ${unique("A")}`;
  const phone = `+4852${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO customer (email_normalised, user_id, user_linked_at, name, phone_e164)
    VALUES (${email}, ${who.userId}, ${NOW.toISOString()}, ${name}, ${phone}) RETURNING id`;
  const customerId = row!.id;
  const [rec] = await tx<{ id: string }[]>`
    INSERT INTO recipient (customer_id, full_name, phone_e164)
    VALUES (${customerId}, 'Added Recipient', '+48500000002') RETURNING id`;
  return { ...who, customerId, recipientId: rec!.id, email, name, phone };
}

/** A Google link, a claim and pending links for the account of `who` and its added addresses. */
async function accountRows(
  tx: Tx,
  who: Buyer,
  emails: readonly string[],
): Promise<string> {
  const sub = unique("g-sub");
  await tx`INSERT INTO accounts (user_id, type, provider, provider_account_id)
           VALUES (${who.userId}, 'oidc', 'google', ${sub})`;
  await tx`INSERT INTO buyer_email_claim (user_id, email_normalised, token_hash, expires_at)
           VALUES (${who.userId}, ${`${unique("claim")}@example.test`}, ${hashIdentifier(unique("t"))},
                   ${new Date(NOW.getTime() + 3_600_000).toISOString()})`;
  for (const email of emails) {
    await tx`INSERT INTO auth_pending_link (cookie_hash, provider, provider_account_id,
                                            identifier_hash, expires_at)
             VALUES (${hashIdentifier(unique("c"))}, 'google', ${unique("p-sub")},
                     ${hashIdentifier(email)}, ${new Date(NOW.getTime() + 3_600_000).toISOString()})`;
  }
  return sub;
}

/** The account rows erasure must remove, by user and by the address hashes. */
async function accountTraces(tx: Tx, who: Buyer, emails: readonly string[]) {
  const [row] = await tx<
    { accounts: number; claims: number; pending: number }[]
  >`
    SELECT (SELECT count(*)::int FROM accounts WHERE user_id = ${who.userId}) AS accounts,
           (SELECT count(*)::int FROM buyer_email_claim WHERE user_id = ${who.userId}) AS claims,
           (SELECT count(*)::int FROM auth_pending_link
            WHERE identifier_hash = ANY(${emails.map((e) => hashIdentifier(e))})) AS pending`;
  return row;
}

async function status(tx: Tx, requestId: string): Promise<string | undefined> {
  const [row] = await tx<{ status: string }[]>`
    SELECT status FROM privacy_request WHERE id = ${requestId}`;
  return row?.status;
}

/** Every text and json column of every public table outside the kept set holding a marker. */
async function markerHits(tx: Tx, who: Buyer): Promise<string[]> {
  const kept = [
    "order",
    "payment",
    "refund",
    "invoice",
    "consent_log",
    "privacy_request",
  ];
  const columns = await tx<{ table_name: string; column_name: string }[]>`
    SELECT c.table_name, c.column_name FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name
    WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
      AND c.data_type IN ('text', 'jsonb', 'json', 'ARRAY', 'character varying')
      AND NOT (c.table_name = ANY(${kept}))`;
  const markers = [who.email, who.name, who.phone];
  const hits: string[] = [];
  for (const column of columns) {
    const [row] = await tx.unsafe<{ n: number }[]>(
      `SELECT count(*)::int AS n FROM public."${column.table_name}"
       WHERE "${column.column_name}"::text ILIKE ANY($1)`,
      [markers.map((m) => `%${m}%`)],
    );
    if ((row?.n ?? 0) > 0)
      hits.push(`${column.table_name}.${column.column_name}`);
  }
  return hits;
}

async function count(
  tx: Tx,
  table: string,
  customerId: string,
): Promise<number> {
  const [row] = await tx.unsafe<{ n: number }[]>(
    `SELECT count(*)::int AS n FROM public.${table} WHERE customer_id = $1`,
    [customerId],
  );
  return row?.n ?? -1;
}

function mailer(messages: MailMessage[]) {
  return {
    send: (message: MailMessage) => {
      messages.push(message);
      return Promise.resolve({ providerRef: "ref" });
    },
  };
}

describe.skipIf(server.url === undefined)(
  "spec 018 task 5 on a migrated database (TASK-345)",
  () => {
    describe("export (T-29, AC-29)", () => {
      it("writes PrivacyExportV1 with projections only and no risk score; the link opens on day 6, not day 8; the sweep deletes the file; T17 is sent", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await buyer(tx);
          await order(tx, who, "in_production");
          const { id } = await request(tx, who, "export");
          const storage = new InMemoryStorage({ now: () => NOW });
          const messages: MailMessage[] = [];
          const deps = {
            system: systemOf(tx),
            now: NOW,
            store: { storage, bucket: BUCKET },
            mailer: mailer(messages),
            origin: ORIGIN,
          };
          expect(await runPrivacyExport(id, deps)).toBe(true);
          expect(await status(tx, id)).toBe("completed");
          const location = { bucket: BUCKET, objectKey: `exports/${id}.json` };
          const body = await (
            await storage.fetch(await storage.getSignedUrl(location, 60))
          ).text();
          const parsed = PrivacyExportV1.parse(JSON.parse(body));
          expect(parsed.orders.map((o) => o.status)).toEqual(["being_made"]);
          expect(parsed.customer.email).toBe(who.email);
          expect(parsed.savedRecipients).toHaveLength(1);
          expect(parsed.reminders).toHaveLength(1);
          expect(parsed.consents).toHaveLength(1);
          expect(parsed.privacyRequests).toHaveLength(1);
          expect(body).not.toMatch(/risk_?score|in_production/iu);
          // T17, once, to the buyer, with the signed export link.
          expect(messages.map((m) => [m.tag, m.to])).toEqual([
            ["privacy_export_ready", who.email],
          ]);
          const t = decodeURIComponent(
            /[?&]t=([^&\s"]+)/u.exec(messages[0]?.text ?? "")?.[1] ?? "",
          );
          const opts = (days: number) => ({
            secret: SECRET,
            now: () => new Date(NOW.getTime() + days * DAY),
          });
          expect(openExportLink(t, opts(6))).toBe(id);
          expect(openExportLink(t, opts(8))).toBeNull();
          // A second run of the same job finds the request closed and does nothing.
          expect(await runPrivacyExport(id, deps)).toBe(false);
          expect(messages).toHaveLength(1);
          // The sweep on day 8 deletes the object and forgets the key.
          const sweep = RETENTION_HANDLERS["privacy_export"];
          await systemOf(tx)((runner) =>
            sweep!({
              db: runner,
              now: new Date(NOW.getTime() + 8 * DAY),
              cutoff: NOW,
              dryRun: false,
              storage: undefined,
              privateStore: { storage, bucket: BUCKET },
            }),
          );
          expect(await storage.head(location)).toBeNull();
          const [row] = await tx<{ key: string | null }[]>`
            SELECT export_object_key AS key FROM privacy_request WHERE id = ${id}`;
          expect(row?.key).toBeNull();
        });
      });
    });

    describe("sign-in methods and added emails (T-72, AC-72)", () => {
      it("the export lists the Google link and the added address; a guest's export lists neither", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await buyer(tx);
          const extra = await added(tx, who);
          const old = await added(tx, who);
          await tx`UPDATE customer SET user_linked_at = NULL WHERE id = ${old.customerId}`;
          const sub = await accountRows(tx, who, []);
          const linkedAt = new Date("2027-03-01T10:00:00.000Z");
          await tx`UPDATE accounts SET linked_at = ${linkedAt.toISOString()}
                   WHERE provider_account_id = ${sub}`;
          const export_ = await systemOf(tx)((runner) =>
            buildPrivacyExport(runner, who.customerId, NOW),
          );
          expect(export_.signInMethods).toEqual([
            {
              provider: "google",
              providerAccountId: sub,
              linkedAt: linkedAt.toISOString(),
            },
          ]);
          const byEmail = (a: { email: string }, b: { email: string }) =>
            a.email < b.email ? -1 : 1;
          expect([...export_.addedEmails].sort(byEmail)).toEqual(
            [
              { email: extra.email, addedAt: NOW.toISOString() },
              { email: old.email, addedAt: null },
            ].sort(byEmail),
          );
          const ofAdded = await systemOf(tx)((runner) =>
            buildPrivacyExport(runner, extra.customerId, NOW),
          );
          expect([ofAdded.signInMethods, ofAdded.addedEmails]).toEqual([
            [],
            [],
          ]);
        });
      });

      it("the export holds the orders of the primary and of each live added customer, with the same fields; never another user's added customer's or a redacted one's", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const reference = async (orderId: string) => {
            const [row] = await tx<{ ref: string }[]>`
              SELECT order_reference(${orderId}) AS ref`;
            return row!.ref;
          };
          const who = await buyer(tx);
          const extra = await added(tx, who);
          const gone = await added(tx, who);
          const other = await buyer(tx);
          const othersAdded = await added(tx, other);
          const own = await reference(await order(tx, who, "placed"));
          const viaAdded = await reference(await order(tx, extra, "placed"));
          await order(tx, gone, "placed");
          await order(tx, othersAdded, "placed");
          await tx`UPDATE customer SET redacted = true, redacted_at = now()
                   WHERE id = ${gone.customerId}`;
          const export_ = await systemOf(tx)((runner) =>
            buildPrivacyExport(runner, who.customerId, NOW),
          );
          expect(export_.orders.map((o) => o.reference).sort()).toEqual(
            [own, viaAdded].sort(),
          );
          const ofAdded = export_.orders.find((o) => o.reference === viaAdded);
          expect(ofAdded).toEqual({
            reference: viaAdded,
            placedAt: expect.any(String) as string,
            deliveryDate: expect.any(String) as string,
            status: "placed",
            totalMinor: expect.any(Number) as number,
            currencyCode: expect.any(String) as string,
            recipient: {
              name: "Test Recipient",
              phone: "+48500000000",
              city: "Warszawa",
            },
          });
          expect(export_.addedEmails).toEqual([
            { email: extra.email, addedAt: NOW.toISOString() },
          ]);
        });
      });

      it("erasure removes the links, claims and pending links (by address hash); the added customer with orders is pseudonymised, the one without is deleted", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await buyer(tx);
          await order(tx, who, "closed");
          const withOrders = await added(tx, who);
          const ordered = await order(tx, withOrders, "closed");
          const bare = await added(tx, who);
          const emails = [who.email, withOrders.email, bare.email];
          await accountRows(tx, who, emails);
          const stranger = unique("stranger") + "@example.test";
          await tx`INSERT INTO auth_pending_link (cookie_hash, provider, provider_account_id,
                                                  identifier_hash, expires_at)
                   VALUES (${hashIdentifier(unique("c"))}, 'apple', 'p-other',
                           ${hashIdentifier(stranger)}, ${new Date(NOW.getTime() + 3_600_000).toISOString()})`;
          const { id } = await request(tx, who, "erase");
          expect(
            await runPrivacyErase(id, { system: systemOf(tx), now: NOW }),
          ).toBe("completed");
          expect(await accountTraces(tx, who, emails)).toEqual({
            accounts: 0,
            claims: 0,
            pending: 0,
          });
          expect(await accountTraces(tx, who, [stranger])).toMatchObject({
            pending: 1,
          });
          const [rows] = await tx<
            {
              kept: {
                redacted: boolean;
                user_id: string | null;
                user_linked_at: string | null;
              } | null;
              bare: number;
              orders: number;
            }[]
          >`
            SELECT (SELECT json_build_object('redacted', redacted, 'user_id', user_id,
                                             'user_linked_at', user_linked_at)
                    FROM customer WHERE id = ${withOrders.customerId}) AS kept,
                   (SELECT count(*)::int FROM customer WHERE id = ${bare.customerId}) AS bare,
                   (SELECT count(*)::int FROM "order" WHERE id = ${ordered}
                      AND customer_id = ${withOrders.customerId}) AS orders`;
          expect(rows).toEqual({
            kept: { redacted: true, user_id: null, user_linked_at: null },
            bare: 0,
            orders: 1,
          });
          for (const one of [who, withOrders, bare]) {
            expect(await markerHits(tx, one)).toEqual([]);
          }
        });
      });

      it("a sign-in user shared with staff stays, but loses the buyer's Google link and claims", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await buyer(tx);
          await tx`INSERT INTO user_role (user_id, role) VALUES (${who.userId}, 'ops')`;
          await accountRows(tx, who, [who.email]);
          const { id } = await request(tx, who, "erase");
          expect(
            await runPrivacyErase(id, { system: systemOf(tx), now: NOW }),
          ).toBe("completed");
          const [row] = await tx<{ users: number }[]>`
            SELECT count(*)::int AS users FROM users WHERE id = ${who.userId}`;
          expect(row?.users).toBe(1);
          expect(await accountTraces(tx, who, [who.email])).toEqual({
            accounts: 0,
            claims: 0,
            pending: 0,
          });
        });
      });

      it("an open order on an added customer makes the erasure wait and changes nothing", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await buyer(tx);
          const extra = await added(tx, who);
          await order(tx, extra, "in_production");
          await accountRows(tx, who, [extra.email]);
          const { id } = await request(tx, who, "erase");
          expect(
            await runPrivacyErase(id, { system: systemOf(tx), now: NOW }),
          ).toBe("waiting_open_orders");
          expect(await accountTraces(tx, who, [extra.email])).toEqual({
            accounts: 1,
            claims: 1,
            pending: 1,
          });
        });
      });

      it("a user whose primary is already redacted: the added customer, links and claims still go", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await buyer(tx);
          await order(tx, who, "closed");
          const extra = await added(tx, who);
          await accountRows(tx, who, [extra.email]);
          await tx`UPDATE customer SET redacted = true, redacted_at = now(),
                                       email_normalised = ${`redacted-${who.customerId}@redacted.invalid`}
                   WHERE id = ${who.customerId}`;
          const { id } = await request(tx, who, "erase");
          expect(
            await runPrivacyErase(id, { system: systemOf(tx), now: NOW }),
          ).toBe("completed");
          expect(await accountTraces(tx, who, [extra.email])).toEqual({
            accounts: 0,
            claims: 0,
            pending: 0,
          });
          const [row] = await tx<{ n: number }[]>`
            SELECT count(*)::int AS n FROM customer WHERE id = ${extra.customerId}`;
          expect(row?.n).toBe(0);
        });
      });

      it("an added address erased on its own leaves the account; the account and its link stay", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await buyer(tx);
          const extra = await added(tx, who);
          await order(tx, extra, "closed");
          await accountRows(tx, who, [extra.email]);
          const { id } = await request(tx, extra, "erase");
          expect(
            await runPrivacyErase(id, { system: systemOf(tx), now: NOW }),
          ).toBe("completed");
          const [row] = await tx<
            {
              users: number;
              accounts: number;
              user_id: string | null;
              user_linked_at: Date | null;
              redacted: boolean;
            }[]
          >`
            SELECT (SELECT count(*)::int FROM users WHERE id = ${who.userId}) AS users,
                   (SELECT count(*)::int FROM accounts WHERE user_id = ${who.userId}) AS accounts,
                   c.user_id, c.user_linked_at, c.redacted
            FROM customer c WHERE c.id = ${extra.customerId}`;
          expect(row).toEqual({
            users: 1,
            accounts: 1,
            user_id: null,
            user_linked_at: null,
            redacted: true,
          });
          expect(await markerHits(tx, extra)).toEqual([]);
        });
      });
    });

    describe("erasure (T-30, T-59, AC-30, AC-59)", () => {
      it("a session created 16 minutes ago fails the check after a refresh moves expires, and its created_at stays; 14 minutes passes", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await buyer(tx);
          const old = unique("old");
          const young = unique("young");
          const created16 = new Date(NOW.getTime() - 16 * MIN);
          await tx`INSERT INTO sessions (session_token, user_id, expires, created_at) VALUES
            (${old}, ${who.userId}, ${new Date(NOW.getTime() + DAY).toISOString()}, ${created16.toISOString()}),
            (${young}, ${who.userId}, ${new Date(NOW.getTime() + DAY).toISOString()},
             ${new Date(NOW.getTime() - 14 * MIN).toISOString()})`;
          // The rolling refresh: Auth.js moves only `expires`.
          await tx`UPDATE sessions SET expires = ${new Date(NOW.getTime() + 30 * DAY).toISOString()}
                   WHERE session_token = ${old}`;
          const createdAt = (token: string) =>
            systemOf(tx)((runner) => sessionCreatedAt(runner, token, NOW));
          const oldAt = await createdAt(old);
          expect(oldAt?.toISOString()).toBe(created16.toISOString());
          expect(signedInRecently(oldAt!, NOW)).toBe(false);
          expect(signedInRecently((await createdAt(young))!, NOW)).toBe(true);
          expect(await createdAt(unique("none"))).toBeNull();
        });
      });

      it("with every order settled: only the kept tables hold a marker; saved recipients, reminders, user and sessions are gone; the photo is deleted; a re-sign-up starts empty", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await buyer(tx);
          const closed = await order(tx, who, "closed");
          const assetId = await mediaAsset(tx);
          await tx`INSERT INTO delivery_proof (order_id, media_asset_id, uploaded_by)
                   VALUES (${closed}, ${assetId}, 'partner')`;
          const storage = new InMemoryStorage({ now: () => NOW });
          const { id } = await request(tx, who, "erase");
          expect(await markerHits(tx, who)).not.toEqual([]);
          const outcome = await runPrivacyErase(id, {
            system: systemOf(tx),
            now: NOW,
            store: { storage, bucket: BUCKET },
          });
          expect(outcome).toBe("completed");
          expect(await status(tx, id)).toBe("completed");
          expect(await markerHits(tx, who)).toEqual([]);
          expect(await count(tx, "saved_recipient", who.customerId)).toBe(0);
          expect(await count(tx, "occasion_reminder", who.customerId)).toBe(0);
          const [gone] = await tx<
            { users: number; sessions: number; photos: number }[]
          >`
            SELECT (SELECT count(*)::int FROM users WHERE id = ${who.userId}) AS users,
                   (SELECT count(*)::int FROM sessions WHERE user_id = ${who.userId}) AS sessions,
                   (SELECT count(*)::int FROM delivery_proof WHERE order_id = ${closed}) AS photos`;
          expect(gone).toEqual({ users: 0, sessions: 0, photos: 0 });
          const [kept] = await tx<
            { redacted: boolean; orders: number; consents: number }[]
          >`
            SELECT c.redacted,
                   (SELECT count(*)::int FROM "order" WHERE customer_id = c.id) AS orders,
                   (SELECT count(*)::int FROM consent_log WHERE subject_ref = c.id) AS consents
            FROM customer c WHERE c.id = ${who.customerId}`;
          expect(kept).toEqual({ redacted: true, orders: 1, consents: 1 });
          // AC-59: the same address signs up again and sees nothing of the erased account.
          const [fresh] = await tx<{ id: string }[]>`
            INSERT INTO customer (email_normalised) VALUES (${who.email}) RETURNING id`;
          for (const table of [
            '"order"',
            "saved_recipient",
            "occasion_reminder",
            "recipient",
          ]) {
            expect(await count(tx, table, fresh!.id)).toBe(0);
          }
        });
      });

      it("a buyer with no order is deleted, and the request keeps its row with no customer", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await buyer(tx);
          const { id } = await request(tx, who, "erase");
          expect(
            await runPrivacyErase(id, { system: systemOf(tx), now: NOW }),
          ).toBe("completed");
          const [row] = await tx<
            { customers: number; customer_id: string | null; status: string }[]
          >`
            SELECT (SELECT count(*)::int FROM customer WHERE id = ${who.customerId}) AS customers,
                   customer_id, status FROM privacy_request WHERE id = ${id}`;
          expect(row).toEqual({
            customers: 0,
            customer_id: null,
            status: "completed",
          });
          expect(await markerHits(tx, who)).toEqual([]);
        });
      });

      it("one order in_production waits; walked to closed, privacy.resume completes it", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await buyer(tx);
          const open = await order(tx, who, "in_production");
          const { id } = await request(tx, who, "erase");
          const deps = { now: NOW };
          expect(
            await systemOf(tx)((runner) =>
              eraseInTransaction(runner, id, deps),
            ),
          ).toBe("waiting_open_orders");
          expect(await status(tx, id)).toBe("waiting_open_orders");
          expect(await count(tx, "saved_recipient", who.customerId)).toBe(1);
          // A resume while the order is still open changes nothing.
          expect(
            await systemOf(tx)((runner) => resumeWaitingErasures(runner, deps)),
          ).toBe(0);
          await walkOrderTo(tx, open, "closed");
          expect(
            await systemOf(tx)((runner) => resumeWaitingErasures(runner, deps)),
          ).toBe(1);
          expect(await status(tx, id)).toBe("completed");
          expect(await markerHits(tx, who)).toEqual([]);
        });
      });
    });

    describe("guest link, due dates and the SLA alert (T-31, AC-31)", () => {
      it("answers known and unknown addresses alike; T15 goes only to the known one; its link opens at 23 h and not at 25 h", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await buyer(tx);
          const sent: { email: string; token: string }[] = [];
          const deps = {
            system: systemOf(tx),
            now: NOW,
            claim: () => Promise.resolve(true),
            send: (email: string, token: string) => {
              sent.push({ email, token });
              return Promise.resolve();
            },
          };
          const known = await requestGuestPrivacy(
            ` ${who.email.toUpperCase()} `,
            deps,
          );
          const unknown = await requestGuestPrivacy(
            "nobody-here@example.test",
            deps,
          );
          expect(known).toStrictEqual(unknown);
          expect(sent.map((s) => s.email)).toEqual([who.email]);
          const at = (hours: number) => ({
            secret: SECRET,
            now: () => new Date(NOW.getTime() + hours * 3_600_000),
          });
          expect(openPrivacyLink(sent[0]!.token, at(23))).toBe(who.customerId);
          expect(openPrivacyLink(sent[0]!.token, at(25))).toBeNull();
          // Over the send limit: nothing.
          await requestGuestPrivacy(who.email, {
            ...deps,
            claim: () => Promise.resolve(false),
          });
          expect(sent).toHaveLength(1);
        });
      });

      it("due_at is one calendar month after received_at: 10 April, 28 February 2027, 29 February 2028", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await buyer(tx);
          const due = async (iso: string) =>
            (
              await request(tx, who, "export", new Date(iso))
            ).dueAt.toISOString();
          expect(await due("2027-03-10T09:00:00.000Z")).toBe(
            "2027-04-10T09:00:00.000Z",
          );
          expect(await due("2027-01-31T09:00:00.000Z")).toBe(
            "2027-02-28T09:00:00.000Z",
          );
          expect(await due("2028-01-31T09:00:00.000Z")).toBe(
            "2028-02-29T09:00:00.000Z",
          );
          // The check refuses any other due date.
          await expect(
            tx.savepoint(
              (sp) => sp`
              INSERT INTO privacy_request (kind, customer_id, email_hash, channel, received_at, due_at)
              VALUES ('export', ${who.customerId}, ${"a".repeat(64)}, 'account',
                      '2027-01-31T09:00:00Z', '2027-03-02T09:00:00Z')`,
            ),
          ).rejects.toThrow(/privacy_request_due_at_check/u);
        });
      });

      it("alerts for an open request 5 days before due_at, not 6 days before, and never for a completed one", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const who = await buyer(tx);
          const { id, dueAt } = await request(tx, who, "erase");
          const alerts: string[] = [];
          const check = (daysBefore: number) =>
            runPrivacySlaCheck({
              system: systemOf(tx),
              now: new Date(dueAt.getTime() - daysBefore * DAY),
              alert: (_name, fields) => alerts.push(fields["request_id"] ?? ""),
            });
          expect(await check(6)).not.toContain(id);
          expect(await check(5)).toContain(id);
          expect(alerts.filter((a) => a === id)).toHaveLength(1);
          await tx`UPDATE privacy_request SET status = 'completed', completed_at = now() WHERE id = ${id}`;
          expect(await check(1)).not.toContain(id);
        });
      });
    });

    describe("the inactive-account sweep (T-60, AC-60)", () => {
      it("closes an account 731 days quiet with reminder consent off; keeps one signed in 729 days ago and one with consent on", async () => {
        await rolledBack(db!.sql, async (tx) => {
          const ago = (days: number) =>
            new Date(NOW.getTime() - days * DAY).toISOString();
          const quiet = await buyer(tx);
          const recent = await buyer(tx);
          const consenting = await buyer(tx);
          for (const who of [quiet, recent, consenting]) {
            const id = await order(tx, who, "closed");
            await tx`UPDATE "order" SET created_at = ${ago(731)} WHERE id = ${id}`;
            await tx`UPDATE customer SET last_signed_in_at = ${ago(731)}, created_at = ${ago(800)}
                     WHERE id = ${who.customerId}`;
          }
          await tx`UPDATE customer SET last_signed_in_at = ${ago(729)} WHERE id = ${recent.customerId}`;
          await tx`UPDATE customer SET reminder_consent = true WHERE id = ${consenting.customerId}`;
          const cutoff = new Date(NOW.getTime() - 730 * DAY);
          const result = await systemOf(tx)((runner) =>
            closeInactiveAccounts(runner, cutoff, NOW, { dryRun: false }),
          );
          expect(result.closed).toBeGreaterThanOrEqual(1);
          const redacted = async (who: Buyer) => {
            const [row] = await tx<{ redacted: boolean }[]>`
              SELECT redacted FROM customer WHERE id = ${who.customerId}`;
            return row?.redacted;
          };
          expect(await redacted(quiet)).toBe(true);
          expect(await redacted(recent)).toBe(false);
          expect(await redacted(consenting)).toBe(false);
          expect(await markerHits(tx, quiet)).toEqual([]);
        });
      });
    });
  },
);
