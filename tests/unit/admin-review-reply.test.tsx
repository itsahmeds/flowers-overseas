/**
 * TASK-597 (ADM-10): a refused review reply keeps its text and shows the reply's own error
 * (spec 022a AC-16, AC-17). No database: the admin transaction is replaced, the guard is real.
 *
 *  - `replyReviewAction` hands a reply of only spaces, or one over `REVIEW_TEXT_MAX_CHARACTERS`,
 *    back as state with the text exactly as posted, writes nothing and redirects nowhere;
 *  - a reply within the cap is written once under `reviews.reply` and redirects with
 *    `result=done`; line breaks posted as CRLF count as one character each, as the box counts;
 *  - the form's box carries `maxLength`, `required` and the hint; a refused state shows the text
 *    again, the reply's own message tied to the box, and not the moderation forms' banner text.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { REVIEW_TEXT_MAX_CHARACTERS } from "../../src/config/reviews.ts";
import { renderServerMarkup } from "./support/render-server.ts";

vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");

const REVIEW_ID = "5a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

const data = vi.hoisted(() => ({
  writes: [] as { action: string; userId: string }[],
}));

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined }),
}));

vi.mock("@/modules/admin", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/admin")>();
  const session = () =>
    Promise.resolve({
      userId: "11111111-1111-4111-8111-111111111111",
      displayName: "Ops Test",
      roles: ["ops" as const],
      timeZone: "Europe/Tallinn",
    });
  return {
    ...actual,
    requirePermission: (
      permission: Parameters<typeof actual.requirePermission>[0],
    ) => actual.requirePermission(permission, { session }),
    adminRequestId: () => Promise.resolve("request-1"),
  };
});

vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  withAdminContext: (context: { action: string; userId: string }) => {
    data.writes.push({ action: context.action, userId: context.userId });
    return Promise.resolve({
      kind: "done",
      scope: {
        reviewId: REVIEW_ID,
        productId: null,
        countryIso2: null,
        partnerId: null,
      },
    });
  },
}));

vi.mock("@/lib/cache", () => ({ invalidate: () => Promise.resolve() }));

const { replyReviewAction } =
  await import("../../src/app/admin/(signed-in)/reviews/actions.ts");
const { ReviewReplyForm } =
  await import("../../src/app/admin/(signed-in)/reviews/[id]/reply-form.tsx");

function form(text: string): FormData {
  const posted = new FormData();
  posted.set("reviewId", REVIEW_ID);
  posted.set("text", text);
  return posted;
}

async function digestOf(fn: () => unknown): Promise<string> {
  try {
    await fn();
  } catch (error) {
    return typeof error === "object" && error !== null && "digest" in error
      ? String((error as { digest: unknown }).digest)
      : `other: ${String(error)}`;
  }
  return "no error";
}

const INITIAL = { text: "", refused: false };

beforeEach(() => {
  data.writes.length = 0;
});

describe("replyReviewAction (ADM-10)", () => {
  it("hands a reply over the cap back with its text, and writes nothing", async () => {
    const text = `Thank you, ${"x".repeat(REVIEW_TEXT_MAX_CHARACTERS)}`;
    expect(await replyReviewAction(INITIAL, form(text))).toEqual({
      text,
      refused: true,
    });
    expect(data.writes).toEqual([]);
  });

  it("hands a reply of only spaces back, and writes nothing", async () => {
    expect(await replyReviewAction(INITIAL, form("   \r\n  "))).toEqual({
      text: "   \n  ",
      refused: true,
    });
    expect(data.writes).toEqual([]);
  });

  it("writes a reply at the cap once, counting each CRLF as one character, then redirects with done", async () => {
    const lines = Array.from({ length: 10 }, () => "y".repeat(199)).join(
      "\r\n",
    );
    // 10 × 199 + 9 line breaks = 1 999 characters as typed; 2 008 as posted.
    const text = `${lines}z`;
    expect(text.replaceAll("\r\n", "\n")).toHaveLength(
      REVIEW_TEXT_MAX_CHARACTERS,
    );
    expect(await digestOf(() => replyReviewAction(INITIAL, form(text)))).toBe(
      `NEXT_REDIRECT;replace;/admin/reviews/${REVIEW_ID}?result=done;307;`,
    );
    expect(data.writes).toEqual([
      {
        action: "reviews.reply",
        userId: "11111111-1111-4111-8111-111111111111",
      },
    ]);
  });
});

describe("ReviewReplyForm (ADM-10)", () => {
  const copy = {
    body: "Shown under the review.",
    label: "Our reply",
    hint: "Up to 2,000 characters.",
    refused: "Your reply was not saved: write between 1 and 2,000 characters.",
    submit: "Publish reply",
  };

  async function render(initial: {
    text: string;
    refused: boolean;
  }): Promise<string> {
    return renderServerMarkup(
      <ReviewReplyForm
        reviewId={REVIEW_ID}
        initial={initial}
        maxLength={REVIEW_TEXT_MAX_CHARACTERS}
        copy={copy}
        buttonClass="button"
      />,
    );
  }

  it("caps the box at the database's limit and names the limit", async () => {
    const html = await render({ text: "Thank you!", refused: false });
    const box = html.match(/<textarea[^>]*>/u)?.[0] ?? "";
    expect(box).toContain(`maxLength="${String(REVIEW_TEXT_MAX_CHARACTERS)}"`);
    expect(box).toContain("required");
    expect(box).toContain('aria-describedby="reply-text-hint"');
    expect(html).toContain(">Thank you!</textarea>");
    expect(html).toContain(copy.hint);
    expect(html).not.toContain(copy.refused);
  });

  it("shows a refused reply's text again with the reply's own message", async () => {
    const html = await render({ text: "Dziękujemy   ", refused: true });
    const box = html.match(/<textarea[^>]*>/u)?.[0] ?? "";
    expect(html).toContain(">Dziękujemy   </textarea>");
    expect(box).toContain('aria-invalid="true"');
    expect(box).toContain(
      'aria-describedby="reply-text-error reply-text-hint"',
    );
    expect(html).toContain(
      `<p id="reply-text-error" class="text-danger text-[13px] font-bold">${copy.refused}</p>`,
    );
    expect(html).not.toContain("choose a reason from the list");
  });
});
