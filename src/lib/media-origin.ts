/**
 * The media origin: **one constant** every image URL and the CSP that allows it are built from
 * (spec 006 §2.6 "R2 delivery", ADR-0015 "R2 for images", ADR-0016; TASK-138).
 *
 * ## Why a constant and not `R2_PUBLIC_BASE_URL`
 *
 * Both of the things that need this value are decided at **build** time, and neither of them can
 * read a server variable:
 *
 *  - Every indexable page is prerendered (`revalidate = 3600` + `generateStaticParams`), so the
 *    image URLs are written into HTML by `next build`. On Railway that build is the container
 *    build, and it runs with **no credential and no `R2_*` variable in the environment** — the
 *    CI container job fails on purpose if one is present (`.github/workflows/ci.yml`, spec 001
 *    §14 A17, spec 040 §14 A1). A loader that read `process.env.R2_PUBLIC_BASE_URL` would
 *    therefore have nothing to read exactly where the URLs are produced.
 *  - The CSP is a per-environment constant emitted from `next.config.ts`'s `headers()` and baked
 *    into the same artefact (`src/lib/csp.ts`). An origin resolved differently at build and at
 *    ISR-revalidation time would put URLs on the page that the page's own policy blocks — the
 *    one failure mode neither half can be tested into safety afterwards.
 *
 * So the origin is a committed value, like `VERCEL_LIVE_ORIGIN` and `GOOGLE_TAG_MANAGER_ORIGIN`
 * in `src/lib/csp.ts`: a public host, in the diff, where a reviewer can see it change. It is not
 * a secret — `.env.example` annotates it "not secret" and it appears in the `src` of every
 * photograph on the site. `R2_PUBLIC_BASE_URL` stays in the environment contract for the tooling
 * that writes to the bucket, and `scripts/media-upload.ts` **fails if the two disagree**, so the
 * "single configuration point" is enforced rather than merely intended.
 *
 * **Where that enforcement is not.** `R2_PUBLIC_BASE_URL` is required at runtime (`lib/env.ts`
 * refuses to boot without it) but nothing at runtime compares it to this constant — only the
 * upload script does, and only when it runs. Today that is harmless, because no request path
 * reads the variable at all: every image URL on every page comes from here, at build time. It
 * would stop being harmless the day something server-side starts building an image URL from the
 * environment, and the fix then is to make *that* read this constant rather than to add a check
 * (`/review 94` round 2 nit).
 *
 * ## The host, and why it is this one
 *
 * `media.flowersoverseas.com`, a Cloudflare **custom domain** on the `flowersoverseas-media`
 * bucket (founder action, 2026-09-22). It replaced the `pub-*.r2.dev` development URL this task
 * shipped against, and the swap was the one line below plus nothing else — which is the whole
 * reason the value is in one place. The bucket's jurisdiction still reads European Union, so
 * ADR-0015 holds; verified serving over HTTP/2 with `cache-control: public, max-age=31536000,
 * immutable` on the objects.
 *
 * Three things the move bought, in the order they matter:
 *
 *  - **`r2.dev` is rate-limited and Cloudflare does not recommend it for production traffic.**
 *    That ceiling is gone.
 *  - **It is on the site's own Cloudflare zone**, so the handshake the hero image waits for is
 *    cheaper than a handshake to a third-party edge — see `src/lib/media-headers.ts` for the LCP
 *    measurement that made this urgent.
 *  - **`img-src` names a subdomain of our own site** instead of an unrelated third party, which
 *    is what ADR-0016 prefers. It is still a *separate origin*, so it is still a cross-origin
 *    fetch and the `preconnect` hint is still correct.
 *
 * **Still open:** the bucket's `r2.dev` public development URL serves the same objects and is
 * still enabled. Two front doors to the same bytes, one of them rate-limited and unwatched, is a
 * thing to close — a founder action in the Cloudflare dashboard, recommended in
 * `docs/tasks/TASK-138.md` and `docs/runbooks/imagery.md`, not taken here.
 */

/**
 * Where derived image variants are served from. No trailing slash: a URL is
 * `${MEDIA_ORIGIN}/${objectKey}` and the separator belongs to the join, not to the origin.
 */
export const MEDIA_ORIGIN = "https://media.flowersoverseas.com";

