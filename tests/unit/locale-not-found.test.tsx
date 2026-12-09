/**
 * The locale 404 boundary (TASK-599, sweep finding CRAWL-1; spec 004 §14 A24 clause 6, spec 003
 * AC-8). A page under `[locale]` that calls `notFound()` (`/en/kwiaty-dla-firm`, `/de/polen/
 * blumen-abo`) is answered by `src/app/[locale]/not-found.tsx` inside the locale layout: the root
 * 404's letter in the URL's language, one `<h1>`, Home and Destinations, and no second document
 * or second logo header (the layout draws both). Its metadata is the URL locale's 404 title.
 *
 * `next-intl/server` is mocked with a translator over the **real** catalogues, as in
 * `app-shell.test.tsx`; `getLocale` answers what the layout's `setRequestLocale` would have set.
 */
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

import { loadMessages, type MessageNamespace } from "../../src/modules/i18n";

let requestLocale = "en";

vi.mock("next-intl/server", () => ({
  getLocale: (): Promise<string> => Promise.resolve(requestLocale),
  getTranslations: ({
    locale,
    namespace,
  }: {
    locale: string;
    namespace: MessageNamespace;
  }): Promise<(key: string) => string> => {
    const messages = loadMessages(locale, [namespace])[namespace];
    return Promise.resolve((key: string) => {
      let value: unknown = messages;
      for (const part of key.split(".")) {
        value = (value as Record<string, unknown> | undefined)?.[part];
      }
      if (typeof value !== "string") {
        throw new Error(`missing message key: ${namespace}.${key}`);
      }
      return value;
    });
  },
}));

const { default: LocaleNotFound, generateMetadata } =
  await import("../../src/app/[locale]/not-found");

async function render(locale: string): Promise<string> {
  requestLocale = locale;
  return renderToStaticMarkup((await LocaleNotFound()) as ReactElement);
}

function hrefs(html: string): string[] {
  return Array.from(
    html.matchAll(/<a [^>]*href="([^"]*)"/gu),
    (m) => m[1] ?? "",
  );
}

describe("the locale 404 (TASK-599, CRAWL-1)", () => {
  it("renders the letter in German for a /de URL: one h1, the sentence, Home and Destinations", async () => {
    const html = await render("de");
    expect(html.match(/<h1/gu)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*>Seite nicht gefunden<\/h1>/u);
    expect(html).toContain(
      ">Diese Seite gibt es nicht. Prüfen Sie die Adresse oder beginnen Sie noch einmal auf der Startseite.<",
    );
    expect(html).toMatch(/<a [^>]*href="\/de"[^>]*>Startseite<\/a>/u);
    expect(html).toMatch(
      /<a [^>]*href="\/de\/blumen-verschicken"[^>]*>Zielländer<\/a>/u,
    );
    expect(html).toContain('data-fo-notice-letter="true"');
    expect(html).toContain(">404<");
  });

  it("renders Polish for a /pl URL", async () => {
    const html = await render("pl");
    expect(html).toMatch(/<h1[^>]*>Nie znaleziono strony<\/h1>/u);
    expect(hrefs(html)).toEqual(["/pl", "/pl/wyslij-kwiaty"]);
  });

  it("sits inside the locale layout: no document of its own and no second logo header", async () => {
    const html = await render("en");
    expect(html).not.toContain("<html");
    expect(html).not.toContain("<body");
    expect(html).not.toContain("<header");
    // Only the two actions: the standalone document's logo link is the layout header's job here.
    expect(hrefs(html)).toEqual(["/en", "/en/send-flowers-to"]);
    expect(html).toContain('id="main"');
  });

  it("answers in the x-default locale when the request locale is not routable", async () => {
    const html = await render("xx");
    expect(html).toMatch(/<h1[^>]*>Page not found<\/h1>/u);
    expect(hrefs(html)).toEqual(["/en", "/en/send-flowers-to"]);
  });

  it("titles itself in the URL's language", async () => {
    const metadata = await generateMetadata({
      params: Promise.resolve({ locale: "pl" }),
    });
    expect(metadata.title).toBe("Nie znaleziono strony. Flowers Overseas");
    expect(metadata.description).toBe(
      "Ta strona nie istnieje. Zacznij jeszcze raz od strony głównej.",
    );
  });
});
