/**
 * Spec 042 AC-8, AC-9 (motion 14, the photo morph; TASK-634, sweep finding MORPH-1): the product
 * page's own `@view-transition` opt-in must still be on at its first rendering step.
 *
 * Chromium resolves an inbound cross-document view transition at the new document's `pagereveal`
 * and aborts it ("ViewTransition opt-in disabled") when the opt-in is off then. `armMorph()` runs
 * from `MotionIsland`'s effect; on a busy runner or a slow device the cached chunks hydrate before
 * the first frame, so the opt-in may only go off after the reveal: the next animation frame, since
 * the reveal comes before the animation frame callbacks in "update the rendering". The same holds
 * for `pageshow`, which on a first load fires with the `load` event and can precede the first frame.
 *
 *  - **Not before the first frame.** Armed (or shown) before the first frame, the opt-in keeps its
 *    server `media` until a frame runs, then goes off (red on the `morph.ts` that set `not all` at
 *    once, which is what lost the buyer's morph in CI runs 48546705755 and four more).
 *  - **A card click in that window wins.** The deferred off does not undo a card click's opt-in.
 *  - **AC-8 kept.** After the first frame the opt-in is off; a non-card click turns it off at
 *    once; `pageswap` skips Back/Forward and any navigation but the armed card's push.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { armMorph, MORPH_MEDIA } from "../../src/modules/ui/motion/morph.ts";

type Listener = (event: unknown) => void;

/** The server's `<style data-fo-morph>`: no `media` attribute, so it applies (`Gallery`). */
const SERVER_RULE = "@media x{@view-transition{navigation:auto}}";

let listeners: Map<string, Listener[]>;
let frames: (() => void)[];
let style: { media: string; textContent: string };

function fakeDocument(): Document {
  return {
    querySelector: () => style,
    head: { appendChild: (node: unknown) => node },
    createElement: () => ({ media: "", textContent: "" }),
    documentElement: { clientWidth: 1440 },
  } as unknown as Document;
}

function fire(type: string, event: unknown = {}): void {
  for (const listener of listeners.get(type) ?? []) listener(event);
}

/** Runs one rendering step's animation frame callbacks (the reveal has happened by then). */
function frame(): void {
  const due = frames;
  frames = [];
  for (const callback of due) callback();
}

function cardLink(href: string): HTMLAnchorElement {
  const box = {
    offsetWidth: 300,
    dataset: { foMediaAsset: "fo-bq-001-hero" },
    style: {
      cssText: "",
      viewTransitionName: "",
      setProperty: vi.fn(),
    },
    setAttribute: vi.fn(),
    removeAttribute: vi.fn(),
  };
  return {
    href,
    querySelectorAll: () => [box],
  } as unknown as HTMLAnchorElement;
}

function swap(navigationType: string, url: string): { skipped: boolean } {
  const seen = { skipped: false };
  fire("pageswap", {
    viewTransition: {
      skipTransition: () => {
        seen.skipped = true;
      },
    },
    activation: { navigationType, entry: { url } },
  });
  return seen;
}

beforeEach(() => {
  listeners = new Map();
  frames = [];
  style = { media: "", textContent: SERVER_RULE };
  vi.stubGlobal("addEventListener", (type: string, listener: Listener) => {
    listeners.set(type, [...(listeners.get(type) ?? []), listener]);
  });
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => {
    frames.push(callback);
    return frames.length;
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the product page's own opt-in survives until its first frame (MORPH-1)", () => {
  it("is still on when armed before the first frame, and off after it", () => {
    armMorph(fakeDocument());
    expect(style.media).toBe("");
    expect(style.textContent).toBe(SERVER_RULE);
    frame();
    expect(style.media).toBe("not all");
  });

  it("is still on when `pageshow` fires before the first frame, and off after it", () => {
    armMorph(fakeDocument());
    fire("pageshow");
    expect(style.media).toBe("");
    frame();
    expect(style.media).toBe("not all");
  });

  it("keeps a card click's opt-in when the deferred off runs after it", () => {
    const arm = armMorph(fakeDocument());
    arm(cardLink("https://example.test/en-gb/poland/product/amber-hour"));
    frame();
    expect(style.media).toBe(MORPH_MEDIA);
  });
});

describe("AC-8 is kept", () => {
  it("turns the opt-in off at once on a non-card click after a card click", () => {
    const arm = armMorph(fakeDocument());
    frame();
    arm(cardLink("https://example.test/a"));
    expect(style.media).toBe(MORPH_MEDIA);
    arm(null);
    expect(style.media).toBe("not all");
  });

  it("turns the opt-in off again when the page comes back from the back/forward cache", () => {
    const arm = armMorph(fakeDocument());
    frame();
    arm(cardLink("https://example.test/a"));
    fire("pageshow", { persisted: true });
    frame();
    expect(style.media).toBe("not all");
  });

  it("skips Back/Forward and every navigation but the armed card's push", () => {
    const href = "https://example.test/en-gb/poland/product/amber-hour";
    const arm = armMorph(fakeDocument());
    frame();
    expect(swap("traverse", href).skipped).toBe(true);
    expect(swap("push", href).skipped).toBe(true);
    arm(cardLink(href));
    expect(swap("traverse", href).skipped).toBe(true);
    expect(swap("push", "https://example.test/other").skipped).toBe(true);
    expect(swap("push", href).skipped).toBe(false);
  });
});
