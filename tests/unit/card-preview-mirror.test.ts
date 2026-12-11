/**
 * The card preview's two islands, driven without a browser (spec 042 §5.3.2; AC-10 and AC-11's unit
 * halves, T-10 and T-11; TASK-308). The browser halves are `tests/e2e/product-card-preview.spec.ts`
 * (the product page) and `tests/e2e/checkout-ui.spec.ts` (checkout's primitive on `/dev/components`).
 *
 *  - **Product page** (`CardMessageField`): typing puts the words, exactly as typed, into the
 *    `<bdi>` of the `[data-fo-card-text]` line and marks the sample before it `aria-hidden="true"`
 *    (which is also what `globals.css` swaps the two lines on); clearing the field empties the words
 *    and gives the sample back. Red with the sample left in place after typing.
 *  - **Checkout** (`CardCounter`): the message and the signature mirror into the preview lines that
 *    name their own field ids, and into no other card's lines, so a page with one card per bouquet
 *    keeps each preview to its own fields.
 *
 *  - **Caveat waits for the buyer** (TASK-650, finding LH-4): the product page's card is drawn with
 *    `data-fo-hand-wait`, and the island removes it when the card comes within `HAND_FACE_LEAD` of
 *    the viewport or the card's own field takes focus, and at once where there is no `IntersectionObserver`.
 *    Red with the attribute removed on hydration (the phone's first paint would fetch Caveat
 *    again), with the focus listener dropped or let in by any field, and with a card let in while
 *    it is still far away. The wait itself is `HandFaceWait.ts`; the island runs it.
 *
 * The unit project has no DOM: `useEffect` and `useState` are stood in for (as
 * `checkout-ui-islands.test.ts` does), so calling a component as a function gives its effects and
 * its element, and the DOM is a few fakes with only what the islands touch.
 */
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CardCounter } from "../../src/modules/ui/checkout/CardCounter.tsx";
import {
  CARD_TEXT_SELECTOR,
  CardMessageField,
} from "../../src/modules/ui/product/CardMessageField.tsx";
import {
  HAND_FACE_LEAD,
  HAND_FACE_WAIT,
} from "../../src/modules/ui/product/HandFaceWait.ts";

const hooks = vi.hoisted(() => ({
  effects: [] as { run: () => unknown; deps: readonly unknown[] | undefined }[],
  state: "" as unknown,
  set: (value: unknown): void => {
    hooks.state = value;
  },
}));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useEffect: (run: () => unknown, deps?: readonly unknown[]) => {
    hooks.effects.push({ run, deps });
  },
  useState: () => [hooks.state, hooks.set],
}));

type Listener = (event: unknown) => void;

class FakeNode {
  textContent: string | null = "";
  readonly attributes = new Map<string, string>();
  readonly dataset: Record<string, string> = {};
  readonly listeners = new Map<string, Listener[]>();
  id = "";
  value = "";
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  removeEventListener(type: string, listener: Listener): void {
    this.listeners.set(
      type,
      (this.listeners.get(type) ?? []).filter((fn) => fn !== listener),
    );
  }
  fire(type: string): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener({ target: this });
    }
  }
}
class FakeTextArea extends FakeNode {}
class FakeInput extends FakeNode {}

/** `PrintedCardPreview`'s product-page cell: the sample, then the words line with its `<bdi>`. */
function productCell(sampleText: string): {
  sample: FakeNode;
  words: FakeNode;
  line: { firstElementChild: FakeNode; previousElementSibling: FakeNode };
} {
  const sample = new FakeNode();
  sample.textContent = sampleText;
  const words = new FakeNode();
  return {
    sample,
    words,
    line: { firstElementChild: words, previousElementSibling: sample },
  };
}

afterEach(() => {
  hooks.effects.length = 0;
  hooks.state = "";
  vi.unstubAllGlobals();
});

