/**
 * The product page's one island in a browser, and the v2 error letter (spec 004 §14 A21 clauses 3
 * and 5; spec 009 AC-14 / T-14, the network half; TASK-179).
 *
 *  - Typing into the card field mirrors the words into the printed-card preview, in four locales.
 *  - **The message goes nowhere while it is typed:** no request is made whose URL or body carries
 *    it and the page's URL does not change. The field is named `cardMessage` and belongs to the
 *    buy form, so only a press of a buy control posts it (spec 009 §14 A-orchestrator-2026-12-10d,
 *    AC-39; `tests/e2e/pdp-card-carried.spec.ts`; TASK-627).
 *  - The preview's line is set in Caveat, and only after the buyer types does the visible line
 *    change from the sample; one preview is visible at a time.
 *  - The 404 is the letter (the TASK-170 document, restyled), with its one `<h1>`.
 *
 * The unit halves — the island's import graph, the byte-free static checks — are
 * `tests/unit/product-card-preview.test.tsx`. The card's own font swap moving nothing (TASK-642) is the second block.
 * The third block is Caveat waiting for the buyer (TASK-650): a phone's first paint fetches no
 * Caveat file, and scrolling the card into view brings it in.
 */
import { type Page, expect, test } from "@playwright/test";

const POLAND_PDPS = [
  "/en/poland/product/amber-hour",
  "/en-gb/poland/product/amber-hour",
  "/de/polen/produkt/amber-hour",
  "/pl/polska/produkt/amber-hour",
] as const;

/** Latin-Ext on purpose: the Polish letters A21 clause 3's Latin-Ext subset exists for. */
const MESSAGE = "Kochana Mamo, ąćęłńóśźż — wszystkiego najlepszego";

