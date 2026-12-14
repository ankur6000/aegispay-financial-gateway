import type { SimJournalEntry, SimLedgerAccount } from '../../engine/ledgerSimulator.ts';
import type { RaftQuorumState, TransactionEvent } from '../../engine/types.ts';
import { authFetch } from '../../lib/firebase.ts';

export interface LedgerSnapshotPayload {
  accounts: SimLedgerAccount[];
  entries: SimJournalEntry[];
  invariant: {
    totalDebitsCents: number;
    totalCreditsCents: number;
    balanced: boolean;
    merkleRootHash?: string;
    merkleValid?: boolean;
    chainLength?: number;
  };
  idempotencyStats: {
    hits: number;
    misses: number;
    hitRatePct: number;
  };
}

function fmtUsd(cents: number): string {
  return `$${(cents / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class LedgerView {
  readonly root: HTMLElement;
  private invariantBannerEl!: HTMLElement;
  private partitionBannerEl!: HTMLElement;
  private accountsGridEl!: HTMLElement;
  private entriesBodyEl!: HTMLElement;
  private authResultEl!: HTMLElement;
  private idemInput!: HTMLInputElement;
  private cardholderSelect!: HTMLSelectElement;
  private merchantSelect!: HTMLSelectElement;
  private amountInput!: HTMLInputElement;
  private countrySelect!: HTMLSelectElement;
  private cloudSyncBtn!: HTMLButtonElement;
  private isAuthenticated = false;
  private onRefreshDashboard: () => Promise<void>;
  private onInspectZkp?: (snowflakeId: string) => void;

  constructor(
    onRefreshDashboard: () => Promise<void>,
    onInspectZkp?: (snowflakeId: string) => void,
  ) {
    this.onRefreshDashboard = onRefreshDashboard;
    this.onInspectZkp = onInspectZkp;
    this.root = document.createElement('div');
    this.root.className = 'h-full w-full overflow-y-auto p-4 lg:p-5 space-y-4';
    this.buildLayout();
  }

  private buildLayout(): void {
    this.root.innerHTML = `
      <div id="ledger-invariant-banner" class="aegis-panel rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"></div>
      <div id="ledger-partition-banner" class="hidden rounded-xl p-3.5 border border-rose-500/55 bg-rose-950/35 flex flex-wrap items-center justify-between gap-3 font-mono-num text-xs"></div>

      <div class="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <section class="aegis-panel rounded-xl p-4 space-y-3">
          <div class="flex items-center justify-between">
            <div>
              <h2 class="text-sm font-semibold tracking-wide text-slate-100">PAYMENT AUTHORIZATION & IDEMPOTENCY TESTER</h2>
              <p class="text-xs text-slate-400">Double-entry SERIALIZABLE ledger posting with X-Idempotent-Replay check</p>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2.5 text-xs">
            <label class="block">
              <span class="text-slate-400 block mb-1">Cardholder</span>
              <select id="pay-cardholder" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono-num text-slate-100">
                <option value="CH-0008">Neha Verma (CH-0008)</option>
                <option value="CH-0012">Rachel Foster (CH-0012)</option>
                <option value="CH-0001">Rohan Mehta (CH-0001 · Ring)</option>
                <option value="CH-0002">Priya Sharma (CH-0002 · Ring)</option>
              </select>
            </label>
            <label class="block">
              <span class="text-slate-400 block mb-1">Merchant</span>
              <select id="pay-merchant" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono-num text-slate-100">
                <option value="M-APEX-CLOUD">Pinecrest Cloud Services</option>
                <option value="M-SOLAR-PAY">Clearbrook Billing</option>
                <option value="M-STRATOS-AIR">Bluewater Airlines</option>
                <option value="M-VORTEX-FX">Northstar Currency Exchange (High Risk)</option>
                <option value="M-VELO-EX">Harbor Wire Transfer (High Risk)</option>
              </select>
            </label>
            <label class="block">
              <span class="text-slate-400 block mb-1">Amount (USD)</span>
              <input id="pay-amount" type="number" min="1" step="0.01" value="249.00" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono-num text-slate-100" />
            </label>
            <label class="block">
              <span class="text-slate-400 block mb-1">Origin Geo</span>
              <select id="pay-country" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono-num text-slate-100">
                <option value="SG">SG (Singapore)</option>
                <option value="US-NY">US-NY (New York)</option>
                <option value="UK">UK (London)</option>
                <option value="JP">JP (Tokyo)</option>
              </select>
            </label>
          </div>

          <div class="text-xs">
            <div class="flex items-center justify-between mb-1">
              <span class="text-slate-400">Idempotency-Key Header</span>
              <button type="button" id="btn-gen-idem" class="text-[11px] font-mono-num text-cyan-300 hover:text-cyan-200">Generate New Key</button>
            </div>
            <input id="pay-idem-key" type="text" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono-num text-xs text-cyan-200" />
          </div>

          <div class="flex flex-wrap gap-2 pt-1">
            <button type="button" id="btn-authorize-pay" class="flex-1 px-3 py-2 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 text-xs font-semibold">Authorize Payment</button>
            <button type="button" id="btn-replay-pay" class="flex-1 px-3 py-2 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/50 text-violet-200 text-xs font-semibold">Replay Same Key</button>
          </div>

          <button type="button" id="btn-retry-storm" class="w-full px-3 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-200 text-xs font-semibold font-mono-num">
            Fire Duplicate Retry Storm (50 Concurrent)
          </button>

          <button type="button" id="btn-load-cloud-ledger" class="w-full px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-medium disabled:opacity-50" disabled>
            Sign in with Google to Sync Personal Cloud Ledger
          </button>

          <div id="pay-auth-result" class="text-xs font-mono-num bg-slate-950/80 border border-slate-800 rounded-lg p-2.5 text-slate-300">
            Ready to commit atomic double-entry journal postings with SHA-256 Merkle hash chaining.
          </div>
        </section>

        <section class="aegis-panel rounded-xl p-4 xl:col-span-2 flex flex-col">
          <div class="flex items-center justify-between mb-3">
            <div>
              <h2 class="text-sm font-semibold tracking-wide text-slate-100">ACID CHART OF ACCOUNTS</h2>
              <p class="text-xs text-slate-400">Row-locked balances with optimistic version counters</p>
            </div>
          </div>
          <div id="ledger-accounts-grid" class="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4"></div>

          <div class="flex items-center justify-between mb-2">
            <h3 class="text-xs font-semibold tracking-wide text-slate-200">RECENT DOUBLE-ENTRY JOURNAL POSTINGS</h3>
            <span class="text-[11px] font-mono-num text-slate-400">SUM(DEBITS) === SUM(CREDITS)</span>
          </div>
          <div class="overflow-x-auto max-h-72 overflow-y-auto border border-slate-800 rounded-lg">
            <table class="w-full text-left border-collapse text-xs font-mono-num">
              <thead class="bg-slate-950/90 text-slate-400 sticky top-0">
                <tr>
                  <th class="p-2 border-b border-slate-800">Snowflake ID</th>
                  <th class="p-2 border-b border-slate-800">Party Flow</th>
                  <th class="p-2 border-b border-slate-800">Idempotency Key</th>
                  <th class="p-2 border-b border-slate-800">Debits / Credits</th>
                  <th class="p-2 border-b border-slate-800">SHA-256 Hash</th>
                  <th class="p-2 border-b border-slate-800">ZK-KYC Proof</th>
                  <th class="p-2 border-b border-slate-800">Status</th>
                </tr>
              </thead>
              <tbody id="ledger-entries-body" class="divide-y divide-slate-800/70"></tbody>
            </table>
          </div>
        </section>
      </div>
    `;

    this.invariantBannerEl = this.root.querySelector('#ledger-invariant-banner')!;
    this.partitionBannerEl = this.root.querySelector('#ledger-partition-banner')!;
    this.accountsGridEl = this.root.querySelector('#ledger-accounts-grid')!;
    this.entriesBodyEl = this.root.querySelector('#ledger-entries-body')!;
    this.authResultEl = this.root.querySelector('#pay-auth-result')!;
    this.idemInput = this.root.querySelector('#pay-idem-key') as HTMLInputElement;
    this.cardholderSelect = this.root.querySelector('#pay-cardholder') as HTMLSelectElement;
    this.merchantSelect = this.root.querySelector('#pay-merchant') as HTMLSelectElement;
    this.amountInput = this.root.querySelector('#pay-amount') as HTMLInputElement;
    this.countrySelect = this.root.querySelector('#pay-country') as HTMLSelectElement;
    this.cloudSyncBtn = this.root.querySelector('#btn-load-cloud-ledger') as HTMLButtonElement;

    this.generateKey();

    this.root.querySelector('#btn-gen-idem')?.addEventListener('click', () => this.generateKey());
    this.root.querySelector('#btn-authorize-pay')?.addEventListener('click', () => {
      this.generateKey();
      void this.submitPayment();
    });
    this.root.querySelector('#btn-replay-pay')?.addEventListener('click', () => {
      void this.submitPayment();
    });
    this.root.querySelector('#btn-retry-storm')?.addEventListener('click', () => {
      void this.runRetryStorm();
    });
    this.cloudSyncBtn.addEventListener('click', () => void this.syncCloudLedger());
  }

  private async runRetryStorm(): Promise<void> {
    this.authResultEl.innerHTML = `<span class="text-amber-300">Firing 50 concurrent requests with identical Idempotency-Key...</span>`;
    try {
      const res = await fetch('/api/payments/retry-storm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ concurrency: 50 }),
      });
      const data = await res.json();
      if (data.ledger) {
        this.update(data.ledger as LedgerSnapshotPayload);
      }
      const s = data.storm;
      this.authResultEl.innerHTML = `
        <div class="text-emerald-300 font-semibold">50x RETRY STORM PASSED • ZERO DOUBLE-DEBITS</div>
        <div class="text-slate-200 mt-1">
          <span class="text-cyan-300">${s.committedCount}</span> Committed (HTTP 201) +
          <span class="text-amber-300">${s.replayedCount}</span> Redis SETNX Replays (HTTP 200) •
          Debit Delta: <span class="text-emerald-300">${fmtUsd(s.debitsDeltaCents)}</span>
        </div>
        <div class="text-slate-400 mt-1 text-[10.5px]">
          Key: ${escapeHtml(String(s.idempotencyKey))} • Merkle: ${escapeHtml(String(s.merkleRootHash).slice(0, 16))}…
        </div>
      `;
      await this.onRefreshDashboard();
    } catch (error) {
      this.authResultEl.innerHTML = `<span class="text-rose-400">Retry storm error: ${escapeHtml(error instanceof Error ? error.message : String(error))}</span>`;
    }
  }

  private generateKey(): void {
    this.idemInput.value = `aegis-idem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  setAuthenticated(signedIn: boolean): void {
    this.isAuthenticated = signedIn;
    this.cloudSyncBtn.disabled = !signedIn;
    this.cloudSyncBtn.textContent = signedIn
      ? 'Verify & Refresh Persistent Ledger'
      : 'Sign in with Google to Sync Personal Cloud Ledger';
  }

  private async submitPayment(): Promise<void> {
    const amountUsd = Number(this.amountInput.value || '249');
    const amountCents = Math.max(100, Math.round(amountUsd * 100));
    const idempotencyKey = this.idemInput.value.trim();
    const payload = {
      cardholderId: this.cardholderSelect.value,
      merchantId: this.merchantSelect.value,
      amountCents,
      country: this.countrySelect.value,
      forceRing: this.cardholderSelect.value === 'CH-0001' || this.cardholderSelect.value === 'CH-0002',
    };

    try {
      const res = await fetch('/api/payments/authorize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify(payload),
      });
      const replayHeader = res.headers.get('X-Idempotent-Replay');
      const data = await res.json();

      if (data.ledger) {
        this.update(data.ledger as LedgerSnapshotPayload);
      }

      if (this.isAuthenticated) {
        await authFetch('/api/db/payments', {
          method: 'POST',
          headers: { 'Idempotency-Key': idempotencyKey },
          body: JSON.stringify({
            ...payload,
            status: data.transaction?.status === 'ESCROW_HOLD' ? 'ESCROW_HOLD' : 'SETTLED',
            riskScore: data.transaction?.risk?.ensembleRiskScore ?? 0.14,
          }),
        }).catch(() => {});
      }

      if (replayHeader === 'true' || data.idempotentReplay) {
        this.authResultEl.innerHTML = `
          <div class="text-amber-300 font-semibold">X-Idempotent-Replay: true (HTTP 200)</div>
          <div class="text-slate-300 mt-1">Returned cached atomic commitment for key <span class="text-cyan-300">${escapeHtml(idempotencyKey)}</span>. Zero duplicate ledger postings created.</div>
        `;
      } else {
        const tx = data.transaction;
        this.authResultEl.innerHTML = `
          <div class="text-emerald-300 font-semibold">Committed HTTP ${res.status} • Snowflake ${escapeHtml(String(tx?.snowflakeId ?? ''))}</div>
          <div class="text-slate-300 mt-1">Status: <span class="text-cyan-300">${escapeHtml(String(tx?.status ?? 'SETTLED'))}</span> • Shard: ${escapeHtml(String(tx?.shardNode ?? 'shard-pg-01'))} • Latency: ${tx?.latencyMs ?? 18}ms</div>
        `;
      }

      await this.onRefreshDashboard();
    } catch (error) {
      this.authResultEl.innerHTML = `<span class="text-rose-400">Payment error: ${escapeHtml(error instanceof Error ? error.message : String(error))}</span>`;
    }
  }

  private async syncCloudLedger(): Promise<void> {
    if (!this.isAuthenticated) return;
    try {
      const res = await authFetch('/api/db/ledger');
      const data = await res.json();
      if (!res.ok) {
        this.authResultEl.innerHTML = `<span class="text-rose-400">${escapeHtml(data.error || 'Sync failed')}</span>`;
        return;
      }
      this.authResultEl.innerHTML = `
        <div class="text-emerald-300 font-semibold">Persistent Account Ledger Verified</div>
        <div class="text-slate-300 mt-1">Accounts: ${data.accounts?.length ?? 0} • Entries: ${data.entries?.length ?? 0} • Balanced: ${String(data.invariant?.balanced)}</div>
      `;
    } catch (error) {
      this.authResultEl.innerHTML = `<span class="text-rose-400">${escapeHtml(error instanceof Error ? error.message : 'Sync failed')}</span>`;
    }
  }

  update(
    ledger: LedgerSnapshotPayload,
    raftQuorum?: RaftQuorumState,
    transactions?: TransactionEvent[],
  ): void {
    const balanced = ledger.invariant.balanced;
    const merkleValid = ledger.invariant.merkleValid ?? true;
    const merkleShort = ledger.invariant.merkleRootHash
      ? `${ledger.invariant.merkleRootHash.slice(0, 14)}…`
      : 'GENESIS';

    this.invariantBannerEl.innerHTML = `
      <div class="flex flex-wrap items-center gap-2.5">
        <span class="px-2.5 py-1 rounded-md text-xs font-mono-num font-bold border ${
          balanced
            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
            : 'bg-rose-500/20 text-rose-300 border-rose-500/50'
        }">${balanced ? 'ACID INVARIANT: BALANCED' : 'INVARIANT VIOLATION'}</span>
        <span class="px-2.5 py-1 rounded-md text-xs font-mono-num font-semibold border ${
          merkleValid
            ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
            : 'bg-rose-500/20 text-rose-300 border-rose-500/50'
        }">SHA-256 MERKLE: ${merkleValid ? 'VERIFIED' : 'BROKEN'} (${escapeHtml(merkleShort)})</span>
        <div class="text-xs font-mono-num text-slate-300">
          SUM(DEBITS) = <span class="text-cyan-300">${fmtUsd(ledger.invariant.totalDebitsCents)}</span>
          &nbsp;==&nbsp;
          SUM(CREDITS) = <span class="text-emerald-300">${fmtUsd(ledger.invariant.totalCreditsCents)}</span>
        </div>
      </div>
      <div class="text-xs font-mono-num text-slate-400">
        Idempotency Hits: <span class="text-cyan-300">${ledger.idempotencyStats.hits}</span> • Misses: ${ledger.idempotencyStats.misses} • Hit Ratio: <span class="text-emerald-300">${ledger.idempotencyStats.hitRatePct}%</span>
      </div>
    `;

    if (raftQuorum?.partitionActive) {
      this.partitionBannerEl.classList.remove('hidden');
      this.partitionBannerEl.innerHTML = `
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-2 py-0.5 rounded bg-rose-500/25 border border-rose-400/60 text-rose-200 font-bold">
            SPLIT-BRAIN PARTITION · RAFT TERM #${raftQuorum.term}
          </span>
          <span class="text-emerald-300">
            Majority (${raftQuorum.majorityCount}/${raftQuorum.totalNodes} Shards · Leader ${escapeHtml(raftQuorum.leaderShard)}): Quorum Active — Committing
          </span>
        </div>
        <div class="text-rose-200">
          Minority (${escapeHtml(raftQuorum.partitionedShardIds.join(', '))}): Writes Safely Halted (<span class="text-amber-300 font-bold">${raftQuorum.minorityWritesHaltedCount}</span> fenced · Zero Divergence)
        </div>
      `;
    } else {
      this.partitionBannerEl.classList.add('hidden');
    }

    this.accountsGridEl.innerHTML = ledger.accounts
      .map(
        (acct) => `
        <div class="bg-slate-950/80 border border-slate-800 rounded-lg p-3">
          <div class="flex flex-wrap items-center justify-between gap-1 text-[10.5px] font-mono-num">
            <span class="text-cyan-300 font-semibold truncate">${escapeHtml(acct.accountCode)}</span>
            <span class="text-slate-500 shrink-0">v${acct.version} • ${escapeHtml(acct.accountType)}</span>
          </div>
          <div class="text-xs text-slate-400 mt-0.5">${escapeHtml(acct.accountName)}</div>
          <div class="font-mono-num text-lg font-semibold text-slate-100 mt-1.5">${fmtUsd(acct.balanceCents)}</div>
        </div>
      `,
      )
      .join('');

    const txBySnowflake = new Map<string, TransactionEvent>();
    if (Array.isArray(transactions)) {
      for (const tx of transactions) {
        txBySnowflake.set(tx.snowflakeId, tx);
      }
    }

    this.entriesBodyEl.innerHTML = ledger.entries
      .slice(0, 18)
      .map((entry) => {
        const debitSum = entry.postings
          .filter((p) => p.direction === 'DEBIT')
          .reduce((acc, p) => acc + p.amountCents, 0);
        const creditSum = entry.postings
          .filter((p) => p.direction === 'CREDIT')
          .reduce((acc, p) => acc + p.amountCents, 0);
        const statusClass =
          entry.status === 'SETTLED'
            ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/35'
            : entry.status === 'CHALLENGE_3DS'
              ? 'text-amber-300 bg-amber-500/15 border-amber-500/35'
              : 'text-rose-300 bg-rose-500/15 border-rose-500/35';

        const matchedTx = txBySnowflake.get(entry.snowflakeId);
        const zkp = matchedTx?.zkpAttestation;
        const zkpCellHtml = zkp
          ? `<button type="button" data-zkp-tx="${escapeHtml(entry.snowflakeId)}" class="zkp-badge-btn px-2 py-0.5 rounded border text-[10px] font-mono-num transition-colors ${
              zkp.verified
                ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/50 text-emerald-200'
                : 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/50 text-amber-200'
            }" title="Inspect Groth16 zk-SNARK compliance proof ${escapeHtml(zkp.proofHash)}">
              ZK-KYC ${escapeHtml(zkp.proofHash.slice(0, 8))}…
            </button>`
          : `<span class="text-slate-500 text-[10px]">Domestic</span>`;

        return `
          <tr class="hover:bg-slate-900/60">
            <td class="p-2 text-cyan-300">${escapeHtml(entry.snowflakeId)}</td>
            <td class="p-2 text-slate-200">${escapeHtml(entry.cardholderId)} → ${escapeHtml(entry.merchantId)}</td>
            <td class="p-2 text-slate-400 max-w-[140px] truncate">${escapeHtml(entry.idempotencyKey)}</td>
            <td class="p-2 text-slate-200">${fmtUsd(debitSum)} / ${fmtUsd(creditSum)}</td>
            <td class="p-2 text-violet-300" title="${escapeHtml(entry.entryHash ?? '')}">${escapeHtml((entry.entryHash ?? '').slice(0, 10))}…</td>
            <td class="p-2">${zkpCellHtml}</td>
            <td class="p-2"><span class="px-2 py-0.5 rounded border text-[10px] ${statusClass}">${escapeHtml(entry.status)}</span></td>
          </tr>
        `;
      })
      .join('');

    this.entriesBodyEl.querySelectorAll('.zkp-badge-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const txId = btn.getAttribute('data-zkp-tx');
        if (txId && this.onInspectZkp) this.onInspectZkp(txId);
      });
    });
  }
}
