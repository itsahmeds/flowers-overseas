/**
 * Drizzle definitions for identity — `users`, `accounts`, `sessions`, `verification_tokens` and
 * `user_role` (spec 002 §5.1 "`auth`", §13 Q1; `plan/11` §1; migration `0010_auth.sql`;
 * TASK-022).
 *
 * Auth.js v5's Drizzle adapter is given these tables (`DrizzleAdapter(db, { usersTable:
 * users, accountsTable: accounts, sessionsTable: sessions, verificationTokensTable:
 * verificationTokens })`) and binds to their **property** names, which are exactly the adapter's
 * (`id`, `name`, `email`, `emailVerified`, `image`; `userId`, `type`, `provider`,
 * `providerAccountId`, `refresh_token`, `access_token`, `expires_at`, `token_type`, `scope`,
 * `id_token`, `session_state`; `sessionToken`, `expires`; `identifier`, `token`). Rename none of
 * them. The SQL column names are this schema's snake case. T-35 drives the round trip.
 */
import { sql } from "drizzle-orm";
import {
  char,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { timestamps } from "./i18n.ts";

/** `user_role.role` — the admin sub-roles of `plan/11` §1. */
export const adminRoles = ["admin", "ops", "finance", "content"] as const;

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name"),
    email: text("email").notNull(),
    emailVerified: timestamp("email_verified", {
      withTimezone: true,
      mode: "date",
    }),
    image: text("image"),
    ...timestamps,
  },
  (table) => [
    unique("users_email_key").on(table.email),
    check(
      "users_email_check",
      sql`${table.email} = lower(${table.email}) and ${table.email} ~ '^[^[:space:]@]+@[^[:space:]@]+$'`,
    ),
  ],
);

export const accounts = pgTable(
  "accounts",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
    /** When the provider was linked (spec 018 S.7, `0059_buyer_providers`; TASK-413). */
    linkedAt: timestamp("linked_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      name: "accounts_pkey",
      columns: [table.provider, table.providerAccountId],
    }),
    index("accounts_user_id_idx").on(table.userId),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    sessionToken: text("session_token").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expires: timestamp("expires", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    /**
     * Spec 002 §14 A8.2 (`0021`, TASK-337): when the session was signed in. The adapter never
     * writes it (the default fills it, a rolling refresh moves only `expires`); spec 018's
     * erasure reads it.
     */
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("sessions_user_id_idx").on(table.userId)],
);

export const verificationTokens = pgTable(
  "verification_tokens",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    /**
     * Where a confirmed sign-in from this link lands (spec 016 §5.2 one-tap florist link;
     * `0032_sign_in_callback`; TASK-331). Null: the surface's home.
     */
    callbackPath: text("callback_path"),
  },
  (table) => [
    check(
      "verification_tokens_callback_path_check",
      sql`${table.callbackPath} ~ '^/[A-Za-z0-9/_-]{1,255}$' AND position('//' IN ${table.callbackPath}) = 0`,
    ),
    primaryKey({
      name: "verification_tokens_pkey",
      columns: [table.identifier, table.token],
    }),
  ],
);

export const userRole = pgTable(
  "user_role",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ name: "user_role_pkey", columns: [table.userId, table.role] }),
    check(
      "user_role_role_check",
      sql.raw(`role in (${adminRoles.map((r) => `'${r}'`).join(", ")})`),
    ),
  ],
);

/**
 * A provider sign-in whose email the provider does not vouch for (spec 018 §14
 * A-founder-2026-10-25a S.3 item 4, S.7; `0059_buyer_providers`; TASK-413): hashes only, one
 * hour, linked when the emailed link is confirmed in the same browser. RLS: `system` only.
 */
export const authPendingLink = pgTable(
  "auth_pending_link",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    cookieHash: char("cookie_hash", { length: 64 }).notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    identifierHash: char("identifier_hash", { length: 64 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
  },
  (table) => [
    unique("auth_pending_link_cookie_hash_key").on(table.cookieHash),
    check(
      "auth_pending_link_provider_check",
      sql`${table.provider} IN ('google', 'apple')`,
    ),
  ],
);

/**
 * An address a signed-in buyer asked to add to the account (spec 018 S.4, S.7;
 * `0059_buyer_providers`): the token's hash, one hour, single use. RLS: `system` only.
 */
export const buyerEmailClaim = pgTable(
  "buyer_email_claim",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    emailNormalised: text("email_normalised").notNull(),
    tokenHash: char("token_hash", { length: 64 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [
    unique("buyer_email_claim_token_hash_key").on(table.tokenHash),
    index("buyer_email_claim_user_id_idx").on(table.userId),
  ],
);
