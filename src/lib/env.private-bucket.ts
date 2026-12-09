/**
 * `R2_PRIVATE_BUCKET` in the env contract (spec 011 §12, "required where the inbox runs";
 * TASK-567, the orchestrator's ruling of 2026-12-09 on TASK-216's escalation).
 *
 * The florist inbox stores every delivery photo in the private bucket (`src/modules/orders/photo/
 * store.ts` refuses to write anywhere else), so an environment whose inbox is on and has no bucket
 * would accept an order and then fail at the photo. The key is therefore **required** where the
 * inbox is on, `FLORIST_INBOX_ENVIRONMENTS`: `staging` (the demo calls) and `production` (the live
 * shops). Elsewhere (`development`, `test`, a PR `preview`) the inbox runs on fakes and the key
 * stays optional, absent meaning off. Enforced at server start by `validateRuntimeEnv()` and, on
 * Railway's key set, by `compareVariableKeys()` (`src/lib/railway.ts`).
 *
 * Pure, with no `node:` import and no schema import, so `env.schema.ts` and the plain-`node`
 * `railway:check` can both use it. Every issue names the key, never a value.
 */

/** The private media bucket's variable. Read by `r2EnvironmentFrom()` (`storage-r2.ts`). */
export const R2_PRIVATE_BUCKET_KEY = "R2_PRIVATE_BUCKET";

/** The environments whose florist inbox is on, and which therefore need the private bucket. */
export const FLORIST_INBOX_ENVIRONMENTS: readonly string[] = [
  "staging",
  "production",
];

/** True where the florist inbox is on (`staging`, `production`). */
export function floristInboxOn(environment: string): boolean {
  return FLORIST_INBOX_ENVIRONMENTS.includes(environment);
}

export interface PrivateBucketEnvIssue {
  readonly key: string;
  readonly message: string;
}

/** The boot issue for an environment whose inbox is on and whose private bucket is unset. */
export function privateBucketEnvIssues(
  source: Readonly<Record<string, string | undefined>>,
  environment: string,
): PrivateBucketEnvIssue[] {
  const value = source[R2_PRIVATE_BUCKET_KEY];
  if (!floristInboxOn(environment) || (value ?? "").trim() !== "") return [];
  return [
    {
      key: R2_PRIVATE_BUCKET_KEY,
      message: `is required in ${environment}: the florist inbox stores delivery photos in the private bucket (spec 011 §12). Create the bucket and set its name.`,
    },
  ];
}
