/**
 * The header's `fo-*` utilities in `src/app/globals.css`, each expanded back to its `@apply` list
 * (spec 004 AC-103; TASK-543 moved the banner's longest class lists there to meet its byte
 * budget). A markup assertion about the effective utilities reads the expanded markup, so moving a
 * list into the stylesheet changes no contract a test pins.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const GLOBALS = readFileSync(
  resolve(import.meta.dirname, "../../../src/app/globals.css"),
  "utf8",
);

/** `fo-name` → its `@apply` list, for every `@utility fo-*` block that is one `@apply`. */
export const APPLIED_UTILITIES: ReadonlyMap<string, string> = new Map(
  [
    ...GLOBALS.matchAll(/@utility (fo-[a-z-]+) \{\s*@apply ([^;]+);\s*\}/gu),
  ].map((match) => [match[1] ?? "", match[2] ?? ""]),
);

/** As `react-dom/server` writes a class attribute's value. */
function escaped(list: string): string {
  return list
    .replaceAll("&", "&amp;")
    .replaceAll("'", "&#x27;")
    .replaceAll(">", "&gt;");
}

/** The markup with every `fo-*` utility in a class attribute replaced by its applied list. */
export function withAppliedUtilities(html: string): string {
  return html.replaceAll(/class="([^"]*)"/gu, (_whole, value: string) => {
    const expanded = value
      .split(" ")
      .map((name) => {
        const list = APPLIED_UTILITIES.get(name);
        return list === undefined ? name : escaped(list);
      })
      .join(" ");
    return `class="${expanded}"`;
  });
}
