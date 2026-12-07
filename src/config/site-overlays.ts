/**
 * The locale and site-link overlays (spec 012b §2.9 "Locale and site-link switches", AC-34, AC-35;
 * TASK-304).
 *
 * Two families of flags in spec 012's registry (`feature-flags.ts`) take over two file switches
 * with no call-site change:
 *
 *  - `locale.{code}` overlays a launch locale's `shown` (`locales.data.ts`): off, the locale is
 *    not offered (switcher, menus, popup), not indexable, out of every hreflang cluster and the
 *    sitemap index, and still routed: `/de` answers 200 with `noindex` (`isLaunch` alone decides
 *    what answers, spec 003 §14 A-founder-2026-10-14c). `shown` is the field `locales.ts` names
 *    for this takeover ("spec 012's admin take it over with no caller change"). The `x-default`
 *    locale has no switch: `LocaleRegistrySchema` requires it shown.
 *  - `link.{id}` overlays a site link's `published` (`site-links.ts`), read by `isPublished()`.
 *
 * **An explicit admin decision wins; otherwise the file.** The overlay holds only the keys whose
 * global scope row exists (the founder toggled them in `/admin/flags`), so a key nobody toggled
 * keeps following the repository file, and a task that flips a file switch still takes effect.
 *
 * The snapshot is process-wide, on `globalThis` (Next compiles `instrumentation.ts` and every
 * route separately), installed at boot by `primeSiteOverlays()` (`src/modules/admin/overlays.ts`)
 * and re-installed by the toggle before it purges. A `next build` worker, where no boot hook runs,
 * installs the snapshot `pnpm build` hands it in `SITE_OVERLAY_BUILD_SNAPSHOT`. No database here
 * (`pnpm check:no-db`), and no import of the two registries, which read this file.
 */
import { z } from "zod";

/** The key prefix of a locale switch: `locale.de`. */
export const LOCALE_FLAG_PREFIX = "locale.";
/** The key prefix of a site-link switch: `link.blog`. */
export const LINK_FLAG_PREFIX = "link.";

export const SiteOverlaySchema = z
  .object({
    locales: z.record(z.string(), z.boolean()),
    links: z.record(z.string(), z.boolean()),
  })
  .strict();
export type SiteOverlay = z.infer<typeof SiteOverlaySchema>;

/** One explicit switch value as the flag tables hold it: the key and its global row. */
export const SiteOverlayRowSchema = z
  .object({ key: z.string(), enabled: z.boolean() })
  .strict();

/** The overlay of a set of switch rows; a key of neither family is ignored. */
export function siteOverlayFromRows(rows: readonly unknown[]): SiteOverlay {
  const overlay: {
    locales: Record<string, boolean>;
    links: Record<string, boolean>;
  } = {
    locales: {},
    links: {},
  };
  for (const raw of rows) {
    const { key, enabled } = SiteOverlayRowSchema.parse(raw);
    if (key.startsWith(LOCALE_FLAG_PREFIX)) {
      overlay.locales[key.slice(LOCALE_FLAG_PREFIX.length)] = enabled;
    } else if (key.startsWith(LINK_FLAG_PREFIX)) {
      overlay.links[key.slice(LINK_FLAG_PREFIX.length)] = enabled;
    }
  }
  return overlay;
}

/**
 * The query the server and `pnpm build` read the switch rows with: the global scope row of every
 * key of the two families. Its own constant so the two readers cannot drift.
 */
export const SITE_OVERLAY_QUERY = `SELECT s.flag_key AS key, s.enabled
  FROM public.feature_flag_scope s
  WHERE s.scope = 'global' AND s.scope_ref = '*'
    AND (s.flag_key LIKE 'locale.%' OR s.flag_key LIKE 'link.%')
  ORDER BY s.flag_key`;

const OVERLAY_SLOT = Symbol.for("flowers-overseas.site-overlay");
type OverlayHolder = { [OVERLAY_SLOT]?: SiteOverlay };

/** The variable `pnpm build` hands `next build`'s workers the overlay in. */
export const SITE_OVERLAY_BUILD_SNAPSHOT_ENV = "SITE_OVERLAY_BUILD_SNAPSHOT";

/** Install `overlay` for this process (boot, a toggle, a test). */
export function installSiteOverlay(overlay: SiteOverlay): void {
  (globalThis as OverlayHolder)[OVERLAY_SLOT] =
    SiteOverlaySchema.parse(overlay);
}

/** Remove the installed overlay (tests only). */
export function uninstallSiteOverlay(): void {
  delete (globalThis as OverlayHolder)[OVERLAY_SLOT];
}

function buildSnapshot(): SiteOverlay | undefined {
  if (process.env["NEXT_PHASE"] !== "phase-production-build") return undefined;
  const raw = process.env[SITE_OVERLAY_BUILD_SNAPSHOT_ENV];
  if (raw === undefined || raw === "") return undefined;
  const overlay = SiteOverlaySchema.parse(JSON.parse(raw));
  installSiteOverlay(overlay);
  return overlay;
}

/** The installed overlay, or the build's snapshot, or none. */
export function siteOverlay(): SiteOverlay | undefined {
  return (globalThis as OverlayHolder)[OVERLAY_SLOT] ?? buildSnapshot();
}

/** The admin's decision on a locale's `shown`, or `undefined` where the file decides. */
export function localeShownOverride(code: string): boolean | undefined {
  return siteOverlay()?.locales[code];
}

/** The admin's decision on a link's `published`, or `undefined` where the file decides. */
export function linkPublishedOverride(id: string): boolean | undefined {
  return siteOverlay()?.links[id];
}
