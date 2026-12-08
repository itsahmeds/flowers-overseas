/**
 * The header panels' hover and dismissal (spec 004 §14 A-founder-2026-10-24a item 5, AC-101; T-107
 * unit half; TASK-384): `armMegaMenu()` in `src/modules/ui/layout/mega-hover.ts`.
 *
 * The node test environment has no DOM, so the document is a small fake with exactly the API the
 * module uses (the `remembered-country.test.ts` precedent), and the timers are Vitest's. The
 * browser half (pointer and keyboard timings at 1440, occlusion, axe with a panel open) is T-107's
 * e2e, owed to the later test pass.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  HOVER_CLOSE_MS,
  HOVER_OPEN_MS,
  OPEN_PANEL,
  armMegaMenu,
} from "../../src/modules/ui/layout/mega-hover.ts";

class FakeNode {
  readonly attributes = new Map<string, string>();
  readonly children: FakeNode[] = [];
  parentElement: FakeNode | null = null;
  open = false;
  focused = false;
  readonly tag: string;
  constructor(
    tag: string,
    attributes: Record<string, string> = {},
    children: FakeNode[] = [],
  ) {
    this.tag = tag;
    for (const [name, value] of Object.entries(attributes)) {
      this.attributes.set(name, value);
    }
    for (const child of children) {
      child.parentElement = this;
      this.children.push(child);
    }
  }
  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  contains(other: FakeNode | null): boolean {
    for (let node = other; node; node = node.parentElement) {
      if (node === this) return true;
    }
    return false;
  }
  /** The selector shapes the module asks, and nothing else. */
  matches(selector: string): boolean {
    if (selector === OPEN_PANEL) {
      return this.attributes.get("name") === "fo-mega" && this.open;
    }
    if (selector === "details[data-fo-mega]") {
      return this.tag === "details" && this.hasAttribute("data-fo-mega");
    }
    if (selector === "details[data-fo-mega]>summary") {
      return (
        this.tag === "summary" &&
        this.parentElement?.matches("details[data-fo-mega]") === true
      );
    }
    if (selector === "[data-fo-menu]") return this.hasAttribute("data-fo-menu");
    if (selector === "summary") return this.tag === "summary";
    throw new Error(`fake: ${selector}`);
  }
  closest(selector: string): FakeNode | null {
    if (this.matches(selector)) return this;
    return this.parentElement?.closest(selector) ?? null;
  }
  descendants(): FakeNode[] {
    return this.children.flatMap((child) => [child, ...child.descendants()]);
  }
  querySelector(selector: string): FakeNode | null {
    return this.descendants().find((node) => node.matches(selector)) ?? null;
  }
  focus(): void {
    this.focused = true;
  }
}

type Handler = (event: Record<string, unknown>) => void;

function page() {
  const panel = (id: string) =>
    new FakeNode("details", { name: "fo-mega", "data-fo-mega": id }, [
      new FakeNode("summary"),
      new FakeNode("div", {}, [new FakeNode("a")]),
    ]);
  const flowers = panel("flowers");
  const occasions = panel("occasions");
  const selector = new FakeNode(
    "details",
    { name: "fo-mega", "data-fo-selector": "bar" },
    [
      new FakeNode("summary"),
      new FakeNode("form", {}, [new FakeNode("input")]),
    ],
  );
  const sheetSelector = new FakeNode(
    "details",
    { name: "fo-mega", "data-fo-selector": "sheet" },
    [new FakeNode("summary")],
  );
  const menu = new FakeNode("details", { "data-fo-menu": "" }, [sheetSelector]);
  const body = new FakeNode("main", {}, [new FakeNode("p")]);
  const root = new FakeNode("html", {}, [
    flowers,
    occasions,
    selector,
    menu,
    body,
  ]);
  const handlers = new Map<string, Handler>();
  const d = {
    addEventListener: (type: string, handler: Handler) =>
      handlers.set(type, handler),
    querySelectorAll: (selector: string) =>
      root.descendants().filter((node) => node.matches(selector)),
  } as unknown as Document;
  armMegaMenu(d);
  const fire = (type: string, event: Record<string, unknown>) => {
    const prevent = vi.fn();
    handlers.get(type)?.({ ...event, preventDefault: prevent });
    return prevent;
  };
  const hover = (target: FakeNode, pointerType = "mouse") =>
    fire("pointerover", { target, pointerType });
  return {
    flowers,
    occasions,
    selector,
    sheetSelector,
    menu,
    body,
    fire,
    hover,
  };
}

