/**
 * The capturing mailer's one store across module instances (spec 018 AC-8's T16 read back by the
 * e2e suite; TASK-601, QA-2). Next can load `mailer.ts` twice in one process (a server action and
 * a route handler on separate module graphs), so the store lives on `globalThis` under a
 * registered Symbol: a message sent through one copy is read back through the other. The Resend
 * path never creates the store, and the capture route stays a bare 404 in production.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type MailerModule =
  typeof import("../../../src/modules/notifications/mailer.ts");
type CaptureModule =
  typeof import("../../../src/modules/notifications/mail-capture.ts");

/** The registered key the store lives under (the one `mailer.ts` uses). */
const STORE_KEY = Symbol.for("flowers-overseas.mail-capture-store");

const message = {
  tag: "tracking_link",
  to: "buyer@example.test",
  subject: "Your tracking link",
  text: "t",
  html: "<p>h</p>",
} as const;

/** A fresh copy of a module: a new instance with its own top-level state. */
async function freshMailer(): Promise<MailerModule> {
  vi.resetModules();
  return import("../../../src/modules/notifications/mailer.ts");
}

async function freshCapture(): Promise<CaptureModule> {
  vi.resetModules();
  return import("../../../src/modules/notifications/mail-capture.ts");
}

function dropStore(): void {
  Reflect.deleteProperty(globalThis, STORE_KEY);
}

beforeEach(dropStore);
afterEach(dropStore);

describe("capturingMailer across module instances", () => {
  it("reads through one copy the message sent through another", async () => {
    const first = await freshMailer();
    const second = await freshMailer();
    expect(second).not.toBe(first);

    await first
      .capturingMailer("Flowers Overseas <a@example.test>")
      .send(message);

    const read = second.capturingMailer("").messages("buyer@example.test");
    expect(read.map((mail) => mail.tag)).toEqual(["tracking_link"]);
  });

  it("shares the idempotency keys: another body under the same key is the 409", async () => {
    const first = await freshMailer();
    const second = await freshMailer();
    const keyed = { ...message, idempotencyKey: "track:t16:buyer" };

    await first.capturingMailer("from@example.test").send(keyed);

    await expect(
      second
        .capturingMailer("from@example.test")
        .send({ ...keyed, text: "another body" }),
    ).rejects.toMatchObject({ code: "invalid_idempotent_request" });
  });

  it("clears the shared store from either copy", async () => {
    const first = await freshMailer();
    const second = await freshMailer();
    await first.capturingMailer("from@example.test").send(message);

    second.capturingMailer("").clear();

    expect(first.capturingMailer("").messages()).toHaveLength(0);
  });
});

describe("GET /api/internal/mail-capture across module instances", () => {
  const secret = "cron-secret-for-tests";
  const request = new Request(
    "https://example.test/api/internal/mail-capture?to=buyer@example.test",
    { headers: { "x-internal-cron-secret": secret } },
  );

  it("returns the mail a separate mailer copy sent (the server action's T16)", async () => {
    const action = await freshMailer();
    await action.capturingMailer("from@example.test").send(message);
    const route = await freshCapture();

    const response = route.mailCaptureResponse(request, {
      secret,
      environment: "test",
    });

    expect(response.status).toBe(200);
    const body = (await response.json()) as { messages: { tag: string }[] };
    expect(body.messages.map((mail) => mail.tag)).toEqual(["tracking_link"]);
  });

  it("stays a bare 404 in production with the secret and a captured message", async () => {
    const action = await freshMailer();
    await action.capturingMailer("from@example.test").send(message);
    const route = await freshCapture();

    const response = route.mailCaptureResponse(request, {
      secret,
      environment: "production",
    });

    expect(response.status).toBe(404);
    expect(await response.text()).toBe("");
  });
});

describe("the Resend path", () => {
  it("never creates the capture store", async () => {
    const { resendMailer } = await freshMailer();
    const fetchImpl: typeof fetch = () =>
      Promise.resolve(Response.json({ id: "re_1" }));

    await resendMailer(
      { apiKey: "re_test", from: "from@example.test" },
      fetchImpl,
    ).send(message);

    expect(Object.getOwnPropertySymbols(globalThis)).not.toContain(STORE_KEY);
  });
});
