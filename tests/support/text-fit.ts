/**
 * The text-fit measure of spec 004 §14 A-orchestrator-2026-12-09a (AC-118; TASK-248).
 *
 * `measureTextFit` runs **inside the page** (`page.evaluate(measureTextFit, options)`), so it
 * closes over nothing: every helper is declared in its body. It returns one record per broken
 * rule, empty when the page holds all three:
 *
 *  - **(a)** `document.documentElement.scrollWidth` equals the viewport width;
 *  - **(b)** no visible element with a direct non-blank text node of two or more words has a
 *    content box narrower than `minChars` advances of "0" in its own computed font **and its
 *    text wrapped onto a second line**. Two words set whole on one line ("By price", a 60 px
 *    pill) are not squeezed into a column, they are a short label; the brief's own reading is "a
 *    column under 12 characters wide that holds more than one word" (recorded in
 *    `docs/tasks/TASK-248.md`);
 *  - **(c)** no visible element with a direct non-blank text node has a bounding box past the
 *    visible box of its nearest ancestor whose computed `overflow-x` is `hidden` or `clip`. A
 *    nearer AC-49 scroller (`overflow-x` `auto` or `scroll`) measures it against its scroll box
 *    instead; `text-overflow: ellipsis` is exempt.
 *
 * "Visible" excludes `display: none`, `visibility: hidden`, a closed `<details>`'s content and
 * the visually hidden utility (`.sr-only`, or a box of at most 1 × 1 px that clips). An inline
 * element's column is the content box of its nearest non-inline ancestor: that is the width its
 * words wrap in.
 *
 * `tests/e2e/text-fit-measure.spec.ts` proves it on fixture HTML (T-124's unit cases);
 * `tests/e2e/text-fit.spec.ts` runs it over the built site (T-124's e2e cases, T-125).
 */

export interface TextFitOptions {
  /** (b)'s threshold in "0" advances: 12 by AC-118. */
  readonly minChars: number;
}

export interface TextFitFailure {
  readonly rule: "a" | "b" | "c";
  readonly selector: string;
  /** (a): the document's scroll width; (b): the column's width; (c): the element's box width. */
  readonly width: number;
  /** (a): the viewport width; (b): the minimum column; (c): the clipping box's width. */
  readonly limit: number;
  readonly text: string;
}

/** One column (b) measured: every visible element of two or more words under the root. */
export interface TextFitColumn {
  readonly selector: string;
  readonly width: number;
  readonly limit: number;
  /** The lines its own text is set on. */
  readonly lines: number;
}

export interface TextFitResult {
  readonly columns: readonly TextFitColumn[];
  readonly failures: readonly TextFitFailure[];
}

export const AC_118_OPTIONS: TextFitOptions = { minChars: 12 };

/**
 * Measures `root` and every element under it; (a) is the document's. Called as
 * `locator.evaluate(measureTextFit, AC_118_OPTIONS)`: `page.locator("body")` for a whole page.
 */