/**
 * The bucket's `media/` key space, as a path on the site's own origin (TASK-650; orchestrator under
 * the founder's delegated approval, 2026-12-11, widening option (a) of 2026-10-03:
 * `docs/decisions/2026-12-11-lcp-image-site-origin.md`).
 *
 * A page's **one** `priority` image (its LCP element: the v3 home's and a listing's first card,
 * the product page's first photograph) is asked for at `/media/{key}` on this origin, and
 * `mediaProxyRewriteRules()` answers it from `${MEDIA_ORIGIN}/media/{key}`: the same object, so no
 * byte is committed, behind the same `/media/*` immutable `Cache-Control` rule, so Cloudflare
 * keeps it at the edge. Why: CI's Lighthouse simulates a second origin as a fresh DNS lookup, TCP
 * and TLS handshake that no `preconnect` shortens, and that chain alone put every page whose LCP
 * element is a bucket photograph at 2 001-2 349 ms against the 2 000 ms budget (findings LH-3,
 * `docs/tasks/TASK-650.md`). Every other photograph stays on the bucket.
 */
export const MEDIA_PROXY_PATH = "/media/";

/**
 * The site-origin URL of a bucket URL in the `media/` key space; any other URL unchanged (a
 * committed `hero` path is already on this origin, and a test's fake loader URL is not ours to
 * move). Applied to the URL the loader in force returned, so a swapped loader still owns every URL.
 */
export function siteOriginMediaUrl(url: string): string {
  return url.startsWith(`${MEDIA_ORIGIN}${MEDIA_PROXY_PATH}`)
    ? url.slice(MEDIA_ORIGIN.length)
    : url;
}

/**
 * `/media/:path*` → `${MEDIA_ORIGIN}/media/:path*`, in `next.config.ts`'s `rewrites()` shape, for
 * `afterFiles`: after `public/` (so the committed `hero` ladder is still served from the
 * repository) and before the dynamic routes (so no `[locale]/…` route claims a three-segment media
 * path). Fresh objects on every call.
 */
export function mediaProxyRewriteRules(): {
  source: string;
  destination: string;
}[] {
  return [
    {
      source: `${MEDIA_PROXY_PATH}:path*`,
      destination: `${MEDIA_ORIGIN}${MEDIA_PROXY_PATH}:path*`,
    },
  ];
}

/**
 * The seed crop slots (`seed/schema/media.ts`'s `mediaSlots`) whose variants are **not** served
 * from `MEDIA_ORIGIN` but from the site's own origin, committed under `public/media/`.
 *
 * One slot, and it is a founder decision rather than a tuning knob (2026-10-03, option (a), on
 * `docs/tasks/TASK-138.md`'s LCP escalation): `hero` is the home page's LCP image on every locale
 * home, and with it on the bucket CI measured LCP at 2 029–2 144 ms against the 2 000 ms budget —
 * the connection to a second origin sits on the LCP critical path, and neither the `preconnect`
 * hint nor edge caching closed the gap. Every other photograph stays on the bucket, which is what
 * keeps the committed bytes at one asset's ladder and lets the rest of the catalogue be
 * photographed at all.
 *
 * It lives here, beside the origin, because two very different readers need the same list and
 * this file imports nothing: `src/modules/ui/media/loader.ts` routes URLs by it, and the seed
 * gates (`seed/budgets.ts` → `seed:check`, `pnpm media:variants --check`) use it to decide which
 * variants must be committed and what the committed-bytes cap measures. A second copy of the list
 * in either place is how the page would ask this origin for a file nobody committed.
 */
export const SITE_ORIGIN_MEDIA_SLOTS = ["hero"] as const;

/**
 * The URL of one stored object, from the **manifest's own** `objectKey`
 * (`seed/data/media-variants.json`). The key is passed in and never derived here: a second key
 * convention in the loader is how a URL and the object it addresses drift apart, and a 404 on a
 * variant is a photograph that silently becomes a placeholder.
 *
 * It throws on a key it would otherwise have to repair. A leading slash would produce a double
 * slash that R2 treats as a different (absent) key, and an empty key would address the bucket
 * root; both are bugs in the caller, and quietly fixing either would hide the bug behind an image
 * that loads until the day it does not.
 */
export function mediaUrl(objectKey: string): string {
  if (objectKey === "" || objectKey.startsWith("/")) {
    throw new Error(
      `object key \`${objectKey}\` is not a stored key: keys come from the variant manifest and have no leading slash (spec 006 §2.6)`,
    );
  }
  return `${MEDIA_ORIGIN}/${objectKey}`;
}
