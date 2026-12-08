/**
 * @purpose The referrer policy of every sign-in page: origin-only Referer, real Origin on the form POST (QA-01..03)
 * @spec 012
 *
 * The admin confirm page, the florist surface and the buyer account carry a sign-in form, and the
 * confirm pages carry the emailed `?t=` token in their address (spec 012 AC-9, spec 011 §5.3,
 * spec 018 §5.4; TASK-530). Under `strict-origin` a `Referer` names the origin only, so the token
 * never leaves in one, and a browser still sends the page's own origin in `Origin` on a
 * same-origin form `POST`, which `sameOrigin()` (the CSRF check) requires. Under `no-referrer` the
 * browser sends `Origin: null` on that `POST` (Fetch, "append a request `Origin` header") and the
 * check refused every sign-in from a browser. Node-runnable: `next.config.ts` reads it through
 * `src/lib/transactional-headers.ts`.
 */
export const SIGN_IN_REFERRER_POLICY = "strict-origin";
