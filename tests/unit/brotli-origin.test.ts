/**
 * `scripts/seo/brotli-origin.ts` — the measurement fixture the blocking `lighthouse` job serves
 * from (spec 004 AC-24, §14 A12; TASK-056).
 *
 * The job's whole claim is that the number it asserts is *this repository's bytes, in the encoding
 * the budget is written in*. Three properties carry that claim, and each one is one bad edit away
 * from making a red gate green or a green gate red, so each is pinned here:
 *
 *  1. Brotli at the CDN's quality, and only for compressible types — re-encoding a WOFF2 or an
 *     AVIF costs CPU and can inflate it, and the image budget is asserted on those same bytes;
 *  2. the encoding is negotiated, not assumed: a client that does not advertise `br` gets identity,
 *     the way a browser without Brotli would;
 *  3. a **document** keeps every header the application sent, and a **subresource** keeps only the
 *     headers that are not inert on it. That is the difference between measuring the application
 *     and measuring HTTP/1.1: 1 318 B of headers per chunk, 774 B of them document-only, is
 *     13 180 B on a locale document — more than the whole remaining budget.
 *
 * The end-to-end behaviour is exercised by the Lighthouse run itself; the one real request through
 * the proxy here (a chunked upstream, TASK-648) holds that a response it sends is valid HTTP/1.1.
 */
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";

import { http, passthrough } from "msw";
import { afterAll, describe, expect, it } from "vitest";

import {
  COMPRESSIBLE_TYPES,
  DEFAULT_PORT,
  DEFAULT_UPSTREAM,
  SUBRESOURCE_HEADERS,
  acceptsBrotli,
  brotli,
  HOP_BY_HOP_HEADERS,
  forwardedHeaders,
  isCompressible,
  main,
} from "../../scripts/seo/brotli-origin.ts";
import { server as msw } from "../msw/server.ts";

describe("what the origin encodes", () => {
  it("compresses text, JavaScript, JSON, XML and SVG", () => {
    for (const type of [
      "text/html; charset=utf-8",
      "application/javascript; charset=UTF-8",
      "application/json",
      "image/svg+xml",
      "APPLICATION/XML",
    ]) {
      expect(isCompressible(type), type).toBe(true);
    }
  });

  it("leaves already-compressed payloads alone", () => {
    for (const type of [
      "font/woff2",
      "image/avif",
      "image/webp",
      "image/png",
      undefined,
    ]) {
      expect(isCompressible(type), String(type)).toBe(false);
    }
  });

  it("round-trips a body through Brotli", async () => {
    const body = Buffer.from("self.__next_f.push([1,'x'])".repeat(64), "utf8");
    const encoded = await brotli(body);
    expect(encoded.length).toBeLessThan(body.length);
    expect(brotliDecompressSync(encoded).toString("utf8")).toBe(
      body.toString("utf8"),
    );
  });

  it("sends the same bytes as a synchronous quality-11 encoder (TASK-427)", async () => {
    const body = Buffer.from(
      Array.from(
        { length: 4000 },
        (_, i) => `.c${String(i)}{x:${String(i % 97)}}`,
      ).join(""),
      "utf8",
    );
    const reference = brotliCompressSync(body, {
      params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
    });
    expect(Buffer.compare(await brotli(body), reference)).toBe(0);
  });

  it("encodes off the event loop, so a response that needs no encoding is not held behind one that does (TASK-427)", async () => {
    // Quality 11 on a few hundred KB takes long enough that, done synchronously, no other
    // callback of this process runs until it ends. Lighthouse read that queue as the origin's
    // server latency and charged it to every request on the LCP path.
    const body = Buffer.from(
      Array.from(
        { length: 30000 },
        (_, i) => `.u${String(i)}{m:${String((i * 7919) % 1009)}px}`,
      ).join(""),
      "utf8",
    );
    const order: string[] = [];
    const encoding = brotli(body).then(() => order.push("encoded"));
    await new Promise<void>((resolve) =>
      setImmediate(() => {
        order.push("turn");
        resolve();
      }),
    );
    await encoding;
    expect(order).toEqual(["turn", "encoded"]);
  });

  it("encodes only when the client advertises `br`", () => {
    expect(acceptsBrotli("gzip, deflate, br, zstd")).toBe(true);
    expect(acceptsBrotli("br;q=1.0, gzip;q=0.8")).toBe(true);
    expect(acceptsBrotli("gzip, deflate")).toBe(false);
    expect(acceptsBrotli(undefined)).toBe(false);
    // Not a substring match: `brotli-ish` is not an encoding, and neither is a header that merely
    // contains the two letters.
    expect(acceptsBrotli("x-nobr")).toBe(false);
  });

  it("serves the proxy on localhost in front of `next start`", () => {
    expect(DEFAULT_PORT).toBe(3001);
    expect(DEFAULT_UPSTREAM).toBe("http://localhost:3000");
    expect(COMPRESSIBLE_TYPES).toContain("text/");
  });
});

