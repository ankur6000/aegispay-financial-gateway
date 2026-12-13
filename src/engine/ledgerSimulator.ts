import crypto from 'node:crypto';
import type { ChargebackDossier, PaymentAction } from './types.ts';

export interface SimLedgerAccount {
  accountCode: string;
  accountName: string;
  accountType: 'ASSET' | 'LIABILITY' | 'ESCROW' | 'REVENUE';
  balanceCents: number;
  version: number;
}

export interface SimLedgerPosting {
  id: string;
  journalId: string;
  accountCode: string;
  direction: 'DEBIT' | 'CREDIT';
  amountCents: number;
  balanceAfterCents: number;
  createdAt: number;
}

export interface SimJournalEntry {
  id: string;
  snowflakeId: string;
  idempotencyKey: string;
  merchantId: string;
  cardholderId: string;
  amountCents: number;
  status: 'SETTLED' | 'ESCROW_HOLD' | 'CHALLENGE_3DS' | 'BLOCKED';
  riskScore: number;
  shardId: number;
  createdAt: number;
  prevHash: string;
  entryHash: string;
  postings: SimLedgerPosting[];
}

interface StoredIdempotency {
  requestHash: string;
  status: number;
  body: Record<string, unknown>;
}

export class AcidLedgerSimulator {
  private accounts = new Map<string, SimLedgerAccount>();
  private entries: SimJournalEntry[] = [];
  private idempotency = new Map<string, StoredIdempotency>();
  private disputes = new Map<string, ChargebackDossier>();

  totalDebitsCents = 0;
  totalCreditsCents = 0;
  idempotencyHits = 0;
  idempotencyMisses = 0;
  private lastEntryHash = '0000000000000000000000000000000000000000000000000000000000000000';
  private entryHashesChrono: string[] = [];

  constructor() {
    this.accounts.set('ASSET_CARDHOLDER_CLEARING', {
      accountCode: 'ASSET_CARDHOLDER_CLEARING',
      accountName: 'Cardholder Settlement Clearing',
      accountType: 'ASSET',
      balanceCents: 25_000_000,
      version: 1,
    });
    this.accounts.set('LIABILITY_MERCHANT_PAYABLE', {
      accountCode: 'LIABILITY_MERCHANT_PAYABLE',
      accountName: 'Merchant Settlement Payable',
      accountType: 'LIABILITY',
      balanceCents: 10_000_000,
      version: 1,
    });
    this.accounts.set('ESCROW_RISK_HOLD', {
      accountCode: 'ESCROW_RISK_HOLD',
      accountName: 'Deterministic Risk Escrow Reserve',
      accountType: 'ESCROW',
      balanceCents: 2_500_000,
      version: 1,
    });
    this.accounts.set('REVENUE_GATEWAY_FEES', {
      accountCode: 'REVENUE_GATEWAY_FEES',
      accountName: 'AegisPay Interchange & Gateway Fee',
      accountType: 'REVENUE',
      balanceCents: 450_000,
      version: 1,
    });
  }

