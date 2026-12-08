/**
 * "Your emails" (spec 018 §14 A-founder-2026-10-25a S.4; AC-68; TASK-416): each added address
 * shows "Added {date}" from its link time, and an address linked before that time was recorded
 * shows no date line at all, never a made-up one.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { createTranslator } from "next-intl";

import { loadMessages } from "../../src/modules/i18n";
import { MESSAGE_NAMESPACES } from "../../src/modules/i18n/messages.ts";

vi.mock("next-intl/server", () => ({
  getTranslations: ({
    locale,
    namespace,
  }: {
    locale: string;
    namespace?: string;
  }) =>
    Promise.resolve(
      createTranslator({
        locale,
        messages: loadMessages(locale, MESSAGE_NAMESPACES),
        ...(namespace === undefined ? {} : { namespace }),
      } as Parameters<typeof createTranslator>[0]),
    ),
}));
// A plain renderer given a function action adds a client replay script; the stand-in is a URL.
vi.mock(
  "../../src/app/[locale]/(account)/account/details/email-actions.ts",
  () => ({
    addEmailAction: { bind: () => "/server-action-stand-in" },
    removeEmailAction: { bind: () => "/server-action-stand-in" },
    disconnectProviderAction: { bind: () => "/server-action-stand-in" },
  }),
);

const { EmailsSections } =
  await import("../../src/app/[locale]/(account)/account/details/EmailsSections.tsx");

const DATED = "11111111-1111-4111-8111-111111111111";
const UNDATED = "22222222-2222-4222-8222-222222222222";

async function rows(): Promise<string[]> {
  const page = renderToStaticMarkup(
    await EmailsSections({
      locale: "en",
      emails: {
        primary: "anna@example.test",
        added: [
          {
            customerId: DATED,
            email: "dated@example.test",
            linkedAt: new Date("2026-10-25T09:00:00.000Z"),
          },
          { customerId: UNDATED, email: "old@example.test", linkedAt: null },
        ],
        providers: [],
      },
      notice: undefined,
      disconnected: undefined,
    }),
  );
  return (
    page.match(/<div[^>]*data-fo-account-email="added".*?<\/form><\/div>/gsu) ??
    []
  );
}

describe('"Added {date}" on Your emails (AC-68)', () => {
  it("shows the link date under the dated address and no date line under the undated one", async () => {
    const [dated, undated] = await rows();
    expect(dated).toContain("dated@example.test");
    expect(dated).toContain(">Added 25 October 2026</span>");
    expect(undated).toContain("old@example.test");
    expect(undated).not.toContain("data-fo-account-email-added");
  });
});