for (const url of POLAND_PDPS) {
  test(`${url}: the typed card message reaches the preview and nothing else`, async ({
    page,
  }) => {
    await page.goto(url);
    const field = page.locator("#pdp-card-message");
    await expect(field).toBeVisible();
    expect(await field.getAttribute("name")).toBe("cardMessage");
    // In the buy form, which never submits by GET (spec 009 AC-39).
    expect(
      await field.evaluate(
        (node) => (node as HTMLTextAreaElement).form?.method ?? null,
      ),
    ).toBe("post");

    // One card: the sample sentence and the words line, which is empty until the buyer types.
    const words = page.locator("[data-fo-card-text]");
    const sampleLine = page.locator("[data-fo-card-sample]");
    await expect(words).toHaveCount(1);
    await expect(sampleLine).toHaveCount(1);
    const sample = (await sampleLine.textContent()) ?? "";
    expect(sample.length).toBeGreaterThan(0);
    await expect(words).toHaveText("");
    // Hydrated: the island's first effect marks the sample shown.
    await expect(sampleLine).toHaveAttribute("aria-hidden", "false");

    const requests: { url: string; body: string; type: string }[] = [];
    page.on("request", (request) => {
      requests.push({
        url: request.url(),
        body: request.postData() ?? "",
        type: request.resourceType(),
      });
    });
    const before = page.url();

    await field.fill(MESSAGE);
    await expect(words).toHaveText(MESSAGE);
    await expect(sampleLine).toHaveAttribute("aria-hidden", "true");
    // The counter counts what `maxLength` limits.
    await expect(page.locator("#pdp-card-message-count")).toContainText(
      String(MESSAGE.length),
    );

    // Clearing the field puts the sample back.
    await field.fill("");
    await expect(words).toHaveText("");
    await expect(sampleLine).toHaveAttribute("aria-hidden", "false");
    await expect(sampleLine).toHaveText(sample);
    await field.fill(MESSAGE);

    expect(page.url()).toBe(before);
    const encoded = encodeURIComponent(MESSAGE);
    for (const request of requests) {
      expect(request.url).not.toContain(encoded);
      expect(request.url).not.toContain("Kochana");
      expect(request.body).not.toContain("Kochana");
      // Typing may pull the hand face or a lazy image into view; it never calls a script API.
      expect(
        ["fetch", "xhr", "websocket", "eventsource"],
        request.url,
      ).not.toContain(request.type);
    }

    // The words resolve to the Caveat faces `next/font/local` names after the exports
    // (`handFontExt`, `handFont`), not to the `"Caveat"` fallback name a missing variable leaves,
    // and the face this message needs is actually loaded (spec 042 §13 Q4 (a)).
    const face = await words.evaluate(async (node) => {
      await document.fonts.ready;
      return {
        family: getComputedStyle(node).fontFamily,
        loaded: [...document.fonts]
          .filter((font) => /^"?handFont/u.test(font.family))
          .map((font) => font.status),
      };
    });
    expect(face.family).toMatch(/^"?handFontExt"?, "?handFont"?,/u);
    expect(face.loaded).toContain("loaded");
  });
}

/**
 * The card preview's own font swap moves nothing (spec 004 §14 A21 clause 3; TASK-642, finding
 * DE-1). Caveat is never preloaded, so the sample is laid out in a fallback face first; in German
 * and Polish it broke into a different number of lines than Caveat does, and the swap moved the
 * buy form's lower controls (CLS about 0.0002). The sample is a fixed four-line box now. Both e2e
 * projects run it (1280 and the 412 px phone).
 *
 * **The test makes the swap happen, in view** (TASK-652, finding FLAKE-1). It holds both Caveat
 * files at the network until the page has settled with the sample drawn in its fallback face:
 * hydrated, the card scrolled into view, every other web face loaded and painted. Then it lets
 * Caveat in, and no layout shift from that moment on may have a source inside the buy form.
 * Before TASK-652 the test counted from the first paint with the card below the fold at both
 * widths, so it could not see the card's swap at all; what it did count was the date row's own
 * Fraunces swap (a chip's date re-breaking from the metric-matched fallback into Fraunces, on the
 * days the row shows such a date), a second subject that `tests/support/layout-shift.ts` keeps
 * apart. Every shift is recorded with what moved, so a red run names it.
 *
 * Since TASK-650 Caveat also waits for the buyer: the island lets it in only when the card nears the
 * viewport (or the field takes focus), so on the phone the scroll below is what asks for the file.
 * The swap it then makes in view is the one this test holds and counts, at both widths.
 */
const HAND_FACE_FILE = /\/caveat_500_latin(?:_ext)?[^/]*\.woff2(?:\?.*)?$/u;

/** Each layout shift with its sources, from the first paint on. */
async function recordShiftSources(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const store = window as unknown as {
      __foCardShifts: {
        value: number;
        at: number;
        sources: { node: Node | null; from: string; to: string }[];
      }[];
    };
    store.__foCardShifts = [];
    const box = (rect: DOMRectReadOnly): string =>
      `${rect.x.toFixed(1)},${rect.y.toFixed(1)} ${rect.width.toFixed(1)}x${rect.height.toFixed(1)}`;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & {
          value: number;
          hadRecentInput: boolean;
          sources?: readonly {
            node: Node | null;
            previousRect: DOMRectReadOnly;
            currentRect: DOMRectReadOnly;
          }[];
        };
        if (shift.hadRecentInput) continue;
        store.__foCardShifts.push({
          value: shift.value,
          at: shift.startTime,
          sources: (shift.sources ?? []).map((source) => ({
            node: source.node,
            from: box(source.previousRect),
            to: box(source.currentRect),
          })),
        });
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
}

/**
 * The shifts recorded from entry `since` on that have a source inside `inside`: their sum, and
 * each one's sources described (element, `data-fo-*` names, text, before and after).
 */
async function shiftsSince(
  page: Page,
  since: number,
  inside: string,
): Promise<{ total: number; described: string[] }> {
  return page.evaluate(
    ({ from, region }) => {
      const store = window as unknown as {
        __foCardShifts?: {
          value: number;
          at: number;
          sources: { node: Node | null; from: string; to: string }[];
        }[];
      };
      const element = (node: Node | null): Element | null =>
        node === null
          ? null
          : node.nodeType === Node.ELEMENT_NODE
            ? (node as Element)
            : node.parentElement;
      const name = (node: Node | null): string => {
        const own = element(node);
        if (own === null) return "(gone)";
        const marks = [...own.attributes]
          .filter((attribute) => attribute.name.startsWith("data-fo"))
          .map((attribute) => `[${attribute.name}]`)
          .join("");
        const text = (node?.textContent ?? "").trim().slice(0, 40);
        return `${own.tagName.toLowerCase()}${marks} "${text}"`;
      };
      const entries = (store.__foCardShifts ?? [])
        .slice(from)
        .filter((entry) =>
          entry.sources.some(
            (source) => element(source.node)?.closest(region) != null,
          ),
        );
      return {
        total: entries.reduce((sum, entry) => sum + entry.value, 0),
        described: entries.map(
          (entry) =>
            `${entry.value} at ${Math.round(entry.at)} ms: ${entry.sources
              .map(
                (source) =>
                  `${name(source.node)} ${source.from} -> ${source.to}`,
              )
              .join("; ")}`,
        ),
      };
    },
    { from: since, region: inside },
  );
}

for (const url of POLAND_PDPS) {
  test(`${url}: Caveat swapping into the sample moves nothing in the buy form`, async ({
    page,
  }) => {
    await recordShiftSources(page);
    let letCaveatIn = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      letCaveatIn = resolve;
    });
    const caveatAsked: string[] = [];
    await page.route(HAND_FACE_FILE, async (route) => {
      caveatAsked.push(route.request().url());
      await held;
      await route.continue();
    });

    // The load event waits for the held face, so the page counts as there at DOMContentLoaded.
    await page.goto(url, { waitUntil: "domcontentloaded" });
    const sample = page.locator("[data-fo-card-sample]");
    // Hydrated: the island's first effect marks the sample shown.
    await expect(sample).toHaveAttribute("aria-hidden", "false");
    await sample.scrollIntoViewIfNeeded();
    // The sample asked for Caveat and is drawn in its fallback face while the file is held.
    await expect.poll(() => caveatAsked.length).toBeGreaterThan(0);

    // Everything else settles first: every other face that is loading has loaded, and the page has
    // painted since. The shifts so far (the first paint's, the date row's Fraunces swap) are
    // another subject's; the count marks where Caveat's begin.
    const before = await sample.evaluate(async (node) => {
      const frame = (): Promise<void> =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      for (;;) {
        const loading = [...document.fonts].filter(
          (font) =>
            font.status === "loading" && !/^"?handFont/u.test(font.family),
        );
        if (loading.length === 0) break;
        await Promise.allSettled(loading.map((font) => font.loaded));
        await frame();
      }
      await frame();
      await frame();
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 300);
      });
      const rect = node.getBoundingClientRect();
      return {
        shifts: (window as unknown as { __foCardShifts: unknown[] })
          .__foCardShifts.length,
        handFaces: [...document.fonts]
          .filter((font) => /^"?handFont/u.test(font.family))
          .map((font) => font.status),
        inView: rect.top >= 0 && rect.bottom <= window.innerHeight,
      };
    });
    expect(before.handFaces, "Caveat is still held").not.toContain("loaded");
    expect(before.inView, "the sample is in view when Caveat swaps in").toBe(
      true,
    );

    letCaveatIn();
    const box = await sample.evaluate(async (node) => {
      const style = getComputedStyle(node);
      await document.fonts.load(
        `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`,
        node.textContent ?? "",
      );
      await document.fonts.ready;
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 500);
      });
      return {
        loaded: [...document.fonts]
          .filter((font) => /^"?handFont/u.test(font.family))
          .map((font) => font.status),
        height: node.getBoundingClientRect().height,
        clipped: node.scrollHeight > node.clientHeight + 1,
      };
    });
    expect(box.loaded).toContain("loaded");
    const moved = await shiftsSince(
      page,
      before.shifts,
      "[data-fo-pdp-buy] form",
    );
    expect(moved.total, moved.described.join("\n")).toBe(0);
    expect(box.height).toBe(110);
    expect(box.clipped, "the sample fits its four lines in Caveat").toBe(false);
  });
}