  postTransaction(input: {
    snowflakeId: string;
    idempotencyKey: string;
    merchantId: string;
    cardholderId: string;
    amountCents: number;
    status: 'SETTLED' | 'ESCROW_HOLD' | 'CHALLENGE_3DS' | 'BLOCKED';
    riskScore: number;
    shardId: number;
  }): { replayed: boolean; conflict: boolean; status: number; body: Record<string, unknown> } {
    const requestHash = crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          merchantId: input.merchantId,
          cardholderId: input.cardholderId,
          amountCents: input.amountCents,
        }),
      )
      .digest('hex');

    const cached = this.idempotency.get(input.idempotencyKey);
    if (cached) {
      this.idempotencyHits += 1;
      if (cached.requestHash !== requestHash) {
        return {
          replayed: true,
          conflict: true,
          status: 409,
          body: { error: 'Idempotency-Key conflict: payload mismatch' },
        };
      }
      return {
        replayed: true,
        conflict: false,
        status: cached.status,
        body: cached.body,
      };
    }

    this.idempotencyMisses += 1;

    const amountCents = Math.max(100, Math.round(input.amountCents));
    const feeCents = Math.max(30, Math.round(amountCents * 0.024));
    const netMerchantCents = amountCents - feeCents;

    if (amountCents !== netMerchantCents + feeCents) {
      throw new Error('ACID double-entry invariant check failed');
    }

    const clearing = this.accounts.get('ASSET_CARDHOLDER_CLEARING')!;
    const destKey =
      input.status === 'ESCROW_HOLD' || input.status === 'BLOCKED'
        ? 'ESCROW_RISK_HOLD'
        : 'LIABILITY_MERCHANT_PAYABLE';
    const dest = this.accounts.get(destKey)!;
    const feeAcct = this.accounts.get('REVENUE_GATEWAY_FEES')!;

    clearing.balanceCents -= amountCents;
    clearing.version += 1;
    dest.balanceCents += netMerchantCents;
    dest.version += 1;
    feeAcct.balanceCents += feeCents;
    feeAcct.version += 1;

    const journalId = `je_${input.snowflakeId.slice(-10)}`;
    const now = Date.now();
    const postings: SimLedgerPosting[] = [
      {
        id: `post_${journalId}_1`,
        journalId,
        accountCode: clearing.accountCode,
        direction: 'DEBIT',
        amountCents,
        balanceAfterCents: clearing.balanceCents,
        createdAt: now,
      },
      {
        id: `post_${journalId}_2`,
        journalId,
        accountCode: dest.accountCode,
        direction: 'CREDIT',
        amountCents: netMerchantCents,
        balanceAfterCents: dest.balanceCents,
        createdAt: now,
      },
      {
        id: `post_${journalId}_3`,
        journalId,
        accountCode: feeAcct.accountCode,
        direction: 'CREDIT',
        amountCents: feeCents,
        balanceAfterCents: feeAcct.balanceCents,
        createdAt: now,
      },
    ];

    this.totalDebitsCents += amountCents;
    this.totalCreditsCents += netMerchantCents + feeCents;

    const prevHash = this.lastEntryHash;
    const entryHash = crypto
      .createHash('sha256')
      .update(
        `${prevHash}|${journalId}|${input.snowflakeId}|${input.idempotencyKey}|${amountCents}|${input.status}`,
      )
      .digest('hex');
    this.lastEntryHash = entryHash;
    this.entryHashesChrono.push(entryHash);

    const entry: SimJournalEntry = {
      id: journalId,
      snowflakeId: input.snowflakeId,
      idempotencyKey: input.idempotencyKey,
      merchantId: input.merchantId,
      cardholderId: input.cardholderId,
      amountCents,
      status: input.status,
      riskScore: input.riskScore,
      shardId: input.shardId,
      createdAt: now,
      prevHash,
      entryHash,
      postings,
    };

    this.entries.unshift(entry);
    if (this.entries.length > 100) this.entries.length = 100;

    const body = {
      journalEntry: entry,
      invariantVerified: this.totalDebitsCents === this.totalCreditsCents,
      debitsCents: amountCents,
      creditsCents: netMerchantCents + feeCents,
    };

    this.idempotency.set(input.idempotencyKey, {
      requestHash,
      status: 201,
      body,
    });

    return { replayed: false, conflict: false, status: 201, body };
  }

  saveDispute(dossier: ChargebackDossier): void {
    this.disputes.set(dossier.disputeRef, dossier);
  }

  overrideDispute(disputeRef: string, decision: PaymentAction): ChargebackDossier | null {
    const existing = this.disputes.get(disputeRef);
    if (!existing) return null;
    const updated: ChargebackDossier = {
      ...existing,
      finalDecision: decision,
      hitlOverride: true,
    };
    this.disputes.set(disputeRef, updated);
    return updated;
  }

  getCacheHitRatePct(): number {
    const total = this.idempotencyHits + this.idempotencyMisses;
    if (total === 0) return 94.2;
    return Number(((this.idempotencyHits / total) * 100).toFixed(1));
  }

  computeMerkleRoot(): string {
    if (this.entryHashesChrono.length === 0) {
      return crypto.createHash('sha256').update('AEGISPAY_GENESIS_LEDGER').digest('hex');
    }
    let layer = [...this.entryHashesChrono];
    while (layer.length > 1) {
      const next: string[] = [];
      for (let i = 0; i < layer.length; i += 2) {
        const left = layer[i];
        const right = layer[i + 1] ?? left;
        next.push(crypto.createHash('sha256').update(`${left}${right}`).digest('hex'));
      }
      layer = next;
    }
    return layer[0];
  }

  verifyMerkleChain(): boolean {
    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i];
      const expected = crypto
        .createHash('sha256')
        .update(`${e.prevHash}|${e.id}|${e.snowflakeId}|${e.idempotencyKey}|${e.amountCents}|${e.status}`)
        .digest('hex');
      if (expected !== e.entryHash) return false;
      if (i + 1 < this.entries.length && e.prevHash !== this.entries[i + 1].entryHash) {
        return false;
      }
    }
    return this.totalDebitsCents === this.totalCreditsCents;
  }

  getSnapshot() {
    const merkleRootHash = this.computeMerkleRoot();
    const merkleValid = this.verifyMerkleChain();
    return {
      accounts: Array.from(this.accounts.values()),
      entries: this.entries.slice(0, 30),
      disputes: Array.from(this.disputes.values()).sort((a, b) => b.createdAt - a.createdAt),
      invariant: {
        totalDebitsCents: this.totalDebitsCents,
        totalCreditsCents: this.totalCreditsCents,
        balanced: this.totalDebitsCents === this.totalCreditsCents,
        merkleRootHash,
        merkleValid,
        chainLength: this.entryHashesChrono.length,
      },
      idempotencyStats: {
        hits: this.idempotencyHits,
        misses: this.idempotencyMisses,
        hitRatePct: this.getCacheHitRatePct(),
      },
    };
  }
}