describe("AC-10 / T-10 (unit half): the product page's island fills the card preview", () => {
  const SAMPLE =
    "Your message, printed on our card and tucked into the bouquet.";

  /** Renders the island with the field holding `text` and runs its effects, as React would. */
  function render(text: string): ReactElement {
    hooks.state = text;
    hooks.effects.length = 0;
    const element = CardMessageField({
      id: "pdp-card-message",
      labelledBy: "pdp-card-legend",
      max: 200,
      limit: "200",
    });
    for (const effect of hooks.effects) effect.run();
    return element;
  }

  /** The `<textarea>`'s change handler, as the buyer types `value`. */
  function type(element: ReactElement, value: string): void {
    const children = (element.props as { children: ReactElement[] }).children;
    const textarea = children.find((child) => child.type === "textarea");
    const onChange = (
      textarea?.props as {
        onChange: (event: { target: { value: string } }) => void;
      }
    ).onChange;
    onChange({ target: { value } });
  }

  function stub(cell: ReturnType<typeof productCell>): void {
    vi.stubGlobal("document", {
      querySelectorAll: (selector: string) =>
        selector === CARD_TEXT_SELECTOR ? [cell.line] : [],
      querySelector: () => null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    });
  }

  it("mirrors the words exactly as typed and hides the sample from assistive technology", () => {
    const cell = productCell(SAMPLE);
    stub(cell);
    const empty = render("");
    // On hydration the server's state stands: no words, the sample shown.
    expect(cell.words.textContent).toBe("");
    expect(cell.sample.attributes.get("aria-hidden")).toBe("false");

    type(empty, "Happy birthday, Ola");
    expect(hooks.state).toBe("Happy birthday, Ola");
    render(hooks.state as string);
    expect(cell.words.textContent).toBe("Happy birthday, Ola");
    expect(cell.sample.attributes.get("aria-hidden")).toBe("true");
    // The sample node keeps the server's sentence: nothing overwrote it.
    expect(cell.sample.textContent).toBe(SAMPLE);
  });

  it("gives the sample back when the field is cleared", () => {
    const cell = productCell(SAMPLE);
    stub(cell);
    type(render("Happy birthday, Ola"), "");
    render(hooks.state as string);
    expect(cell.words.textContent).toBe("");
    expect(cell.sample.attributes.get("aria-hidden")).toBe("false");
    expect(cell.sample.textContent).toBe(SAMPLE);
  });

  it("keeps right-to-left and joined text whole (the `<bdi>` takes the string as typed)", () => {
    const cell = productCell(SAMPLE);
    stub(cell);
    for (const words of ["عيد ميلاد سعيد", "Kochana Mamo 👨‍👩‍👧", "a\nb"]) {
      render(words);
      expect(cell.words.textContent).toBe(words);
    }
  });
});

describe("AC-11 / T-11 (unit half): checkout's island mirrors message and signature into its own card", () => {
  function stubCheckout(
    elements: Record<string, FakeNode>,
    mirrors: FakeNode[],
  ): void {
    vi.stubGlobal("HTMLTextAreaElement", FakeTextArea);
    vi.stubGlobal("HTMLInputElement", FakeInput);
    vi.stubGlobal("document", {
      getElementById: (id: string) => elements[id] ?? null,
      querySelectorAll: (selector: string) =>
        selector === "[data-fo-mirror]" ? mirrors : [],
    });
  }

  function mirrorNode(fieldId: string): FakeNode {
    const node = new FakeNode();
    node.dataset.foMirror = fieldId;
    return node;
  }

  it("writes each field into the lines that name it, as typed, and leaves another card's lines alone", () => {
    const message = new FakeTextArea();
    message.id = "card-1";
    const sign = new FakeInput();
    sign.id = "sign-1";
    const counter = new FakeNode();
    const own = {
      words: mirrorNode("card-1"),
      signature: mirrorNode("sign-1"),
    };
    const other = {
      words: mirrorNode("card-2"),
      signature: mirrorNode("sign-2"),
    };
    other.words.textContent = "Kept for bouquet two";
    stubCheckout(
      { "card-1": message, "sign-1": sign, "card-1-count": counter },
      [own.words, own.signature, other.words, other.signature],
    );
    CardCounter({
      fieldId: "card-1",
      counterId: "card-1-count",
      template: "{count} of 200",
      max: 200,
      mirrorIds: ["sign-1"],
    });
    for (const effect of hooks.effects) effect.run();

    message.value = "Happy birthday Mama!";
    message.fire("input");
    sign.value = "Love, Anna";
    sign.fire("input");

    expect(own.words.textContent).toBe("Happy birthday Mama!");
    expect(own.signature.textContent).toBe("Love, Anna");
    expect(other.words.textContent).toBe("Kept for bouquet two");
    expect(other.signature.textContent).toBe("");
    expect(counter.textContent).toBe("20 of 200");
  });
});

