/**
 * Admin country URLs (spec 012b §2.8 `/admin/countries/[iso2]`; spec 024 §5.2 "Ops alert
 * templates"; TASK-499).
 *
 * Admin's own module, so the one place outside `src/app/admin/` that names an admin country path
 * (spec 012 AC-6: no public source names `/admin`). The founder's capacity emails (A2, A3) link
 * here; the country's calendar is reached from this page.
 */
import { z } from "zod";

/** A country's admin page: the ISO code only. */
export function countryAdminHref(iso2: string): string {
  return `/admin/countries/${z
    .string()
    .regex(/^[A-Z]{2}$/u)
    .parse(iso2)}`;
}
