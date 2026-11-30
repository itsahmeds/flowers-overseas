/**
 * Whether the business page draws its form (spec 048 §2 "The form switch"; AC-14; TASK-479).
 *
 * `business.enquiry_form`, global, read through spec 012's flag reader (60 s in process). A flag
 * that cannot be read answers **off**: no seed row yet (`FlagNotSeededError`, before migration
 * 0055), or no database (a build with no connection). Off is the safe answer on both sides: the
 * page shows the phone and WhatsApp block, and the action writes nothing. A flip in
 * `/admin/flags` dirties the page's `business` tag, so the next request renders the new state.
 */
import { isEnabled } from "@/lib/flags";
import { logger } from "@/lib/logger";

export async function businessFormOpen(
  read: () => Promise<boolean> = () => isEnabled("business.enquiry_form"),
): Promise<boolean> {
  try {
    return await read();
  } catch (error) {
    logger.warn(
      { error_name: error instanceof Error ? error.name : "unknown" },
      "business.form_flag_unreadable",
    );
    return false;
  }
}
