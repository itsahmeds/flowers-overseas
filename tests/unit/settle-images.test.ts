/**
 * `settleImages` refuses a screenshot of a page whose photographs failed to load (TASK-646,
 * sweep finding SHOT-1; spec 001 §2 "Testing harness").
 *
 * `visual-baselines.yml` run 48651115687 saved `country-shop-desktop.png` with five product
 * photographs missing, because the helper treated a failed load as settled. A refresh must never
 * be able to commit a broken photograph, and a comparison that fails for that reason must say the
 * network was to blame. The helper's body runs in the browser through `page.evaluate`; here the
 * callback is run in Node against a minimal stand-in for the three globals it reads (`document`,
 * `window`, `HTMLImageElement`), so each image's state is the one value under test.
 */
import type { Page } from "@playwright/test";
import { afterEach, describe, expect, it, vi } from "vitest";

import { settleImages } from "../support/settle-images.ts";

type State = "loaded" | "failed" | "pending" | "unrequested";

/** An `<img>` with exactly the members the helper reads, in one of four states. */
class FakeImage extends EventTarget {
  loading = "lazy";
  complete: boolean;
  naturalWidth: number;
  currentSrc: string;
  src: string;

  constructor(url: string, state: State) {
    super();
    this.src = url;
    this.currentSrc = state === "unrequested" ? "" : url;
    this.complete = state === "loaded" || state === "failed";
    this.naturalWidth = state === "loaded" ? 384 : 0;
  }

  /** Mirrors the browser: rejects with `EncodingError` for an image that has no pixels. */
  async decode(): Promise<void> {
    if (this.complete && this.naturalWidth > 0) return;
    throw new Error("EncodingError: The source image cannot be decoded.");
  }

  /** The request finishes, either way, after the helper has started waiting. */
  finish(outcome: "load" | "error"): void {
    this.complete = true;
    this.naturalWidth = outcome === "load" ? 384 : 0;
    this.dispatchEvent(new Event(outcome));
  }
}

/** A container element whose `querySelectorAll("img")` returns its images. */
class FakeElement {
  private readonly images: FakeImage[];
  constructor(images: FakeImage[]) {
    this.images = images;
  }
  scrollIntoView(): void {}
  querySelectorAll(): FakeImage[] {
    return this.images;
  }
}

function install(images: FakeImage[], selector = "main"): void {
  const element = new FakeElement(images);
  vi.stubGlobal("HTMLImageElement", FakeImage);
  vi.stubGlobal("window", { innerHeight: 800, scrollTo: () => undefined });
  vi.stubGlobal("document", {
    images,
    body: { scrollHeight: 2400 },
    querySelector: (target: string) => (target === selector ? element : null),
  });
}

/** Runs the evaluate callback in this process, the way the browser would. */
const page = {
  evaluate: async <A, R>(fn: (arg: A) => Promise<R>, arg: A): Promise<R> =>
    await fn(arg),
} as unknown as Page;

const MEDIA = "https://media.flowersoverseas.com/products";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("settleImages", () => {
  it("returns when every image in the element has loaded", async () => {
    install([
      new FakeImage(`${MEDIA}/amber-hour/384.avif`, "loaded"),
      new FakeImage(`${MEDIA}/small-kindness/384.avif`, "loaded"),
    ]);
    await expect(settleImages(page, "main", 50)).resolves.toBeUndefined();
  });

  it("refuses the screenshot when an image had already failed, naming that URL and only that one", async () => {
    const broken = `${MEDIA}/amber-hour/384.avif`;
    const fine = `${MEDIA}/small-kindness/384.avif`;
    install([new FakeImage(broken, "failed"), new FakeImage(fine, "loaded")]);
    const error = await settleImages(page, "main", 50).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    expect(message).toContain("1 image(s) failed to load in `main`");
    expect(message).toContain(`Failed:\n  ${broken}`);
    expect(message).not.toContain(fine);
    expect(message).toMatch(/network or the media origin/);
  });

  it("names every failed URL when several photographs are missing (run 48651115687: five)", async () => {
    const urls = [1, 2, 3, 4, 5].map(
      (n) => `${MEDIA}/sku-${String(n)}/384.avif`,
    );
    install(urls.map((url) => new FakeImage(url, "failed")));
    const error = (await settleImages(page, "main", 50).catch(
      (caught: unknown) => caught,
    )) as Error;
    expect(error.message).toContain("5 image(s) failed to load");
    for (const url of urls) expect(error.message).toContain(url);
  });

  it("refuses an image that fails while the helper is waiting for it", async () => {
    const late = new FakeImage(`${MEDIA}/late/384.avif`, "pending");
    install([late]);
    const settled = settleImages(page, "main", 5_000);
    setTimeout(() => {
      late.finish("error");
    }, 10);
    await expect(settled).rejects.toThrow(
      `1 image(s) failed to load in \`main\``,
    );
  });

  it("accepts an image that loads while the helper is waiting for it", async () => {
    const late = new FakeImage(`${MEDIA}/late/384.avif`, "pending");
    install([late]);
    const settled = settleImages(page, "main", 5_000);
    setTimeout(() => {
      late.finish("load");
    }, 10);
    await expect(settled).resolves.toBeUndefined();
  });

  it("still refuses an image in flight at the deadline, as a load, not a failure", async () => {
    const slow = `${MEDIA}/slow/384.avif`;
    install([new FakeImage(slow, "pending")]);
    const error = (await settleImages(page, "main", 30).catch(
      (caught: unknown) => caught,
    )) as Error;
    expect(error.message).toContain(
      "1 image(s) were still loading after 30 ms",
    );
    expect(error.message).toContain(slow);
    expect(error.message).not.toContain("failed to load");
  });

  it("reports failed and in-flight images together in one error", async () => {
    const broken = `${MEDIA}/broken/384.avif`;
    const slow = `${MEDIA}/slow/384.avif`;
    install([new FakeImage(broken, "failed"), new FakeImage(slow, "pending")]);
    const error = (await settleImages(page, "main", 30).catch(
      (caught: unknown) => caught,
    )) as Error;
    expect(error.message).toContain(`Failed:\n  ${broken}`);
    expect(error.message).toContain(`Still in flight:\n  ${slow}`);
  });

  it("refuses a failed image in page mode too, and ignores a lazy image nobody requested", async () => {
    const broken = `${MEDIA}/broken/384.avif`;
    install([
      new FakeImage(broken, "failed"),
      new FakeImage(`${MEDIA}/below-fold/384.avif`, "unrequested"),
    ]);
    const error = (await settleImages(page, undefined, 50).catch(
      (caught: unknown) => caught,
    )) as Error;
    expect(error.message).toContain("1 image(s) failed to load,");
    expect(error.message).toContain(broken);
    expect(error.message).not.toContain("below-fold");
  });

  it("does not count an element image with no source as a failed photograph", async () => {
    install([new FakeImage("", "failed")]);
    await expect(settleImages(page, "main", 50)).resolves.toBeUndefined();
  });

  it("does not count a loaded image whose decode() rejected (a source swapped mid-decode) as failed", async () => {
    const swapped = new FakeImage(`${MEDIA}/swapped/768.avif`, "loaded");
    swapped.decode = async (): Promise<void> => {
      throw new Error("EncodingError: source changed");
    };
    install([swapped]);
    await expect(settleImages(page, "main", 50)).resolves.toBeUndefined();
  });

  it("throws when the selector matches nothing", async () => {
    install([]);
    await expect(settleImages(page, "#absent", 50)).rejects.toThrow(
      "no element matches `#absent`",
    );
  });
});
