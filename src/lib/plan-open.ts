/**
 * Is monthly flowers open for a destination: its `subscriptions.open` flag (spec 049 §5.1, §12;
 * AC-1, AC-8; TASK-482). A flag that cannot be read (no database at build, no seeded row) counts
 * as off, so the plan page is a 404 and the start route refuses: nothing goes on sale by accident.
 */
import { isEnabled } from "./flags";
import { logger } from "./logger";

export async function planOpen(
  countryIso: string,
  read: typeof isEnabled = isEnabled,
): Promise<boolean> {
  try {
    return await read("subscriptions.open", {
      kind: "country",
      ref: countryIso,
    });
  } catch {
    logger.warn(
      { event: "subscriptions.flag_unread", country_iso: countryIso },
      "subscriptions.open unread; the plan is not sold",
    );
    return false;
  }
}