const summaryOf = (details: FakeNode): FakeNode =>
  details.querySelector("summary") as FakeNode;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("hover intent (AC-101)", () => {
  it("opens a panel after the intent delay and not before", () => {
    const { flowers, hover } = page();
    hover(summaryOf(flowers));
    vi.advanceTimersByTime(HOVER_OPEN_MS - 1);
    expect(flowers.open).toBe(false);
    vi.advanceTimersByTime(1);
    expect(flowers.open).toBe(true);
    expect(HOVER_OPEN_MS).toBeLessThan(200);
  });

  it("closes the others when it opens one", () => {
    const { flowers, occasions, selector, hover } = page();
    flowers.open = true;
    selector.open = true;
    hover(summaryOf(occasions));
    vi.advanceTimersByTime(HOVER_OPEN_MS);
    expect([flowers.open, occasions.open, selector.open]).toStrictEqual([
      false,
      true,
      false,
    ]);
  });

  it("keeps it open while the pointer moves into its panel, closes it after the grace on leaving", () => {
    const { flowers, body, hover } = page();
    hover(summaryOf(flowers));
    vi.advanceTimersByTime(HOVER_OPEN_MS);
    // Across the gap under the summary and into the panel: no close.
    hover(body);
    vi.advanceTimersByTime(HOVER_CLOSE_MS - 1);
    hover(flowers.children[1]?.children[0] as FakeNode);
    vi.advanceTimersByTime(HOVER_CLOSE_MS);
    expect(flowers.open).toBe(true);
    // Leaving for good closes it, within AC-101's 500 ms.
    hover(body);
    vi.advanceTimersByTime(HOVER_CLOSE_MS - 1);
    expect(flowers.open).toBe(true);
    vi.advanceTimersByTime(1);
    expect(flowers.open).toBe(false);
    expect(HOVER_CLOSE_MS).toBeLessThan(500);
  });

  it("never opens for touch or a pen, nor the selector", () => {
    const { flowers, selector, hover } = page();
    hover(summaryOf(flowers), "touch");
    hover(summaryOf(flowers), "pen");
    hover(summaryOf(selector));
    vi.advanceTimersByTime(HOVER_OPEN_MS * 4);
    expect([flowers.open, selector.open]).toStrictEqual([false, false]);
  });

  it("a click on the summary of a panel the hover opened keeps it open, once", () => {
    const { flowers, hover, fire } = page();
    hover(summaryOf(flowers));
    vi.advanceTimersByTime(HOVER_OPEN_MS);
    expect(
      fire("click", { target: summaryOf(flowers) }),
    ).toHaveBeenCalledOnce();
    expect(flowers.open).toBe(true);
    // The next click toggles natively (nothing prevented).
    expect(
      fire("click", { target: summaryOf(flowers) }),
    ).not.toHaveBeenCalled();
  });
});

describe("dismissal (AC-101)", () => {
  it("Esc closes an open panel and focuses its summary", () => {
    const { selector, fire } = page();
    selector.open = true;
    fire("keydown", { key: "Escape" });
    expect(selector.open).toBe(false);
    expect(summaryOf(selector).focused).toBe(true);
  });

  it("Esc leaves a panel inside the phone Menu to the Menu's own Esc", () => {
    const { sheetSelector, fire } = page();
    sheetSelector.open = true;
    fire("keydown", { key: "Escape" });
    expect(sheetSelector.open).toBe(true);
  });

  it("other keys close nothing", () => {
    const { flowers, fire } = page();
    flowers.open = true;
    fire("keydown", { key: "Enter" });
    expect(flowers.open).toBe(true);
  });

  it("a click outside closes it; a click inside keeps it", () => {
    const { selector, body, fire } = page();
    selector.open = true;
    fire("click", { target: selector.children[1]?.children[0] });
    expect(selector.open).toBe(true);
    fire("click", { target: body.children[0] });
    expect(selector.open).toBe(false);
  });

  it("focus moving out closes it; focus moving within it, or to nowhere, keeps it", () => {
    const { flowers, occasions, fire } = page();
    flowers.open = true;
    const link = flowers.children[1]?.children[0];
    fire("focusout", { target: summaryOf(flowers), relatedTarget: link });
    expect(flowers.open).toBe(true);
    fire("focusout", { target: link, relatedTarget: null });
    expect(flowers.open).toBe(true);
    fire("focusout", { target: link, relatedTarget: summaryOf(occasions) });
    expect(flowers.open).toBe(false);
  });
});