/**
 * Spec 042 AC-10 / T-10 (the browser half; TASK-308): motion 15's hand-over. The words line reads
 * exactly the typed string; the first input crossfades the sample out and the words in over
 * `--duration-base` (0.2 s), opacity only; clearing gives the sample back; typing makes no request.
 * Under reduced motion the swap is instant (AC-4). Red with the swap at `--duration-slow` (0.32 s)
 * and with the sample left in place after typing.
 */
const PDP = "/en-gb/poland/product/amber-hour";

/** The two lines' computed opacity and transition, once any transition has finished. */
async function lines(page: import("@playwright/test").Page) {
  await page.waitForFunction(() =>
    (
      document.querySelector("[data-fo-card-preview]")?.getAnimations({
        subtree: true,
      }) ?? []
    ).every((animation) => animation.playState !== "running"),
  );
  return page.evaluate(() => {
    const read = (selector: string) => {
      const node = document.querySelector(selector);
      if (node === null) throw new Error(`${selector} is missing`);
      const style = getComputedStyle(node);
      return {
        text: node.textContent,
        opacity: style.opacity,
        property: style.transitionProperty,
        duration: style.transitionDuration,
        easing: style.transitionTimingFunction,
      };
    };
    return {
      words: read("[data-fo-card-text]"),
      sample: read("[data-fo-card-sample]"),
    };
  });
}

