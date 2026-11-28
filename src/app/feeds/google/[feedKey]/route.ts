/**
 * `GET /feeds/google/{feedKey}.xml`: one destination's Google Merchant feed in one page locale
 * (spec 046 §2, §5.2, AC-1; TASK-453). Thin: parse the key, build, serialise. A malformed or
 * ineligible key is a 404; every eligible feed is a valid document, with zero items until the flag,
 * the indexing environment and a real checkout all allow them.
 *
 * `force-dynamic` with an explicit edge `Cache-Control`, as the sitemap routes: the environment
 * decides what is announced, and `urlsForTag('catalog:{iso2}')` / `urlsForTag('sitemap')` purge
 * the URL with the product pages (§5.4). There is no way to reach the admin preview from here.
 */
import { GOOGLE_FEED_HEADERS, servedGoogleFeed } from "@/lib/merchant-feed";
import { googleFeedDocument } from "@/modules/catalog";
import { deploymentDescriptor, googleFeedXml } from "@/modules/seo";

export const dynamic = "force-dynamic";

const NOT_FOUND = 404;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ feedKey: string }> },
): Promise<Response> {
  const feedKey = /^(.+)\.xml$/u.exec((await params).feedKey)?.[1];
  if (feedKey === undefined) return new Response(null, { status: NOT_FOUND });

  const deployment = deploymentDescriptor(process.env);
  const build = await servedGoogleFeed(feedKey, deployment);
  if (build === undefined) return new Response(null, { status: NOT_FOUND });

  return new Response(googleFeedXml(googleFeedDocument(build, deployment)), {
    headers: GOOGLE_FEED_HEADERS,
  });
}
