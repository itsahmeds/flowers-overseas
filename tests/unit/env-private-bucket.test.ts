/**
 * `R2_PRIVATE_BUCKET` in the env contract (spec 011 §12; TASK-567, the ruling on TASK-216's
 * escalation): required where the florist inbox is on (`staging`, `production`), at server start
 * (`validateRuntimeEnv`) and in Railway's key set (`compareVariableKeys`); optional elsewhere
 * (`development`, `test`, a PR `preview`). Every issue names the key and never the value.
 */
import { describe, expect, it } from "vitest";

import {
  FLORIST_INBOX_ENVIRONMENTS,
  R2_PRIVATE_BUCKET_KEY,
  floristInboxOn,
} from "../../src/lib/env.private-bucket.ts";
import { validateRuntimeEnv } from "../../src/lib/env.schema.ts";
import {
  compareVariableKeys,
  REQUIRED_VARIABLE_KEYS,
} from "../../src/lib/railway.ts";

const BUCKET = "fo-private-bucket-test";

/** The boot issues about the private bucket only, in `environment`, with `value` (or none). */
function bucketIssues(environment: string, value?: string) {
  return validateRuntimeEnv({
    APP_ENV: environment,
    ...(value === undefined ? {} : { [R2_PRIVATE_BUCKET_KEY]: value }),
  }).issues.filter((issue) => issue.key === R2_PRIVATE_BUCKET_KEY);
}

describe("R2_PRIVATE_BUCKET where the florist inbox is on (TASK-567)", () => {
  it("the inbox is on in staging and production, and nowhere else", () => {
    expect(FLORIST_INBOX_ENVIRONMENTS).toEqual(["staging", "production"]);
    expect(
      ["development", "test", "preview", "staging", "production"].filter(
        floristInboxOn,
      ),
    ).toEqual(["staging", "production"]);
  });

  it.each(["staging", "production"])(
    "%s refuses to start without it, and with a blank value, naming the key only",
    (environment) => {
      const expected = [
        {
          key: R2_PRIVATE_BUCKET_KEY,
          message: `is required in ${environment}: the florist inbox stores delivery photos in the private bucket (spec 011 §12). Create the bucket and set its name.`,
        },
      ];
      expect(bucketIssues(environment)).toEqual(expected);
      expect(bucketIssues(environment, "   ")).toEqual(expected);
      expect(bucketIssues(environment, BUCKET)).toEqual([]);
    },
  );

  it.each(["development", "test", "preview"])(
    "%s starts with or without it",
    (environment) => {
      expect(bucketIssues(environment)).toEqual([]);
      expect(bucketIssues(environment, BUCKET)).toEqual([]);
    },
  );

  it.each(["staging", "production"])(
    "railway:check reports it missing on %s, and accepts it there",
    (environment) => {
      expect(
        compareVariableKeys(REQUIRED_VARIABLE_KEYS, environment).missing,
      ).toEqual([R2_PRIVATE_BUCKET_KEY]);
      expect(
        compareVariableKeys(
          [...REQUIRED_VARIABLE_KEYS, R2_PRIVATE_BUCKET_KEY],
          environment,
        ),
      ).toEqual({ missing: [], unexpected: [], ok: true });
    },
  );

  it("railway:check accepts a PR environment with or without it", () => {
    const required = REQUIRED_VARIABLE_KEYS.filter((key) =>
      compareVariableKeys([], "pr-1").missing.includes(key),
    );
    expect(compareVariableKeys(required, "pr-1").ok).toBe(true);
    expect(
      compareVariableKeys([...required, R2_PRIVATE_BUCKET_KEY], "pr-1"),
    ).toEqual({ missing: [], unexpected: [], ok: true });
  });
});