test.describe("spec 042 AC-10: the card preview fills in as the buyer writes", () => {
  test("the first words crossfade in over 0.2 s, read exactly as typed, and clearing gives the sample back", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto(PDP);
    const field = page.locator("#pdp-card-message");
    // Hydrated: the island's first effect marks the sample shown.
    await expect(page.locator("[data-fo-card-sample]")).toHaveAttribute(
      "aria-hidden",
      "false",
    );
    const rest = await lines(page);
    expect(rest.words).toMatchObject({ text: "", opacity: "0" });
    expect(rest.sample.opacity).toBe("1");
    const sample = rest.sample.text;

    // Typing may scroll a lazy image or the card's face into view; it never calls a script API
    // and never carries the words.
    const requests: string[] = [];
    page.on("request", (request) => {
      if (
        ["fetch", "xhr", "websocket", "eventsource"].includes(
          request.resourceType(),
        ) ||
        `${request.url()} ${request.postData() ?? ""}`.includes("birthday")
      ) {
        requests.push(request.url());
      }
    });

    // The first character starts the crossfade: both lines move on `opacity` at 0.2 s.
    await field.pressSequentially("H");
    await page.waitForFunction(
      () =>
        (document
          .querySelector("[data-fo-card-preview]")
          ?.getAnimations({ subtree: true }).length ?? 0) > 0,
    );
    const fading = await page.evaluate(() =>
      (
        document
          .querySelector("[data-fo-card-preview]")
          ?.getAnimations({ subtree: true }) ?? []
      ).map((animation) => ({
        property:
          animation instanceof CSSTransition
            ? animation.transitionProperty
            : "not a transition",
        duration: animation.effect?.getTiming().duration,
      })),
    );
    expect(fading).toEqual([
      { property: "opacity", duration: 200 },
      { property: "opacity", duration: 200 },
    ]);

    await field.pressSequentially("appy birthday, Ola");
    const typed = await lines(page);
    expect(typed.words).toEqual({
      text: "Happy birthday, Ola",
      opacity: "1",
      property: "opacity",
      duration: "0.2s",
      easing: "cubic-bezier(0.2, 0, 0.13, 1)",
    });
    expect(typed.sample).toMatchObject({ text: sample, opacity: "0" });
    await expect(page.locator("[data-fo-card-sample]")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    // Later keystrokes change only text: nothing was animating once the first fade ended.

    await field.fill("");
    const cleared = await lines(page);
    expect(cleared.words).toMatchObject({ text: "", opacity: "0" });
    expect(cleared.sample).toMatchObject({ text: sample, opacity: "1" });

    expect(requests, "typing makes no request").toEqual([]);
    // The printed label is the card's caption.
    await expect(page.locator("[data-fo-card-preview] figcaption")).toHaveText(
      "Printed on our card · included",
    );
  });

  test("under reduced motion the swap is instant (AC-4)", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(PDP);
    await expect(page.locator("[data-fo-card-sample]")).toHaveAttribute(
      "aria-hidden",
      "false",
    );
    await page.locator("#pdp-card-message").pressSequentially("H");
    await expect(page.locator("[data-fo-card-text]")).toHaveText("H");
    // Nothing moves: the base layer's reduced-motion rule leaves at most a 0.01 ms transition,
    // and L7 allows opacity alone at 120 ms or less.
    const running = await page.evaluate(() =>
      (
        document
          .querySelector("[data-fo-card-preview]")
          ?.getAnimations({ subtree: true }) ?? []
      ).map((animation) => ({
        property:
          animation instanceof CSSTransition
            ? animation.transitionProperty
            : "not a transition",
        duration: Number(animation.effect?.getTiming().duration ?? 0),
      })),
    );
    for (const animation of running) {
      expect(animation.property).toBe("opacity");
      expect(animation.duration).toBeLessThanOrEqual(120);
    }
    const typed = await lines(page);
    expect(typed.words).toMatchObject({ text: "H", opacity: "1" });
    expect(typed.sample.opacity).toBe("0");
    for (const line of [typed.words, typed.sample]) {
      expect(Number.parseFloat(line.duration)).toBeLessThanOrEqual(0.12);
    }
  });

  test("on /ar-XB the card and the field render with no sideways scroll (AC-5)", async ({
    page,
  }) => {
    const response = await page.goto("/ar-XB/poland/product/amber-hour");
    // Served wherever the suites run (the a11y suite audits the same URL).
    expect(response?.status()).toBe(200);
    await expect(page.locator("[data-fo-card-sample]")).toHaveAttribute(
      "aria-hidden",
      "false",
    );
    await page.locator("#pdp-card-message").fill("عيد ميلاد سعيد، Ola");
    await expect(page.locator("[data-fo-card-text]")).toHaveText(
      "عيد ميلاد سعيد، Ola",
    );
    const widths = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(widths.scroll).toBe(widths.client);
  });
});

