# Runbook: site down or a key page failing

| Field | Value |
|---|---|
| Severity | P1 (`site.down`), P2 (`site.page_failing`), P3 (`search.slow`) |
| Detect | The worker's probes every minute through `APP_BASE_URL` (`fo-probe/1`); Sentry's issue rule (more than 20 in 5 minutes) emails the Pushover P2 alias |
| Owner | founder (on-call) |
| Spec | 025 §5.7 row 1 |
| Last tested | none yet (fill at the Phase 1 gate) |

Every alert opens `/admin/alerts/{alertId}` from its push or email. The alert page shows the
order reference or the component, the act-by time, the context and every push and email sent.
No alert carries a name, an address, a phone, an email or a card message: find a person through
the order in admin.

## Symptom

- <a id="site-down"></a>**`site.down`** (P1): `/api/health` failed, or two or more probe URLs failed, on two runs in a row. Buyers may see errors or nothing at all.
- <a id="site-page-failing"></a>**`site.page_failing`** (P2): one probe URL (the context's `probe`: `home`, `sitemap`, `corridor` or `product`) failed on two runs in a row. A broken `/sitemap.xml` for a night costs crawl budget.
- <a id="search-slow"></a>**`search.slow`** (P3): site search answered slower than its budget. Search still works; it is a warning about the database or the index.
- A Sentry spike email (the issue rule): real buyers hit server errors.

## Check

1. Open `https://flowersoverseas.com/api/health`: is it 200, and which `commit` does it name?
2. Railway, `web` service, Deployments: did a deploy start or crash just before the alert?
3. Cloudflare status page and the zone's Analytics: is Cloudflare itself degraded, or only our origin?
4. Sentry, newest issue in production: one error repeating, or many?
5. For `site.page_failing`, open the failing URL from the context's `probe` key yourself, in a private window.
6. For `search.slow`, read the Neon console's load for the same minutes (`database-limits.md`).

## Fix

1. A bad deploy: roll back (`rollback.md`), then fix forward in a task.
2. A stuck process with a good deploy: restart `web` in Railway.
3. A cached error page: purge the URL in Cloudflare (Caching, Purge by URL).
4. Railway's region down: follow `host-failover.md`.
5. `/sitemap.xml` or `robots.txt` wrong: `sitemap-or-robots-broken.md`; hreflang or canonical wrong:
   `hreflang-regression.md`.
6. `search.slow` alone: nothing urgent; if it repeats for a day, open a task to look at the search
   query plan.
The monitor resolves `site.down` and `site.page_failing` itself after two clean runs.

## Contact

Railway support and Cloudflare status (`contacts.md`).

## After

Write the five-line incident note in `docs/releases/incidents.md`: what happened, when it
started and ended, who or what was affected (order ids only), the cause, and the follow-up task.
Resolve the alert in `/admin/alerts` with the resolution that fits (Fixed, False alarm or
Accepted risk) unless the monitor already resolved it. Fill "Last tested" above when this
runbook was used or rehearsed.
