/**
 * The sign-in send limit is counted per surface (spec 012 AC-2; TASK-593, finding ADM-2): each
 * surface's request handler claims under `sign_in:{surface}`, so the public buyer form (or the
 * florist form) flooded with the owner's address never uses up the admin allowance. The database
 * half (five buyer requests, then the admin link still sends) is
 * `tests/integration/sign-in-send-scope.test.ts`.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const claims = vi.hoisted(
  () => [] as { email: string; scope: string | undefined }[],
);

vi.mock("../../src/lib/auth/send-limit.ts", async (importActual) => {
  const actual =
    await importActual<typeof import("../../src/lib/auth/send-limit.ts")>();
  return {
    ...actual,
    claimSend: (email: string, options: { scope?: string } = {}) => {
      claims.push({ email, scope: options.scope });
      // Refused: nothing past the claim runs, so no token, no mail, no database.
      return Promise.resolve(false);
    },
  };
});

const { createAdminAuth } = await import("../../src/lib/auth/admin.ts");
const { createBuyerAuth } = await import("../../src/lib/auth/buyer.ts");
const { createFloristAuth } = await import("../../src/lib/auth/florist.ts");
const { signInScope } = await import("../../src/lib/auth/send-limit.ts");
type AuthSurface = ReturnType<typeof createAdminAuth>;

const ORIGIN = "https://www.example.test";
const OWNER = "owner@example.test";

function form(path: string, email: string): Request {
  return new Request(`${ORIGIN}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      host: "www.example.test",
      origin: ORIGIN,
    },
    body: new URLSearchParams({ email }).toString(),
  });
}

function seams(tasks: Promise<void>[]) {
  return {
    defer: (task: () => Promise<void>) => {
      tasks.push(task());
    },
    secret: () => "unit-auth-secret-0123456789abcdef",
    siteOrigin: () => ORIGIN,
    allow: () => Promise.resolve(true),
    run: () => Promise.reject(new Error("no database in a unit test")),
  };
}

async function request(
  auth: AuthSurface,
  path: string,
  email: string,
  tasks: Promise<void>[],
): Promise<void> {
  await auth.requestSignIn(form(path, email));
  await Promise.all(tasks.splice(0));
}

describe("the sign-in send limit is counted per surface (AC-2, ADM-2)", () => {
  beforeEach(() => {
    claims.length = 0;
  });

  it("claims under sign_in:admin, sign_in:buyer and sign_in:florist", async () => {
    const tasks: Promise<void>[] = [];
    await request(
      createAdminAuth(seams(tasks)),
      "/admin/api/auth/request",
      OWNER,
      tasks,
    );
    await request(
      createBuyerAuth(seams(tasks)),
      "/api/auth/buyer/request",
      OWNER,
      tasks,
    );
    await request(
      createFloristAuth(seams(tasks)),
      "/florist/api/auth/request",
      OWNER,
      tasks,
    );
    expect(claims).toEqual([
      { email: OWNER, scope: "sign_in:admin" },
      { email: OWNER, scope: "sign_in:buyer" },
      { email: OWNER, scope: "sign_in:florist" },
    ]);
  });

  it("claims a case and whitespace variant under the same normalised address", async () => {
    const tasks: Promise<void>[] = [];
    await request(
      createBuyerAuth(seams(tasks)),
      "/api/auth/buyer/request",
      `  ${OWNER.toUpperCase()} `,
      tasks,
    );
    expect(claims).toEqual([{ email: OWNER, scope: "sign_in:buyer" }]);
  });

  it("prefixes the scope, so no surface shares another purpose's counter", () => {
    expect(signInScope("track")).toBe("sign_in:track");
  });
});
