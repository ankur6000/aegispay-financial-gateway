import crypto from 'node:crypto';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  accounts,
  disputes,
  idempotencyRecords,
  journalEntries,
  ledgerPostings,
  users,
} from './schema.ts';

export async function getOrCreateUser(uid: string, email: string) {
  try {
    const result = await db
      .insert(users)
      .values({ uid, email, role: 'RISK_ANALYST' })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function ensureDefaultLedgerAccounts(ownerUid: string) {
  const defaults = [
    {
      ownerUid,
      accountCode: 'ASSET_CARDHOLDER_CLEARING',
      accountName: 'Cardholder Settlement Clearing',
      accountType: 'ASSET',
      balanceCents: 25_000_000, // ₹250,000.00
    },
    {
      ownerUid,
      accountCode: 'LIABILITY_MERCHANT_PAYABLE',
      accountName: 'Merchant Settlement Payable',
      accountType: 'LIABILITY',
      balanceCents: 10_000_000,
    },
    {
      ownerUid,
      accountCode: 'ESCROW_RISK_HOLD',
      accountName: 'Deterministic Risk Escrow Reserve',
      accountType: 'ESCROW',
      balanceCents: 2_500_000,
    },
    {
      ownerUid,
      accountCode: 'REVENUE_GATEWAY_FEES',
      accountName: 'AegisPay Interchange & Gateway Fee',
      accountType: 'REVENUE',
      balanceCents: 450_000,
    },
  ];

  try {
    for (const acct of defaults) {
      await db
        .insert(accounts)
        .values(acct)
        .onConflictDoNothing({
          target: [accounts.ownerUid, accounts.accountCode],
        });
    }
    return await db
      .select()
      .from(accounts)
      .where(eq(accounts.ownerUid, ownerUid))
      .orderBy(accounts.id);
  } catch (error) {
    console.error('Failed to ensure default ledger accounts:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export interface DoubleEntryInput {
  ownerUid: string;
  snowflakeId: string;
  idempotencyKey: string;
  merchantId: string;
  cardholderId: string;
  amountCents: number;
  currency?: string;
  status: 'SETTLED' | 'ESCROW_HOLD' | 'CHALLENGE_3DS' | 'BLOCKED';
  riskScore: number;
  shardId: number;
  metadata?: Record<string, unknown>;
}

export async function postDoubleEntryTransaction(input: DoubleEntryInput) {
  const requestHash = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        merchantId: input.merchantId,
        cardholderId: input.cardholderId,
        amountCents: input.amountCents,
        currency: input.currency ?? 'INR',
      }),
    )
    .digest('hex');

  try {
    await ensureDefaultLedgerAccounts(input.ownerUid);

    return await db.transaction(
      async (tx) => {
        const existingIdem = await tx
          .select()
          .from(idempotencyRecords)
          .where(
            and(
              eq(idempotencyRecords.ownerUid, input.ownerUid),
              eq(idempotencyRecords.idempotencyKey, input.idempotencyKey),
            ),
          )
          .for('update');

        if (existingIdem.length > 0) {
          const rec = existingIdem[0];
          if (rec.requestHash !== requestHash) {
            return {
              replayed: true,
              conflict: true,
              status: 409,
              body: { error: 'Idempotency-Key reused with mismatched payload' },
            };
          }
          return {
            replayed: true,
            conflict: false,
            status: rec.responseStatus,
            body: rec.responseBody,
          };
        }

        const feeCents = Math.max(30, Math.round(input.amountCents * 0.024));
        const netMerchantCents = Math.max(0, input.amountCents - feeCents);
        const destCode =
          input.status === 'ESCROW_HOLD' || input.status === 'BLOCKED'
            ? 'ESCROW_RISK_HOLD'
            : 'LIABILITY_MERCHANT_PAYABLE';

        const targetCodes = [
          'ASSET_CARDHOLDER_CLEARING',
          destCode,
          'REVENUE_GATEWAY_FEES',
        ];

        const lockedAccounts = await tx
          .select()
          .from(accounts)
          .where(
            and(
              eq(accounts.ownerUid, input.ownerUid),
              inArray(accounts.accountCode, targetCodes),
            ),
          )
          .orderBy(accounts.id)
          .for('update');

        const acctMap = new Map(lockedAccounts.map((a) => [a.accountCode, a]));
        const clearing = acctMap.get('ASSET_CARDHOLDER_CLEARING');
        const dest = acctMap.get(destCode);
        const feeAcct = acctMap.get('REVENUE_GATEWAY_FEES');

        if (!clearing || !dest || !feeAcct) {
          throw new Error('Ledger accounts missing for ACID posting');
        }

        // Strict double-entry postings: SUM(debits) == SUM(credits)
        const debitAmount = input.amountCents;
        const creditNet = netMerchantCents;
        const creditFee = feeCents;
        if (debitAmount !== creditNet + creditFee) {
          throw new Error('Double-entry balance invariant violated');
        }

        const [entry] = await tx
          .insert(journalEntries)
          .values({
            snowflakeId: input.snowflakeId,
            ownerUid: input.ownerUid,
            idempotencyKey: input.idempotencyKey,
            merchantId: input.merchantId,
            cardholderId: input.cardholderId,
            amountCents: input.amountCents,
            currency: input.currency ?? 'INR',
            status: input.status,
            riskScore: input.riskScore.toFixed(4),
            shardId: input.shardId,
            metadata: input.metadata ?? {},
          })
          .returning();

        const nextClearing = clearing.balanceCents - debitAmount;
        const nextDest = dest.balanceCents + creditNet;
        const nextFee = feeAcct.balanceCents + creditFee;

        await tx
          .update(accounts)
          .set({ balanceCents: nextClearing, version: clearing.version + 1 })
          .where(eq(accounts.id, clearing.id));
        await tx
          .update(accounts)
          .set({ balanceCents: nextDest, version: dest.version + 1 })
          .where(eq(accounts.id, dest.id));
        await tx
          .update(accounts)
          .set({ balanceCents: nextFee, version: feeAcct.version + 1 })
          .where(eq(accounts.id, feeAcct.id));

        await tx.insert(ledgerPostings).values([
          {
            journalEntryId: entry.id,
            accountId: clearing.id,
            direction: 'DEBIT',
            amountCents: debitAmount,
            balanceAfterCents: nextClearing,
          },
          {
            journalEntryId: entry.id,
            accountId: dest.id,
            direction: 'CREDIT',
            amountCents: creditNet,
            balanceAfterCents: nextDest,
          },
          {
            journalEntryId: entry.id,
            accountId: feeAcct.id,
            direction: 'CREDIT',
            amountCents: creditFee,
            balanceAfterCents: nextFee,
          },
        ]);

        const responseBody = {
          journalEntry: entry,
          invariantVerified: true,
          debitsCents: debitAmount,
          creditsCents: creditNet + creditFee,
        };

        await tx.insert(idempotencyRecords).values({
          ownerUid: input.ownerUid,
          idempotencyKey: input.idempotencyKey,
          requestHash,
          responseStatus: 201,
          responseBody,
          locked: false,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        });

        return {
          replayed: false,
          conflict: false,
          status: 201,
          body: responseBody,
        };
      },
      { isolationLevel: 'serializable' },
    );
  } catch (error) {
    console.error('ACID double-entry ledger transaction failed:', error);
    throw new Error('Database transaction failed. Please try again later.', { cause: error });
  }
}

export async function getLedgerSnapshot(ownerUid: string) {
  try {
    const acctRows = await ensureDefaultLedgerAccounts(ownerUid);
    const entries = await db
      .select()
      .from(journalEntries)
      .where(eq(journalEntries.ownerUid, ownerUid))
      .orderBy(desc(journalEntries.createdAt))
      .limit(40);

    const postings =
      entries.length > 0
        ? await db
            .select()
            .from(ledgerPostings)
            .where(
              inArray(
                ledgerPostings.journalEntryId,
                entries.map((e) => e.id),
              ),
            )
        : [];

    const totals = await db
      .select({
        direction: ledgerPostings.direction,
        sumCents: sql<string>`coalesce(sum(${ledgerPostings.amountCents}), 0)`,
      })
      .from(ledgerPostings)
      .innerJoin(journalEntries, eq(ledgerPostings.journalEntryId, journalEntries.id))
      .where(eq(journalEntries.ownerUid, ownerUid))
      .groupBy(ledgerPostings.direction);

    let totalDebitsCents = 0;
    let totalCreditsCents = 0;
    for (const row of totals) {
      if (row.direction === 'DEBIT') totalDebitsCents = Number(row.sumCents);
      if (row.direction === 'CREDIT') totalCreditsCents = Number(row.sumCents);
    }

    const disputeRows = await db
      .select()
      .from(disputes)
      .where(eq(disputes.ownerUid, ownerUid))
      .orderBy(desc(disputes.createdAt))
      .limit(20);

    return {
      accounts: acctRows,
      entries,
      postings,
      disputes: disputeRows,
      invariant: {
        totalDebitsCents,
        totalCreditsCents,
        balanced: totalDebitsCents === totalCreditsCents,
      },
    };
  } catch (error) {
    console.error('Failed to fetch ledger snapshot:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function saveDisputeArbitration(input: {
  ownerUid: string;
  disputeRef: string;
  snowflakeId: string;
  reasonCode: string;
  riskScore: number;
  recommendedAction: string;
  finalDecision: string;
  hitlOverride?: boolean;
  dossier: Record<string, unknown>;
}) {
  try {
    const [row] = await db
      .insert(disputes)
      .values({
        disputeRef: input.disputeRef,
        ownerUid: input.ownerUid,
        snowflakeId: input.snowflakeId,
        reasonCode: input.reasonCode,
        riskScore: input.riskScore.toFixed(4),
        recommendedAction: input.recommendedAction,
        finalDecision: input.finalDecision,
        hitlOverride: input.hitlOverride ?? false,
        dossier: input.dossier,
      })
      .onConflictDoUpdate({
        target: disputes.disputeRef,
        set: {
          finalDecision: input.finalDecision,
          hitlOverride: input.hitlOverride ?? false,
          dossier: input.dossier,
          updatedAt: new Date(),
        },
      })
      .returning();
    return row;
  } catch (error) {
    console.error('Failed to persist dispute arbitration:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