describe("TASK-650: the island lets Caveat into the card when the buyer nears it or focuses its field", () => {
  /** A card `PrintedCardPreview` drew on the product page, waiting for Caveat. */
  class FakeCard {
    waiting = true;
    readonly fieldId: string;
    constructor(fieldId: string) {
      this.fieldId = fieldId;
    }
    removeAttribute(name: string): void {
      if (name === HAND_FACE_WAIT) this.waiting = false;
    }
    /** The words line's `<bdi data-fo-mirror>`, naming the card's field. */
    querySelector(
      selector: string,
    ): { getAttribute: (name: string) => string | null } | null {
      return selector === "[data-fo-mirror]"
        ? {
            getAttribute: (name: string) =>
              name === "data-fo-mirror" ? this.fieldId : null,
          }
        : null;
    }
  }

  /** The one observer the island makes, with what it was given. */
  class FakeObserver {
    static made: FakeObserver[] = [];
    readonly observed: unknown[] = [];
    disconnected = false;
    readonly callback: (entries: { isIntersecting: boolean }[]) => void;
    readonly options: { rootMargin?: string };
    constructor(
      callback: (entries: { isIntersecting: boolean }[]) => void,
      options: { rootMargin?: string },
    ) {
      this.callback = callback;
      this.options = options;
      FakeObserver.made.push(this);
    }
    observe(node: unknown): void {
      this.observed.push(node);
    }
    disconnect(): void {
      this.disconnected = true;
    }
  }

  /** The document's `focusin` listeners. */
  let focusListeners: Listener[] = [];

  function stubCards(cards: FakeCard[]): void {
    FakeObserver.made = [];
    focusListeners = [];
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    vi.stubGlobal("document", {
      // Only cards that still carry the attribute match it, as in a browser.
      querySelectorAll: (selector: string) =>
        selector === `[${HAND_FACE_WAIT}]`
          ? cards.filter((card) => card.waiting)
          : [],
      querySelector: () => null,
      addEventListener: (type: string, listener: Listener) => {
        if (type === "focusin") focusListeners.push(listener);
      },
      removeEventListener: (type: string, listener: Listener) => {
        if (type === "focusin") {
          focusListeners = focusListeners.filter((fn) => fn !== listener);
        }
      },
    });
  }

  /** A focus landing on the element with `id`, as the document hears it. */
  function focusOn(id: string): void {
    for (const listener of [...focusListeners]) listener({ target: { id } });
  }

  /** Renders the island and runs its effects, as React would on hydration; returns the cleanups. */
  function hydrate(): unknown[] {
    hooks.state = "";
    hooks.effects.length = 0;
    CardMessageField({
      id: "pdp-card-message",
      labelledBy: "pdp-card-legend",
      max: 200,
      limit: "200",
    });
    return hooks.effects.map((effect) => effect.run());
  }

  it("leaves the card waiting on hydration and watches it with a 100 px lead below the viewport", () => {
    const card = new FakeCard("pdp-card-message");
    stubCards([card]);
    hydrate();
    expect(card.waiting).toBe(true);
    expect(FakeObserver.made).toHaveLength(1);
    expect(FakeObserver.made[0]?.observed).toEqual([card]);
    expect(HAND_FACE_LEAD).toBe("0px 0px 100px 0px");
    expect(FakeObserver.made[0]?.options.rootMargin).toBe(HAND_FACE_LEAD);
  });

  it("keeps waiting while the card is further away, and lets Caveat in once it is within the lead", () => {
    const card = new FakeCard("pdp-card-message");
    stubCards([card]);
    hydrate();
    const observer = FakeObserver.made[0];
    observer?.callback([{ isIntersecting: false }]);
    expect(card.waiting).toBe(true);
    expect(observer?.disconnected).toBe(false);
    observer?.callback([{ isIntersecting: true }]);
    expect(card.waiting).toBe(false);
    expect(observer?.disconnected).toBe(true);
    expect(focusListeners).toEqual([]);
  });

  it("lets Caveat in when the card's own field takes focus, before the card is near, and not on another field's focus", () => {
    const card = new FakeCard("pdp-card-message");
    stubCards([card]);
    hydrate();
    focusOn("some-other-field");
    expect(card.waiting).toBe(true);
    focusOn("pdp-card-message");
    expect(card.waiting).toBe(false);
    expect(FakeObserver.made[0]?.disconnected).toBe(true);
    expect(focusListeners).toEqual([]);
  });

  it("lets Caveat in at once where the browser has no IntersectionObserver", () => {
    const card = new FakeCard("pdp-card-message");
    stubCards([card]);
    vi.stubGlobal("IntersectionObserver", undefined);
    hydrate();
    expect(card.waiting).toBe(false);
  });

  it("makes no observer when no card waits, and stops watching when it unmounts", () => {
    stubCards([]);
    hydrate();
    expect(FakeObserver.made).toHaveLength(0);
    expect(focusListeners).toEqual([]);

    const card = new FakeCard("pdp-card-message");
    stubCards([card]);
    const cleanups = hydrate();
    expect(focusListeners).toHaveLength(1);
    for (const cleanup of cleanups) {
      if (typeof cleanup === "function") (cleanup as () => void)();
    }
    expect(FakeObserver.made[0]?.disconnected).toBe(true);
    expect(focusListeners).toEqual([]);
    expect(card.waiting).toBe(true);
  });
});
