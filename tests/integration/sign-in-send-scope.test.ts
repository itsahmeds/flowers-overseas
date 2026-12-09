/**
 * The sign-in send limit per surface, against migrated tables (spec 012 AC-2; TASK-593, finding
 * ADM-2): a stranger who floods the public buyer form (and the florist form) with the owner's
 * address, in any case and spacing, uses up only those surfaces' allowances; the owner's admin
 * link still sends, and the admin limit itself still holds at five an hour.
 *
 * Runs as `tests/integration/auth-core.test.ts` does: one transaction per unit of work as
 * `app_web` with the system role, on a scratch database, with the capturing mailer.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createAdminAuth } from "../../src/lib/auth/admin.ts";
import type { AuthRunner } from "../../src/lib/auth/adapter.ts";
import { createBuyerAuth } from "../../src/lib/auth/buyer.ts";
import { createFloristAuth } from "../../src/lib/auth/florist.ts";
import { SEND_LIMIT } from "../../src/lib/auth/send-limit.ts";
import { capturingMailer } from "../../src/modules/notifications/mailer.ts";
import { drizzleOver } from "./support/drizzle-tx.ts";
import {
  asApp,
  probeLocalServer,
  scratchDatabase,
  type ScratchDatabase,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();

const ORIGIN = "https://www.example.test";
const SECRET = "integration-auth-secret-0123456789abcdef";
const OWNER = "owner@example.test";
/** What a stranger types: the owner's address in other cases and spacings. */
const VARIANTS = [
  OWNER,
  OWNER.toUpperCase(),
  `  ${OWNER} `,
  "Owner@Example.Test",
  `\t${OWNER.toUpperCase()}`,
  ` ${OWNER}`,
];

function form(path: string, email: string): Request {
  return new Request(`${ORIGIN}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      host: "www.example.test",
      origin: ORIGIN,
      "x-forwarded-proto": "https",
    },
    body: new URLSearchParams({ email }).toString(),
  });
}

describe.skipIf(server.url === undefined)(
  `the sign-in send limit per surface${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let run: AuthRunner;
    const mailer = capturingMailer("Flowers Overseas <sign-in@example.test>");
    let clock = new Date();
    let deferred: Promise<void>[] = [];

    const seams = () => ({
      run,
      mailer: () => mailer,
      secret: () => SECRET,
      siteOrigin: () => ORIGIN,
      now: () => clock,
      defer: (task: () => Promise<void>) => {
        deferred.push(task());
      },
    });
    const surfaces = () => ({
      admin: {
        auth: createAdminAuth(seams()),
        path: "/admin/api/auth/request",
      },
      buyer: {
        auth: createBuyerAuth(seams()),
        path: "/api/auth/buyer/request",
      },
      // The owner is no florist; the allowlist is opened so the florist counter is reached.
      florist: {
        auth: createFloristAuth({
          ...seams(),
          allow: () => Promise.resolve(true),
        }),
        path: "/florist/api/auth/request",
      },
    });

    async function requestLink(
      surface: keyof ReturnType<typeof surfaces>,
      email: string,
    ): Promise<void> {
      const { auth, path } = surfaces()[surface];
      await auth.requestSignIn(form(path, email));
      const pending = deferred;
      deferred = [];
      await Promise.all(pending);
      clock = new Date(clock.getTime() + 60 * 1000);
    }

    const sent = (tag: string): number =>
      mailer.messages(OWNER).filter((message) => message.tag === tag).length;

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "signinscope");
      run = (fn) =>
        scratch.sql.begin(async (tx) => {
          await asApp(tx, { role: "system" });
          return fn(drizzleOver(tx, scratch.sql));
        }) as never;
      const id = randomUUID();
      await scratch.sql`INSERT INTO users (id, email) VALUES (${id}, ${OWNER})`;
      await scratch.sql`INSERT INTO admin_profile (user_id, display_name) VALUES (${id}, 'Owner Test')`;
      await scratch.sql`INSERT INTO user_role (user_id, role) VALUES (${id}, 'admin')`;
    }, 300_000);

    afterAll(async () => {
      await scratch.drop();
    });

    beforeEach(async () => {
      mailer.clear();
      clock = new Date();
      await scratch.sql`DELETE FROM auth_email_send`;
    });

    it("a buyer and a florist flood of the owner's address, in any case and spacing, leaves the admin link sending", async () => {
      for (const email of VARIANTS) await requestLink("buyer", email);
      for (const email of VARIANTS) await requestLink("florist", email);
      // Each flood is one normalised address: its surface sends five and refuses the sixth.
      expect(sent("buyer_sign_in")).toBe(SEND_LIMIT);
      expect(sent("florist_sign_in")).toBe(SEND_LIMIT);

      await requestLink("admin", OWNER);
      expect(sent("admin_sign_in")).toBe(1);
    });

    it("the admin limit still holds: six admin requests in an hour send five", async () => {
      for (const email of VARIANTS) await requestLink("admin", email);
      expect(sent("admin_sign_in")).toBe(SEND_LIMIT);
      // Nor does a full admin hour lock the owner's own buyer sign-in.
      await requestLink("buyer", OWNER);
      expect(sent("buyer_sign_in")).toBe(1);
    });
  },
);
