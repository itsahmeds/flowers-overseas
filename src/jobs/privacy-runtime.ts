/**
 * The production wiring of the privacy jobs (spec 018 §5.2;
 * TASK-345): the `system` context, R2's private bucket, the mailer, the site origin, the founder
 * alert and the review cache tags. Read at call time; nothing reads the environment at import.
 */
import { logger } from "../lib/logger";
import { systemAccountRunner } from "../modules/customers";
import { getMailer } from "../modules/notifications";
import { raiseLegacyAlert } from "../modules/ops";
import {
  type PrivacyJobDeps,
  type PrivateStore,
  resumeWaitingErasures,
  runPrivacyErase,
  runPrivacyExport,
  runPrivacySlaCheck,
} from "./privacy";

/** R2's private bucket, or `undefined` while it is not configured. */
export async function optionalPrivateStore(): Promise<
  PrivateStore | undefined
> {
  try {
    const { R2Storage, r2EnvironmentFrom } = await import("../lib/storage-r2");
    const r2 = r2EnvironmentFrom(process.env);
    if (r2.privateBucket === undefined) return undefined;
    return { storage: new R2Storage(r2.config), bucket: r2.privateBucket };
  } catch {
    return undefined;
  }
}

async function invalidateReviews(tags: readonly string[]): Promise<void> {
  const { invalidate } = await import("../lib/cache");
  await invalidate([...tags]);
}

async function productionDeps(job: string): Promise<PrivacyJobDeps> {
  const store = await optionalPrivateStore();
  return {
    system: systemAccountRunner(job),
    now: new Date(),
    ...(store === undefined ? {} : { store }),
    mailer: getMailer(),
    origin: (process.env["NEXT_PUBLIC_SITE_URL"] ?? "").replace(/\/+$/u, ""),
    alert: (alert, fields) => {
      raiseLegacyAlert(alert, fields);
    },
  };
}

export async function runPrivacyExportJob(requestId: string): Promise<void> {
  await runPrivacyExport(requestId, await productionDeps("privacy.export"));
}

export async function runPrivacyEraseJob(requestId: string): Promise<void> {
  const tags: string[] = [];
  const deps = await productionDeps("privacy.erase");
  await runPrivacyErase(requestId, {
    ...deps,
    onReviewsRedacted: (redacted) => tags.push(...redacted),
  });
  if (tags.length > 0) await invalidateReviews(tags);
}

export async function runPrivacySlaCheckJob(): Promise<void> {
  const due = await runPrivacySlaCheck(
    await productionDeps("privacy.sla_check"),
  );
  logger.info(
    { job: "privacy.sla_check", due: due.length },
    "privacy.sla_check",
  );
}

/** `privacy.resume {}`: the waiting erasures, in one `system` transaction. */
export async function runPrivacyResumeJob(): Promise<void> {
  const deps = await productionDeps("privacy.resume");
  const tags: string[] = [];
  const completed = await deps.system((db) =>
    resumeWaitingErasures(db, {
      ...deps,
      onReviewsRedacted: (redacted) => tags.push(...redacted),
    }),
  );
  logger.info({ job: "privacy.resume", completed }, "privacy.resume");
  if (tags.length > 0) await invalidateReviews(tags);
}