test("the 404 is the v2 letter, with its one heading and a way home", async ({
  page,
}) => {
  const response = await page.goto("/en/no-such-page-at-all");
  expect(response?.status()).toBe(404);
  const letter = page.locator("[data-fo-notice-letter]");
  await expect(letter).toHaveCount(1);
  await expect(letter.locator("h1")).toHaveCount(1);
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(letter.locator('a[href="/en"]')).toHaveCount(1);
});

/**
 * Caveat waits for the buyer (TASK-650, finding LH-4; `docs/decisions/2026-12-11-product-lcp-fonts-
 * photo.md`). Lighthouse's phone is 412 × 823, and there the card starts about 1,050 px down, past
 * the island's 100 px lead: the first paint, the load and the island's hydration fetch no Caveat
 * file and the sample is set in the local fallback, so the product page's LCP does not wait on a
 * 21 KB face nobody sees yet. Scrolling the card into view lets Caveat in, and the sample then
 * resolves to the Caveat faces. That swap moving nothing is the block above. Red before TASK-650:
 * the sample was laid out in Caveat at the first paint, so the file was fetched with the page.
 */
for (const url of POLAND_PDPS) {
  test(`${url}: on Lighthouse's phone the first paint fetches no Caveat, and the card in view does`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 412, height: 823 });
    const caveatAsked: string[] = [];
    page.on("request", (request) => {
      if (HAND_FACE_FILE.test(request.url())) caveatAsked.push(request.url());
    });
    await page.goto(url, { waitUntil: "load" });
    const sample = page.locator("[data-fo-card-sample]");
    // Hydrated: the island's first effect marks the sample shown, and its observer is watching.
    await expect(sample).toHaveAttribute("aria-hidden", "false");
    const first = await sample.evaluate(async (node) => {
      const frame = (): Promise<void> =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      await frame();
      await frame();
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 500);
      });
      await document.fonts.ready;
      return {
        top: node.getBoundingClientRect().top,
        family: getComputedStyle(node).fontFamily,
        waiting: node.closest("[data-fo-hand-wait]") !== null,
      };
    });
    // The subject holds: the card is beyond the first screen and its lead.
    expect(
      first.top,
      "the sample starts below the phone's first screen",
    ).toBeGreaterThan(823 + 100);
    expect(first.waiting, "the card still waits for Caveat").toBe(true);
    expect(first.family).not.toMatch(/handFont/u);
    expect(
      caveatAsked,
      "no Caveat file before the buyer nears the card",
    ).toEqual([]);

    await sample.scrollIntoViewIfNeeded();
    await expect.poll(() => caveatAsked.length).toBeGreaterThan(0);
    const after = await sample.evaluate(async (node) => {
      await document.fonts.ready;
      return {
        family: getComputedStyle(node).fontFamily,
        waiting: node.closest("[data-fo-hand-wait]") !== null,
        height: node.getBoundingClientRect().height,
      };
    });
    expect(after.waiting).toBe(false);
    expect(after.family).toMatch(/^"?handFontExt"?, "?handFont"?,/u);
    // The sample's box is the same four lines either way (TASK-642).
    expect(after.height).toBe(110);
  });
}
