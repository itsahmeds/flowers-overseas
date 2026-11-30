/**
 * The founder alerts' env resolvers: the florist application's (spec 011 §2 "The founder alert",
 * §12; TASK-213) and the business enquiry's (spec 048 §2 "The founder alert", §13 Q7; TASK-479).
 * Each is optional at boot and resolved at use, like `trustpilotAfsAddress()`. Kept out of
 * `env.schema.ts`, which the browser bundle reaches through `env.client.ts`; read through the
 * `@/lib/env` barrel.
 */
import {
  EnvValidationError,
  type EnvSource,
  appEnvironment,
  serverEnvSchema,
} from "./env.schema";

export const FLORIST_APPLICATIONS_NOTIFY_EMAIL_KEY =
  "FLORIST_APPLICATIONS_NOTIFY_EMAIL" as const;

export const BUSINESS_ENQUIRIES_NOTIFY_EMAIL_KEY =
  "BUSINESS_ENQUIRIES_NOTIFY_EMAIL" as const;

type NotifyEmailKey =
  | typeof FLORIST_APPLICATIONS_NOTIFY_EMAIL_KEY
  | typeof BUSINESS_ENQUIRIES_NOTIFY_EMAIL_KEY;

/**
 * The address `key` names, or `undefined` when unset. A value that is not an address throws
 * naming the key and no value.
 */
function notifyEmail(
  key: NotifyEmailKey,
  source: EnvSource,
): string | undefined {
  const parsed = serverEnvSchema.shape[key].safeParse(source[key]);
  if (parsed.success) return parsed.data;
  let environment: ReturnType<typeof appEnvironment>;
  try {
    environment = appEnvironment(source);
  } catch {
    environment = "development";
  }
  throw new EnvValidationError(
    [{ key, message: "must be an email address" }],
    environment,
  );
}

/** The address each stored florist application is emailed to, or `undefined` when unset. */
export function floristApplicationsNotifyEmail(
  source: EnvSource,
): string | undefined {
  return notifyEmail(FLORIST_APPLICATIONS_NOTIFY_EMAIL_KEY, source);
}

/** The address each stored business enquiry is emailed to, or `undefined` when unset. */
export function businessEnquiriesNotifyEmail(
  source: EnvSource,
): string | undefined {
  return notifyEmail(BUSINESS_ENQUIRIES_NOTIFY_EMAIL_KEY, source);
}
