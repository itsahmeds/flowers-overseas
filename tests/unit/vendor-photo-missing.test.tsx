/**
 * The photo step with no photo chosen (spec 011 §2 "The delivery photo", AC-30; TASK-584, ORD-5).
 *
 * The send used to post an empty form, and the route turned every refusal but `too_large` into
 * `wrong_type`, so a florist who pressed "Send" too soon read "This file is not a photo we can
 * use". Now the field is `required` (the browser stops the empty send), and an empty post that
 * still arrives goes back to the step as `?error=missing`, whose message asks for a photo.
 */
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  FIXTURE_FLORIST_CONTEXT,
  outForDeliveryFixture,
} from "../../src/app/(dev)/dev/components/spec-011/fixtures.ts";
import { loadMessages } from "../../src/modules/i18n/index.ts";
import { MESSAGE_NAMESPACES } from "../../src/modules/i18n/messages.ts";
import { DeliveryPhotoRefused } from "../../src/modules/orders/photo/index.ts";
import { floristTranslator } from "../../src/modules/partners/auth/copy.ts";

const ASSIGNMENT = "c2e7a913-5d4b-4a0f-b6e8-1f3a9d2c7e45";

/** A configured private bucket, so the route reaches the command (no request is sent). */
const R2 = {
  R2_S3_ENDPOINT:
    "https://0123456789abcdef0123456789abcdef.eu.r2.cloudflarestorage.com",
  R2_ACCESS_KEY_ID: "fixture-access-key-id",
  R2_SECRET_ACCESS_KEY: "fixture-secret-access-key",
  R2_BUCKET: "flowersoverseas-media",
  R2_BACKUPS_BUCKET: "flowersoverseas-backups",
  R2_PRIVATE_BUCKET: "flowersoverseas-private",
};

const commands = vi.hoisted(() => ({
  markDelivered: vi.fn<(...args: unknown[]) => Promise<void>>(),
}));

vi.mock("../../src/app/vendor/request.ts", async () => {
  const { FIXTURE_FLORIST_CONTEXT: context } =
    await import("../../src/app/(dev)/dev/components/spec-011/fixtures.ts");
  return { currentFloristContext: () => Promise.resolve(context) };
});

vi.mock("@/modules/orders/florist-actions", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  floristActions: () => Promise.resolve(["delivered"]),
  markDelivered: commands.markDelivered,
}));

const { POST } =
  await import("../../src/app/vendor/api/orders/[assignmentId]/photo/route.ts");
const { PhotoView, PHOTO_ERRORS } =
  await import("../../src/app/vendor/orders/[assignmentId]/photo/PhotoView.tsx");
const { oneOf } = await import("../../src/app/vendor/actions.ts");

/** The post a browser sends when the file input is left empty: a zero-byte part, no name. */
function emptyPost(): Request {
  const form = new FormData();
  form.append("photo", new File([], "", { type: "application/octet-stream" }));
  return new Request(
    `https://flowersoverseas.test/vendor/api/orders/${ASSIGNMENT}/photo`,
    { method: "POST", body: form },
  );
}

async function post(request: Request): Promise<string | null> {
  const response = await POST(request, {
    params: Promise.resolve({ assignmentId: ASSIGNMENT }),
  });
  expect(response.status).toBe(303);
  return response.headers.get("location");
}

describe("the photo step with no photo (AC-30, ORD-5)", () => {
  beforeEach(() => {
    commands.markDelivered.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("an empty send goes back to the step as `missing`, and nothing is delivered", async () => {
    const location = await post(emptyPost());
    expect(location).toMatch(/\/photo\?error=missing$/u);
    expect(commands.markDelivered).not.toHaveBeenCalled();
  });

  it("a file the command refuses keeps its own reason", async () => {
    for (const [key, value] of Object.entries(R2)) vi.stubEnv(key, value);
    commands.markDelivered.mockRejectedValue(
      new DeliveryPhotoRefused("wrong_type"),
    );
    const form = new FormData();
    form.append("photo", new File([new Uint8Array([1, 2, 3])], "x.gif"));
    const location = await post(
      new Request(
        `https://flowersoverseas.test/vendor/api/orders/${ASSIGNMENT}/photo`,
        { method: "POST", body: form },
      ),
    );
    expect(location).toMatch(/\/photo\?error=wrong_type$/u);
  });

  it("the step reads `?error=missing` and shows its message on a required field", async () => {
    const error = oneOf(PHOTO_ERRORS, "missing");
    expect(error).toBe("missing");
    const html = renderToStaticMarkup(
      <NextIntlClientProvider
        locale="en"
        messages={loadMessages("en", [...MESSAGE_NAMESPACES])}
        timeZone="UTC"
      >
        {PhotoView({
          t: floristTranslator("en"),
          context: FIXTURE_FLORIST_CONTEXT,
          view: await outForDeliveryFixture(),
          error,
        })}
      </NextIntlClientProvider>,
    );
    expect(html).toContain(">Choose or take a photo first.</p>");
    const field = /<input[^>]*type="file"[^>]*>/u.exec(html)?.[0];
    expect(field).toContain('name="photo"');
    expect(field).toContain('required=""');
  });
});
