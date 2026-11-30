/**
 * Static markup of a server tree that may hold **async** Server Components (`AdminFrame` reads a
 * count since TASK-479), which `renderToStaticMarkup` refuses ("A component suspended while
 * responding to synchronous input"). `prerender` waits for every async component, as Next does
 * at request time; the comment markers it adds for hydration (text separators, Suspense
 * boundaries) are removed, so the string is the one `renderToStaticMarkup` gives a sync tree.
 */
import type { ReactNode } from "react";
import { prerender } from "react-dom/static";

const HYDRATION_MARKERS = /<!--(?: |\$|\/\$|\$\?|\$!)-->/gu;

export async function renderServerMarkup(node: ReactNode): Promise<string> {
  const { prelude } = await prerender(node);
  const html = await new Response(prelude).text();
  return html.replaceAll(HYDRATION_MARKERS, "");
}