describe("which headers cross the proxy (§14 A12)", () => {
  const documentType = "text/html; charset=utf-8";
  const scriptType = "application/javascript; charset=UTF-8";

  it("gives a document every header the application sent", () => {
    for (const name of [
      "content-security-policy-report-only",
      "permissions-policy",
      "x-robots-tag",
      "cache-control",
      "reporting-endpoints",
    ]) {
      expect(forwardedHeaders(documentType, name), name).toBe(true);
    }
  });

  it("drops the document-only headers from a subresource, and keeps the rest", () => {
    for (const name of [
      "content-security-policy-report-only",
      "permissions-policy",
      "reporting-endpoints",
      "cross-origin-opener-policy",
      "x-frame-options",
      "referrer-policy",
    ]) {
      expect(forwardedHeaders(scriptType, name), name).toBe(false);
    }
    for (const name of SUBRESOURCE_HEADERS) {
      expect(forwardedHeaders(scriptType, name), name).toBe(true);
    }
  });

  it("keeps the headers a chunk is actually served with", () => {
    // `cache-control` and `etag` are how a second Lighthouse run is served from cache rather than
    // re-downloaded, and `content-type` is what makes it a script in the resource summary at all.
    expect(SUBRESOURCE_HEADERS).toContain("cache-control");
    expect(SUBRESOURCE_HEADERS).toContain("etag");
    expect(SUBRESOURCE_HEADERS).toContain("content-type");
    expect(SUBRESOURCE_HEADERS).toContain("content-encoding");
    // `nosniff` stays: it is about how the byte stream is interpreted, which is not inert.
    expect(SUBRESOURCE_HEADERS).toContain("x-content-type-options");
  });
});

/**
 * TASK-648: CI run 48668365118's warm-up could not read `/en/search` through the proxy: "Response
 * does not match the HTTP/1.1 protocol (Content-Length can't be present with Transfer-Encoding)".
 * A dynamic page is streamed by `next start` with `transfer-encoding: chunked`; the proxy copied
 * that header and set its own `content-length` over a body it had already buffered whole.
 * `transfer-encoding` and the other hop-by-hop headers describe one connection, never the next.
 */
describe("hop-by-hop headers stop at the proxy (TASK-648)", () => {
  it("forwards none of them, on a document or a subresource", () => {
    for (const name of [
      "transfer-encoding",
      "connection",
      "keep-alive",
      "proxy-connection",
      "te",
      "trailer",
      "upgrade",
    ]) {
      expect(HOP_BY_HOP_HEADERS, name).toContain(name);
      expect(forwardedHeaders("text/html; charset=utf-8", name), name).toBe(
        false,
      );
      expect(forwardedHeaders("application/javascript", name), name).toBe(
        false,
      );
    }
  });

  const servers: Server[] = [];
  afterAll(() => {
    for (const server of servers) server.close();
  });

  async function listening(server: Server): Promise<string> {
    servers.push(server);
    if (!server.listening) {
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
    }
    return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  }

  const page = "<!DOCTYPE html><html><body><h1>Roses</h1></body></html>";

  it("serves a document the upstream streamed chunked as one valid response, Brotli or identity", async () => {
    // Real sockets on loopback only: the client's request and the proxy's own upstream fetch.
    msw.use(http.all(/^http:\/\/127\.0\.0\.1:\d+\//, () => passthrough()));
    const upstream = createServer((_request, response) => {
      // No content-length: Node sends `transfer-encoding: chunked`, as `next start` does for a
      // dynamic page.
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.write(page.slice(0, 20));
      setTimeout(() => response.end(page.slice(20)), 10);
    });
    const upstreamUrl = await listening(upstream);
    const proxy = main(["--port", "0", "--upstream", upstreamUrl]);
    await once(proxy, "listening");
    const origin = await listening(proxy);

    for (const encoding of ["gzip, deflate, br, zstd", "identity"]) {
      const response = await fetch(`${origin}/en/search?q=roses`, {
        headers: { "accept-encoding": encoding },
      });
      expect(response.status, encoding).toBe(200);
      expect(response.headers.get("transfer-encoding"), encoding).toBeNull();
      expect(await response.text(), encoding).toBe(page);
    }
  });
});
