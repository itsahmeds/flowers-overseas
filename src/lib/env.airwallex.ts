/**
 * The Airwallex group (spec 014 §5.2 "Environment variables", AC-10; TASK-500). Pure, with no
 * `node:` import, so `validateRuntimeEnv()` runs it at server start.
 *
 * Four keys, all or none: `AIRWALLEX_ENV` (`demo` | `prod`), `AIRWALLEX_CLIENT_ID`,
 * `AIRWALLEX_API_KEY` (SECRET) and `AIRWALLEX_WEBHOOK_SECRET` (SECRET). A partial set is refused;
 * `prod` is refused in every `APP_ENV` but `production`, and `demo` in `production`. With none
 * set, `airwallexConfig()` is `null`: no Airwallex step registers and the processor stays Stripe.
 * Every issue names the key, never a value.
 */
import { providerValue, type ProviderEnvSource } from "./env.providers.ts";

export const AIRWALLEX_ENV_KEY = "AIRWALLEX_ENV";

export const AIRWALLEX_KEYS = [
  AIRWALLEX_ENV_KEY,
  "AIRWALLEX_CLIENT_ID",
  "AIRWALLEX_API_KEY",
  "AIRWALLEX_WEBHOOK_SECRET",
] as const;

export interface AirwallexEnvConfig {
  readonly environment: "demo" | "prod";
  readonly clientId: string;
  readonly apiKey: string;
  readonly webhookSecret: string;
}

export interface AirwallexEnvIssue {
  readonly key: string;
  readonly message: string;
}

/**
 * The issues of the group in `appEnv` (the resolved `APP_ENV`). None when all four are absent.
 */
export function airwallexEnvIssues(
  source: ProviderEnvSource,
  appEnv: string,
): AirwallexEnvIssue[] {
  const present = AIRWALLEX_KEYS.filter(
    (key) => providerValue(source, key) !== undefined,
  );
  if (present.length === 0) return [];
  if (present.length < AIRWALLEX_KEYS.length) {
    return AIRWALLEX_KEYS.filter((key) => !present.includes(key)).map(
      (key) => ({
        key,
        message:
          "must be set: the four AIRWALLEX_* keys are all or none (spec 014 AC-10).",
      }),
    );
  }
  const mode = providerValue(source, AIRWALLEX_ENV_KEY);
  if (mode !== "demo" && mode !== "prod") {
    return [
      {
        key: AIRWALLEX_ENV_KEY,
        message: "must be `demo` or `prod` (spec 014 §5.2).",
      },
    ];
  }
  if (mode === "prod" && appEnv !== "production") {
    return [
      {
        key: AIRWALLEX_ENV_KEY,
        message: `must not be \`prod\` in ${appEnv}: production credentials belong to production only (spec 014 AC-10). Use \`demo\`.`,
      },
    ];
  }
  if (mode === "demo" && appEnv === "production") {
    return [
      {
        key: AIRWALLEX_ENV_KEY,
        message:
          "must not be `demo` in production: production takes real payments (spec 014 AC-10). Use `prod`.",
      },
    ];
  }
  return [];
}

/** The group as the adapter takes it, or `null` when it is absent or refused. */
export function airwallexConfig(
  source: ProviderEnvSource,
  appEnv: string,
): AirwallexEnvConfig | null {
  if (airwallexEnvIssues(source, appEnv).length > 0) return null;
  const mode = providerValue(source, AIRWALLEX_ENV_KEY);
  const clientId = providerValue(source, "AIRWALLEX_CLIENT_ID");
  const apiKey = providerValue(source, "AIRWALLEX_API_KEY");
  const webhookSecret = providerValue(source, "AIRWALLEX_WEBHOOK_SECRET");
  if (
    (mode !== "demo" && mode !== "prod") ||
    clientId === undefined ||
    apiKey === undefined ||
    webhookSecret === undefined
  ) {
    return null;
  }
  return { environment: mode, clientId, apiKey, webhookSecret };
}