export function measureTextFit(
  root: Element,
  options: TextFitOptions,
): TextFitResult {
  /** The tolerance for sub-pixel layout, in CSS px. */
  const epsilon = 0.5;
  const failures: TextFitFailure[] = [];
  const columns: TextFitColumn[] = [];
  const canvas = document.createElement("canvas").getContext("2d");

  const round = (value: number): number => Math.round(value * 10) / 10;

  const selectorOf = (element: Element): string => {
    const parts: string[] = [];
    let node: Element | null = element;
    while (node !== null && node !== document.body && parts.length < 5) {
      const tag = node.tagName.toLowerCase();
      if (node.id !== "") {
        parts.unshift(`${tag}#${node.id}`);
        break;
      }
      const marker = [...node.attributes].find((attribute) =>
        attribute.name.startsWith("data-fo-"),
      );
      if (marker !== undefined) {
        parts.unshift(
          marker.value === ""
            ? `${tag}[${marker.name}]`
            : `${tag}[${marker.name}="${marker.value.slice(0, 40)}"]`,
        );
      } else {
        const parent: Element | null = node.parentElement;
        const siblings =
          parent === null
            ? []
            : [...parent.children].filter(
                (child) => child.tagName === node?.tagName,
              );
        parts.unshift(
          siblings.length > 1
            ? `${tag}:nth-of-type(${siblings.indexOf(node) + 1})`
            : tag,
        );
      }
      node = node.parentElement;
    }
    return parts.join(" > ");
  };

  const ownText = (element: Element): string =>
    [...element.childNodes]
      .filter((child) => child.nodeType === Node.TEXT_NODE)
      .map((child) => child.textContent ?? "")
      .join(" ")
      .replace(/\s+/gu, " ")
      .trim();

  /** How many lines the element's own text is set on: a text that never wraps is not squeezed. */
  const lineCount = (element: Element): number => {
    const tops: number[] = [];
    const range = document.createRange();
    for (const child of element.childNodes) {
      if (
        child.nodeType !== Node.TEXT_NODE ||
        (child.textContent ?? "").trim() === ""
      ) {
        continue;
      }
      range.selectNodeContents(child);
      for (const rect of range.getClientRects()) {
        if (rect.width > 0) tops.push(rect.top);
      }
    }
    tops.sort((left, right) => left - right);
    return tops.filter(
      (top, index) => index === 0 || top - (tops[index - 1] ?? top) > 2,
    ).length;
  };

  const visuallyHidden = (element: Element): boolean => {
    for (
      let node: Element | null = element;
      node !== null;
      node = node.parentElement
    ) {
      if (node.classList.contains("sr-only")) return true;
      const style = getComputedStyle(node);
      const box = node.getBoundingClientRect();
      if (
        box.width <= 1 &&
        box.height <= 1 &&
        style.overflow !== "visible" &&
        style.position === "absolute"
      ) {
        return true;
      }
    }
    return false;
  };

  const inClosedDetails = (element: Element): boolean => {
    for (
      let details = element.parentElement?.closest("details") ?? null;
      details !== null;
      details = details.parentElement?.closest("details") ?? null
    ) {
      if (details.open) continue;
      const summary = details.querySelector(":scope > summary");
      if (summary === null || !summary.contains(element)) return true;
    }
    return false;
  };

  const visible = (element: Element): boolean =>
    element.checkVisibility({ checkVisibilityCSS: true }) &&
    !inClosedDetails(element) &&
    !visuallyHidden(element);

  const zeroAdvance = (style: CSSStyleDeclaration): number => {
    if (canvas === null) return 0;
    canvas.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    return canvas.measureText("0").width;
  };

  const contentWidth = (element: Element): number => {
    let column: Element = element;
    while (
      ["inline", "contents"].includes(getComputedStyle(column).display) &&
      column.parentElement !== null
    ) {
      column = column.parentElement;
    }
    const style = getComputedStyle(column);
    const box = column.getBoundingClientRect();
    return (
      box.width -
      Number.parseFloat(style.paddingInlineStart) -
      Number.parseFloat(style.paddingInlineEnd) -
      Number.parseFloat(style.borderInlineStartWidth) -
      Number.parseFloat(style.borderInlineEndWidth)
    );
  };

  /** The box text is shown in: a scroller's whole scroll box, a clipping ancestor's padding box. */
  const clipBox = (
    element: Element,
  ): { left: number; right: number; top: number; bottom: number } | null => {
    for (
      let node = element.parentElement;
      node !== null;
      node = node.parentElement
    ) {
      const overflowX = getComputedStyle(node).overflowX;
      if (overflowX === "visible") continue;
      const box = node.getBoundingClientRect();
      const left = box.left + node.clientLeft;
      const top = box.top + node.clientTop;
      if (overflowX === "auto" || overflowX === "scroll") {
        const start = left - node.scrollLeft;
        return {
          left: Math.min(start, start + node.clientWidth - node.scrollWidth),
          right: Math.max(start + node.scrollWidth, start + node.clientWidth),
          top: top - node.scrollTop,
          bottom: top - node.scrollTop + node.scrollHeight,
        };
      }
      if (node === document.documentElement || node === document.body) continue;
      return {
        left,
        right: left + node.clientWidth,
        top,
        bottom: top + node.clientHeight,
      };
    }
    return null;
  };

  const viewport = window.innerWidth;
  const scrollWidth = document.documentElement.scrollWidth;
  if (scrollWidth !== viewport) {
    failures.push({
      rule: "a",
      selector: "html",
      width: scrollWidth,
      limit: viewport,
      text: "",
    });
  }

  const skipped = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "TITLE"]);
  for (const element of [root, ...root.querySelectorAll("*")]) {
    if (skipped.has(element.tagName) || element.closest("svg") !== null)
      continue;
    const text = ownText(element);
    if (text === "" || !visible(element)) continue;
    const style = getComputedStyle(element);
    const selector = selectorOf(element);

    if (text.split(" ").length >= 2) {
      const width = contentWidth(element);
      const limit = options.minChars * zeroAdvance(style);
      const lines = lineCount(element);
      columns.push({
        selector,
        width: round(width),
        limit: round(limit),
        lines,
      });
      if (lines > 1 && width + epsilon < limit) {
        failures.push({
          rule: "b",
          selector,
          width: round(width),
          limit: round(limit),
          text: text.slice(0, 60),
        });
      }
    }

    if (style.textOverflow !== "ellipsis") {
      const clip = clipBox(element);
      const box = element.getBoundingClientRect();
      if (
        clip !== null &&
        (box.left < clip.left - epsilon ||
          box.right > clip.right + epsilon ||
          box.top < clip.top - epsilon ||
          box.bottom > clip.bottom + epsilon)
      ) {
        failures.push({
          rule: "c",
          selector,
          width: round(box.width),
          limit: round(clip.right - clip.left),
          text: text.slice(0, 60),
        });
      }
    }
  }
  return { columns, failures };
}

/** One line per failure, naming the URL, the width and the locale AC-118 asks a failure to name. */
export function describeTextFit(
  context: {
    readonly url: string;
    readonly width: number;
    readonly locale: string;
  },
  failures: readonly TextFitFailure[],
): string[] {
  return failures.map(
    (failure) =>
      `${context.url} at ${String(context.width)} px (${context.locale}): rule (${failure.rule}) ${failure.selector} measures ${String(failure.width)} px against ${String(failure.limit)} px "${failure.text}"`,
  );
}
