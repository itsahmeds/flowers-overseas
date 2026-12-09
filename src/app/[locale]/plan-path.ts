/**
 * @purpose The plan page's own child segment per locale: read by its route and by `[segment]/[child]`
 * @spec 049
 *
 * Its own file, apart from `./plan-route.tsx`, because that one imports the plan page and its buy
 * form: `[segment]/[child]` imports this to leave plan pages out of its static params (TASK-566),
 * and must not reach the form's client module while doing so.
 */
import { localePath } from "@/modules/i18n";

/** The plan page's last segment in `locale` (`flower-subscription`, `blumen-abo`, …). */
export function planChildOf(locale: string): string {
  return localePath(locale, "plan").split("/")[2] ?? "";
}
