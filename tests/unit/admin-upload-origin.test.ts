/**
 * SEC-5 (TASK-590; spec 012 §2.2 CSRF): the four admin upload handlers are route handlers, so
 * Next's server-action Origin check does not run for them, and the admin cookie's `SameSite=Lax`
 * lets a same-site page (a sibling subdomain) post a multipart form. Each handler therefore asks
 * the sign-in core's `sameOrigin` right after its permission guard: an `Origin` on another host
 * answers 403 before any command runs; the same host, or no `Origin` (the core's rule), goes on.
 *
 * The guard is the real `requirePermission` over a mocked admin session; the commands are recorded.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");

const USER = "8b0f3c2e-6a1d-4e5f-9a7b-1c2d3e4f5a6b";
const PARTNER = "2d4c6e8a-0b1d-4f3e-8a5c-7b9d1e3f5a7c";
const IMPORT = "5f7e9d1c-3b5a-4c2e-9f8d-6a4b2c0e8d1f";
const HOST = "flowersoverseas.com";

const data = vi.hoisted(() => ({ session: true, calls: [] as string[] }));

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined }),
}));

vi.mock("@/modules/admin", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/admin")>();
  const session = () =>
    Promise.resolve(
      data.session
        ? {
            userId: USER,
            displayName: "Founder Test",
            roles: ["admin" as const],
            timeZone: "Europe/Warsaw",
          }
        : null,
    );
  const record = (name: string, result: unknown) => () => {
    data.calls.push(name);
    return Promise.resolve(result);
  };
  return {
    ...actual,
    requirePermission: (
      permission: Parameters<typeof actual.requirePermission>[0],
    ) => actual.requirePermission(permission, { session }),
    adminRequestId: () => Promise.resolve("request-1"),
    uploadPhoto: record("uploadPhoto", { ok: true, assetId: IMPORT }),
    addImportPhoto: record("addImportPhoto", { ok: true, sku: "FO-BQ-001" }),
    createImportPreview: record("createImportPreview", { id: IMPORT }),
  };
});

vi.mock("@/modules/partners", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/partners")>();
  return {
    ...actual,
    partnerHead: (_actor: unknown, code: string) => {
      data.calls.push("partnerHead");
      return Promise.resolve({ id: PARTNER, code });
    },
  };
});

vi.mock("@/modules/partners/contracts", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/modules/partners/contracts")>();
  return {
    ...actual,
    uploadContract: () => {
      data.calls.push("uploadContract");
      return Promise.resolve({ ok: true, contractId: IMPORT, versionNo: 1 });
    },
  };
});

const media = await import("../../src/app/admin/api/media/route.ts");
const contracts =
  await import("../../src/app/admin/(signed-in)/partners/[code]/contracts/upload/route.ts");
const catalogueImport =
  await import("../../src/app/admin/api/catalogue/import/route.ts");
const importPhotos =
  await import("../../src/app/admin/api/catalogue/import/[id]/photos/route.ts");

function upload(origin: string | undefined): Request {
  const form = new FormData();
  form.set("docKind", "agreement");
  form.set("file", new Blob(["%PDF-1.7"], { type: "image/jpeg" }), "a.jpg");
  return new Request(`https://${HOST}/admin/api/upload`, {
    method: "POST",
    body: form,
    headers: origin === undefined ? { host: HOST } : { host: HOST, origin },
  });
}

const HANDLERS = [
  ["media", (request: Request) => media.POST(request)],
  [
    "partner contract",
    (request: Request) =>
      contracts.POST(request, {
        params: Promise.resolve({ code: "pl-waw-01" }),
      }),
  ],
  ["catalogue import", (request: Request) => catalogueImport.POST(request)],
  [
    "catalogue import photos",
    (request: Request) =>
      importPhotos.POST(request, { params: Promise.resolve({ id: IMPORT }) }),
  ],
] as const;

const digestOf = (error: unknown): string =>
  typeof error === "object" && error !== null && "digest" in error
    ? String((error as { digest: unknown }).digest)
    : `not a Next interrupt: ${String(error)}`;

async function outcome(fn: () => Promise<Response>): Promise<string> {
  try {
    return `status:${String((await fn()).status)}`;
  } catch (error) {
    return digestOf(error);
  }
}

beforeEach(() => {
  data.session = true;
  data.calls = [];
});

describe.each(HANDLERS)("the admin %s upload (SEC-5)", (_name, call) => {
  it("answers 403 to an Origin on a sibling subdomain, and nothing runs", async () => {
    expect(
      await outcome(() => call(upload("https://staging.flowersoverseas.com"))),
    ).toBe("status:403");
    expect(data.calls).toEqual([]);
  });

  it("answers 403 to a cross-site Origin, and nothing runs", async () => {
    expect(await outcome(() => call(upload("https://evil.example")))).toBe(
      "status:403",
    );
    expect(data.calls).toEqual([]);
  });

  it("lets the same host past the check", async () => {
    expect(await outcome(() => call(upload(`https://${HOST}`)))).not.toBe(
      "status:403",
    );
  });

  it("lets a post with no Origin past the check (the core's rule)", async () => {
    expect(await outcome(() => call(upload(undefined)))).not.toBe("status:403");
  });

  it("still asks for a session first: 401 without one, whatever the Origin", async () => {
    data.session = false;
    expect(await outcome(() => call(upload("https://evil.example")))).toBe(
      "NEXT_HTTP_ERROR_FALLBACK;401",
    );
    expect(data.calls).toEqual([]);
  });
});
