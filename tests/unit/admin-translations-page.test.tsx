/**
 * `/admin/translations` against its boards (`docs/design/wireframes/admin-translations-*.dc.html`,
 * "Implementation differs" 1, 2, 3 and 6; spec 012b §5.3, AC-33; TASK-303):
 *
 *  - every text box is a keyboard stop: `tabindex="0"`, `role="region"` and a label naming the
 *    column and the key, so a long page text scrolls by keyboard (axe `scrollable-region-focusable`);
 *  - the key is printed once, as the card's `h3`, and the location line keeps the file path;
 *  - "Imported, not re-read" is a warn chip, "Machine draft" the plain chip beside the status.
 *
 * The data layer is replaced (no database in the unit project); `tests/unit/translation-queue.test.ts`
 * and `tests/integration/translations-queue.test.ts` prove the queue itself.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";

import type { TranslationQueueView } from "../../src/modules/admin/translations.ts";
import type { QueueItem } from "../../src/modules/i18n/translation-queue.ts";
import { renderServerMarkup } from "./support/render-server.ts";

const data = vi.hoisted(() => ({
  items: [] as QueueItem[],
}));

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined }),
}));

const SESSION = {
  userId: "11111111-1111-4111-8111-111111111111",
  displayName: "Founder Test",
  roles: ["admin"],
  timeZone: "Europe/Warsaw",
};

vi.mock("@/modules/admin", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/admin")>();
  return {
    ...actual,
    requireAdminPage: () => Promise.resolve(SESSION),
    adminRequestId: () => Promise.resolve("request-1"),
    translationQueue: (): Promise<TranslationQueueView> =>
      Promise.resolve({
        granted: ["de"],
        locale: "de",
        mayDecide: true,
        kind: "message",
        status: undefined,
        counts: {
          message: {
            unreviewed: 1,
            stale: 0,
            changes_requested: 0,
            imported: 1,
          },
          corridor_file: {
            unreviewed: 0,
            stale: 0,
            changes_requested: 0,
            imported: 0,
          },
          info_page_file: {
            unreviewed: 0,
            stale: 0,
            changes_requested: 0,
            imported: 0,
          },
        },
        items: data.items,
        matching: data.items.length,
        page: 1,
        pages: 1,
      }),
  };
});

const MACHINE: QueueItem = {
  kind: "message",
  ref: "delivery.reason.fullyBooked",
  locale: "de",
  text: "Ausgebucht",
  sourceText: "Fully booked",
  machine: true,
  status: "unreviewed",
  valueHash: "a".repeat(64),
};

const IMPORTED: QueueItem = {
  kind: "message",
  ref: "floristInbox.paused.notice",
  locale: "de",
  text: "Ihr Geschäft ist pausiert.",
  sourceText: "Your shop is paused.",
  machine: false,
  status: "imported",
  valueHash: "b".repeat(64),
};

async function render(items: QueueItem[]): Promise<string> {
  data.items = items;
  const { default: Page } =
    await import("../../src/app/admin/(signed-in)/translations/page.tsx");
  return renderServerMarkup(
    await Page({ searchParams: Promise.resolve({ locale: "de" }) }),
  );
}

// The page's module graph is large; load it once, outside any one test's time.
beforeAll(async () => {
  await import("../../src/app/admin/(signed-in)/translations/page.tsx");
}, 60_000);

/** Every `<pre …>` opening tag of `html`. */
function textBoxes(html: string): string[] {
  return html.match(/<pre\b[^>]*>/gu) ?? [];
}

/** The `<li>` of the card whose heading is `ref`. */
function card(html: string, ref: string): string {
  const cards = html.match(/<li>[\s\S]*?<\/li>/gu) ?? [];
  return cards.find((one) => one.includes(`>${ref}</h3>`)) ?? "";
}

/** The class list of the chip whose words are `label`. */
function chipClass(html: string, label: string): string {
  return (
    new RegExp(`<span class="([^"]*)">${label}</span>`, "u").exec(html)?.[1] ??
    ""
  );
}

describe("/admin/translations, the boards' text boxes", () => {
  it("makes every text box a labelled keyboard stop naming its column and key", async () => {
    const boxes = textBoxes(await render([MACHINE]));
    expect(boxes).toHaveLength(2);
    const [source, draft] = boxes;
    for (const box of boxes) {
      expect(box).toContain('tabindex="0"');
      expect(box).toContain('role="region"');
    }
    expect(source).toContain(
      'aria-label="English source, delivery.reason.fullyBooked"',
    );
    expect(draft).toContain(
      'aria-label="German text, delivery.reason.fullyBooked"',
    );
  });
});

describe("/admin/translations, the boards' cards", () => {
  it("prints the key once, as the card's heading, above the file path", async () => {
    const html = await render([MACHINE]);
    const one = card(html, MACHINE.ref);
    expect(one).toMatch(
      /<h3 class="[^"]*">delivery\.reason\.fullyBooked<\/h3>/u,
    );
    // As visible text the key appears once: no code chip, not in the location line.
    expect(one.split(`>${MACHINE.ref}<`)).toHaveLength(2);
    expect(one).toContain(
      "messages/de.json. Read-only: change it in a pull request.",
    );
    expect(one).not.toContain(`Key ${MACHINE.ref}`);
  });

  it("draws Imported, not re-read in the warn tone and Machine draft in the plain tone", async () => {
    const html = await render([MACHINE, IMPORTED]);
    expect(chipClass(html, "Imported, not re-read")).toContain("bg-butter");
    expect(chipClass(html, "Unreviewed")).toContain("bg-butter");
    expect(chipClass(html, "Machine draft")).toContain("bg-paper-3");
  });
});
