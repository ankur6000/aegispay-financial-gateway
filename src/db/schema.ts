import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  role: text('role').notNull().default('RISK_ANALYST'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const accounts = pgTable(
  'accounts',
  {
    id: serial('id').primaryKey(),
    ownerUid: text('owner_uid').notNull(),
    accountCode: text('account_code').notNull(),
    accountName: text('account_name').notNull(),
    accountType: text('account_type').notNull(), // ASSET | LIABILITY | REVENUE | ESCROW | CLEARING
    currency: text('currency').notNull().default('INR'),
    balanceCents: bigint('balance_cents', { mode: 'number' }).notNull().default(0),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('accounts_owner_code_idx').on(table.ownerUid, table.accountCode),
  ],
);

export const journalEntries = pgTable(
  'journal_entries',
  {
    id: serial('id').primaryKey(),
    snowflakeId: text('snowflake_id').notNull().unique(),
    ownerUid: text('owner_uid').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    merchantId: text('merchant_id').notNull(),
    cardholderId: text('cardholder_id').notNull(),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    currency: text('currency').notNull().default('INR'),
    status: text('status').notNull().default('SETTLED'), // SETTLED | ESCROW_HOLD | CHALLENGE_3DS | BLOCKED
    riskScore: numeric('risk_score', { precision: 5, scale: 4 }).notNull().default('0.0000'),
    shardId: integer('shard_id').notNull().default(0),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('journal_owner_idem_idx').on(table.ownerUid, table.idempotencyKey),
    index('journal_owner_created_idx').on(table.ownerUid, table.createdAt),
  ],
);

export const ledgerPostings = pgTable(
  'ledger_postings',
  {
    id: serial('id').primaryKey(),
    journalEntryId: integer('journal_entry_id')
      .references(() => journalEntries.id, { onDelete: 'cascade' })
      .notNull(),
    accountId: integer('account_id')
      .references(() => accounts.id)
      .notNull(),
    direction: text('direction').notNull(), // DEBIT | CREDIT
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    balanceAfterCents: bigint('balance_after_cents', { mode: 'number' }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('postings_journal_idx').on(table.journalEntryId)],
);

export const idempotencyRecords = pgTable(
  'idempotency_records',
  {
    id: serial('id').primaryKey(),
    ownerUid: text('owner_uid').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    requestHash: text('request_hash').notNull(),
    responseStatus: integer('response_status').notNull(),
    responseBody: jsonb('response_body').$type<Record<string, unknown>>().notNull(),
    locked: boolean('locked').notNull().default(false),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idem_owner_key_idx').on(table.ownerUid, table.idempotencyKey),
  ],
);

export const disputes = pgTable(
  'disputes',
  {
    id: serial('id').primaryKey(),
    disputeRef: text('dispute_ref').notNull().unique(),
    ownerUid: text('owner_uid').notNull(),
    journalEntryId: integer('journal_entry_id').references(() => journalEntries.id),
    snowflakeId: text('snowflake_id').notNull(),
    reasonCode: text('reason_code').notNull(),
    riskScore: numeric('risk_score', { precision: 5, scale: 4 }).notNull(),
    recommendedAction: text('recommended_action').notNull(), // AUTO_SETTLE | TRIGGER_3DS_CHALLENGE | DETERMINISTIC_ESCROW_HOLD | ESCALATE_TO_HUMAN_ANALYST
    finalDecision: text('final_decision').notNull(),
    hitlOverride: boolean('hitl_override').notNull().default(false),
    dossier: jsonb('dossier').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('disputes_owner_idx').on(table.ownerUid)],
);

export const journalRelations = relations(journalEntries, ({ many }) => ({
  postings: many(ledgerPostings),
}));

export const postingRelations = relations(ledgerPostings, ({ one }) => ({
  journalEntry: one(journalEntries, {
    fields: [ledgerPostings.journalEntryId],
    references: [journalEntries.id],
  }),
  account: one(accounts, {
    fields: [ledgerPostings.accountId],
    references: [accounts.id],
  }),
}));
