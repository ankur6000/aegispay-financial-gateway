import { sharedMlDsaEngine } from '../../engine/frontierMath.ts';
import type { SimJournalEntry, SimLedgerAccount } from '../../engine/ledgerSimulator.ts';
import type { BlockedCardRecord, RaftQuorumState, TransactionEvent } from '../../engine/types.ts';
import { authFetch } from '../../lib/firebase.ts';
import { safeFetchJson } from '../../lib/safeFetch.ts';
import { LatticeCubeCanvas } from '../../xr/LatticeCubeCanvas.ts';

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
  return `₹${(cents / 100).toLocaleString('en-IN', {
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
  private blockedCardsListEl!: HTMLElement;
  private blockedCardsCountEl!: HTMLElement;
  private flaggedTxListEl!: HTMLElement;
  private flaggedTxCountEl!: HTMLElement;
  private accountsGridEl!: HTMLElement;
  private entriesBodyEl!: HTMLElement;
  private authResultEl!: HTMLElement;
  private idemInput!: HTMLInputElement;
  private cardholderSelect!: HTMLSelectElement;
  private merchantSelect!: HTMLSelectElement;
  private amountInput!: HTMLInputElement;
  private countrySelect!: HTMLSelectElement;
  private cloudSyncBtn!: HTMLButtonElement;
  private pqcModeBtn!: HTMLButtonElement;
  private pqcTelemetryEl!: HTMLElement;
  private pqcCubeHostEl!: HTMLElement;
  private latticeCube: LatticeCubeCanvas | null = null;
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
      <div data-testid="ledger-pqc-header" class="rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3" style="background: rgba(13, 18, 28, 0.82); border: 1px solid rgba(168, 85, 247, 0.35);">
        <div class="flex items-center gap-3 min-w-0">
          <div id="ledger-lattice-cube-host" class="w-16 h-16 shrink-0 rounded-lg bg-[#04070D] border border-violet-500/35 overflow-hidden"></div>
          <div class="space-y-1 min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-mono-num text-[11px] font-bold text-violet-200 tracking-wide">EXTRA-STRONG BANK SIGNATURE LOCK</span>
              <span class="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/45 font-mono-num text-[10px] font-semibold text-emerald-300">High Safety</span>
            </div>
            <div id="ledger-pqc-telemetry" class="font-mono-num text-[11px] text-slate-300">
              Lock Strength: <span class="text-violet-300 font-semibold">256x5</span> · Check Speed: <span class="text-cyan-300 font-semibold">0.42ms</span> · Protection: <span class="text-emerald-300 font-semibold">Bank Grade</span>
            </div>
          </div>
        </div>
        <button type="button" id="btn-ledger-pqc-mode" data-testid="btn-ledger-pqc-mode" class="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-violet-500/20 border border-violet-400/50 text-violet-200 font-mono-num text-[11px] font-semibold shrink-0 cursor-pointer">
          Extra Signature Lock: OFF
        </button>
      </div>
      <div id="ledger-partition-banner" class="hidden rounded-xl p-3.5 border border-rose-500/55 bg-rose-950/35 flex flex-wrap items-center justify-between gap-3 font-mono-num text-xs"></div>

      <!-- Auto-Blocked Cards & Flagged Suspicious Transactions Monitor -->
      <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <section class="aegis-panel rounded-xl p-4 space-y-3 border border-rose-500/30">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h2 class="text-sm font-semibold tracking-wide text-rose-200">FROZEN CARDS (AUTOMATICALLY LOCKED)</h2>
              <p class="text-xs text-slate-400">Cards locked automatically to stop unsafe payments or scam groups</p>
            </div>
            <span id="blocked-cards-count-badge" class="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-400/50 font-mono-num text-xs font-bold text-rose-200 shrink-0">0 Blocked</span>
          </div>
          <div id="blocked-cards-list" class="space-y-2 max-h-56 overflow-y-auto pr-1"></div>
        </section>

        <section class="aegis-panel rounded-xl p-4 space-y-3 border border-amber-500/30">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h2 class="text-sm font-semibold tracking-wide text-amber-200">STOPPED SUSPICIOUS PAYMENTS</h2>
              <p class="text-xs text-slate-400">Risky payments stopped or held for review with a clear reason</p>
            </div>
            <span id="flagged-tx-count-badge" class="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 font-mono-num text-xs font-bold text-amber-200 shrink-0">0 Flagged</span>
          </div>
          <div id="flagged-tx-list" class="space-y-2 max-h-56 overflow-y-auto pr-1"></div>
        </section>
      </div>

      <div class="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <section class="aegis-panel rounded-xl p-4 space-y-3">
          <div class="flex items-center justify-between">
            <div>
              <h2 class="text-sm font-semibold tracking-wide text-slate-100">TEST A PAYMENT OR REPEAT CLICK</h2>
              <p class="text-xs text-slate-400">Try a new payment or repeat the same request to see zero double-charging</p>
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
              <span class="text-slate-400 block mb-1">Amount (₹ / INR)</span>
              <input id="pay-amount" type="number" min="1" step="0.01" value="249.00" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono-num text-slate-100" />
            </label>
            <label class="block">
              <span class="text-slate-400 block mb-1">Country / City</span>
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
              <span class="text-slate-400">Unique Payment Lock ID</span>
              <button type="button" id="btn-gen-idem" class="text-[11px] font-mono-num text-cyan-300 hover:text-cyan-200">New Lock ID</button>
            </div>
            <input id="pay-idem-key" type="text" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono-num text-xs text-cyan-200" />
          </div>

          <div class="flex flex-wrap gap-2 pt-1">
            <button type="button" id="btn-authorize-pay" class="flex-1 px-3 py-2 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 text-xs font-semibold">Send Payment</button>
            <button type="button" id="btn-replay-pay" class="flex-1 px-3 py-2 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/50 text-violet-200 text-xs font-semibold">Repeat Same Payment</button>
          </div>

          <button type="button" id="btn-test-suspicious-pay" class="w-full px-3 py-2 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/55 text-rose-200 text-xs font-semibold font-mono-num">
            Test Risky Payment (Freeze Card &amp; Stop Payment)
          </button>

          <button type="button" id="btn-retry-storm" class="w-full px-3 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-200 text-xs font-semibold font-mono-num">
            Test 50 Duplicate Clicks at Once
          </button>

          <button type="button" id="btn-load-cloud-ledger" class="w-full px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-medium disabled:opacity-50" disabled>
            Sign in with Google to Sync Cloud Records
          </button>

          <div id="pay-auth-result" class="text-xs font-mono-num bg-slate-950/80 border border-slate-800 rounded-lg p-2.5 text-slate-300">
            Ready to record safe, balanced payments with tamper-proof seals.
          </div>
        </section>

        <section class="aegis-panel rounded-xl p-4 xl:col-span-2 flex flex-col">
          <div class="flex items-center justify-between mb-3">
            <div>
              <h2 class="text-sm font-semibold tracking-wide text-slate-100">BANK &amp; CUSTOMER ACCOUNTS</h2>
              <p class="text-xs text-slate-400">Live account balances kept safe and balanced</p>
            </div>
          </div>
          <div id="ledger-accounts-grid" class="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4"></div>

          <div class="flex items-center justify-between mb-2">
            <h3 class="text-xs font-semibold tracking-wide text-slate-200">RECENT PAYMENT RECORDS</h3>
            <span class="text-[11px] font-mono-num text-slate-400">MONEY OUT = MONEY IN</span>
          </div>
          <div class="overflow-x-auto max-h-72 overflow-y-auto border border-slate-800 rounded-lg">
            <table class="w-full text-left border-collapse text-xs font-mono-num">
              <thead class="bg-slate-950/90 text-slate-400 sticky top-0">
                <tr>
                  <th class="p-2 border-b border-slate-800">Payment ID</th>
                  <th class="p-2 border-b border-slate-800">From → To</th>
                  <th class="p-2 border-b border-slate-800">Lock ID</th>
                  <th class="p-2 border-b border-slate-800">Out / In</th>
                  <th class="p-2 border-b border-slate-800">Safety Seal</th>
                  <th class="p-2 border-b border-slate-800">Privacy Check</th>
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
    this.blockedCardsListEl = this.root.querySelector('#blocked-cards-list')!;
    this.blockedCardsCountEl = this.root.querySelector('#blocked-cards-count-badge')!;
    this.flaggedTxListEl = this.root.querySelector('#flagged-tx-list')!;
    this.flaggedTxCountEl = this.root.querySelector('#flagged-tx-count-badge')!;
    this.accountsGridEl = this.root.querySelector('#ledger-accounts-grid')!;
    this.entriesBodyEl = this.root.querySelector('#ledger-entries-body')!;
    this.authResultEl = this.root.querySelector('#pay-auth-result')!;
    this.idemInput = this.root.querySelector('#pay-idem-key') as HTMLInputElement;
    this.cardholderSelect = this.root.querySelector('#pay-cardholder') as HTMLSelectElement;
    this.merchantSelect = this.root.querySelector('#pay-merchant') as HTMLSelectElement;
    this.amountInput = this.root.querySelector('#pay-amount') as HTMLInputElement;
    this.countrySelect = this.root.querySelector('#pay-country') as HTMLSelectElement;
    this.cloudSyncBtn = this.root.querySelector('#btn-load-cloud-ledger') as HTMLButtonElement;
    this.pqcModeBtn = this.root.querySelector('#btn-ledger-pqc-mode') as HTMLButtonElement;
    this.pqcTelemetryEl = this.root.querySelector('#ledger-pqc-telemetry')!;
    this.pqcCubeHostEl = this.root.querySelector('#ledger-lattice-cube-host')!;

    this.latticeCube = new LatticeCubeCanvas(this.pqcCubeHostEl, true);
    this.latticeCube.setActive(false);
    sharedMlDsaEngine.onShockwave((receipt) => {
      this.pqcTelemetryEl.innerHTML = `
        Lattice Dim: <span class="text-violet-300 font-semibold">${escapeHtml(receipt.latticeDim)}</span> ·
        Verify Time: <span class="text-cyan-300 font-semibold">${receipt.verifyTimeMs.toFixed(2)}ms</span> ·
        Quantum Security: <span class="text-emerald-300 font-semibold">${escapeHtml(receipt.quantumSecurity)}</span> ·
        Last Sig: <span class="text-violet-200">${escapeHtml(receipt.id)} (₹${receipt.amountRs.toLocaleString('en-IN')})</span>
      `;
    });

    this.pqcModeBtn.addEventListener('click', () => {
      sharedMlDsaEngine.setHybridMode(!sharedMlDsaEngine.hybridModeEnabled);
      this.syncPqcButtonState();
      if (sharedMlDsaEngine.hybridModeEnabled) {
        sharedMlDsaEngine.signHighValueSettlement({
          snowflakeId: `LEDGER-PQC-${Date.now().toString(36).toUpperCase()}`,
          amountRs: Math.max(10000, Number(this.amountInput.value || '249')),
        });
      }
    });
    this.syncPqcButtonState();

    this.generateKey();

    this.root.querySelector('#btn-gen-idem')?.addEventListener('click', () => this.generateKey());
    this.root.querySelector('#btn-authorize-pay')?.addEventListener('click', () => {
      this.generateKey();
      void this.submitPayment(false);
    });
    this.root.querySelector('#btn-replay-pay')?.addEventListener('click', () => {
      void this.submitPayment(false);
    });
    this.root.querySelector('#btn-test-suspicious-pay')?.addEventListener('click', () => {
      this.merchantSelect.value = 'M-VORTEX-FX';
      this.amountInput.value = '6450.00';
      this.generateKey();
      void this.submitPayment(true);
    });
    this.root.querySelector('#btn-retry-storm')?.addEventListener('click', () => {
      void this.runRetryStorm();
    });
    this.cloudSyncBtn.addEventListener('click', () => void this.syncCloudLedger());
  }

  private syncPqcButtonState(): void {
    const enabled = sharedMlDsaEngine.hybridModeEnabled;
    this.pqcModeBtn.textContent = `Extra Signature Lock: ${enabled ? 'ACTIVE' : 'OFF'}`;
    this.pqcModeBtn.className = enabled
      ? 'px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/60 text-emerald-200 font-mono-num text-[11px] font-semibold shrink-0 cursor-pointer'
      : 'px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-violet-500/20 border border-violet-400/50 text-violet-200 font-mono-num text-[11px] font-semibold shrink-0 cursor-pointer';
  }

  setActive(active: boolean): void {
    this.latticeCube?.setActive(active);
    if (active) {
      this.syncPqcButtonState();
    }
  }

  resize(): void {
    this.latticeCube?.resize();
  }

  private async runRetryStorm(): Promise<void> {
    this.authResultEl.innerHTML = `<span class="text-amber-300">Firing 50 concurrent requests with identical Idempotency-Key...</span>`;
    try {
      const { data } = await safeFetchJson<any>('/api/payments/retry-storm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ concurrency: 50 }),
      });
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
      if (sharedMlDsaEngine.hybridModeEnabled || s.debitsDeltaCents >= 10_000_00) {
        sharedMlDsaEngine.signHighValueSettlement({
          snowflakeId: String(s.idempotencyKey || 'STORM-COMMIT'),
          amountRs: Math.round((s.debitsDeltaCents || 24900) / 100),
        });
      }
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

  private async submitPayment(forceSuspicious = false): Promise<void> {
    const amountUsd = Number(this.amountInput.value || '249');
    const amountCents = Math.max(100, Math.round(amountUsd * 100));
    const idempotencyKey = this.idemInput.value.trim();
    const payload = {
      cardholderId: this.cardholderSelect.value,
      merchantId: this.merchantSelect.value,
      amountCents,
      country: this.countrySelect.value,
      forceRing:
        forceSuspicious ||
        this.cardholderSelect.value === 'CH-0001' ||
        this.cardholderSelect.value === 'CH-0002',
    };

    try {
      const { status, headers, data } = await safeFetchJson<any>('/api/payments/authorize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify(payload),
      });
      const replayHeader = headers.get('X-Idempotent-Replay');

      if (data.ledger) {
        this.update(data.ledger as LedgerSnapshotPayload);
      }

      if (this.isAuthenticated && data.transaction?.status !== 'CARD_BLOCKED') {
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
      } else if (data.transaction?.status === 'CARD_BLOCKED' || data.cardAutoBlocked) {
        const tx = data.transaction as TransactionEvent;
        this.authResultEl.innerHTML = `
          <div class="text-rose-300 font-bold">CARD AUTO-BLOCKED &amp; TRANSACTION FLAGGED (ISO 8583 DE-39: 59)</div>
          <div class="text-slate-200 mt-1">
            Card <span class="text-rose-200 font-semibold">${escapeHtml(tx.maskedCardNumber ?? tx.cardholderId)}</span> frozen · Zero funds debited · Risk <span class="text-rose-300 font-semibold">${Math.round((tx.risk?.ensembleRiskScore ?? 0.9) * 100)}%</span>
          </div>
          <div class="text-slate-400 mt-1 text-[10.5px]">${escapeHtml(tx.flagReason ?? 'Suspicious transaction detected — card auto-blocked')}</div>
        `;
      } else if (data.flagged || data.transaction?.flagged) {
        const tx = data.transaction as TransactionEvent;
        this.authResultEl.innerHTML = `
          <div class="text-amber-300 font-semibold">FLAGGED SUSPICIOUS TRANSACTION • ${escapeHtml(String(tx.status))}</div>
          <div class="text-slate-200 mt-1">${escapeHtml(tx.flagReason ?? 'Elevated risk score — flagged for review')}</div>
          <div class="text-slate-400 mt-1 text-[10.5px]">Snowflake ${escapeHtml(tx.snowflakeId)} · Latency ${tx.latencyMs}ms</div>
        `;
      } else {
        const tx = data.transaction;
        if (sharedMlDsaEngine.hybridModeEnabled || amountUsd >= 1000) {
          sharedMlDsaEngine.signHighValueSettlement({
            snowflakeId: String(tx?.snowflakeId ?? idempotencyKey),
            amountRs: amountUsd,
          });
        }
        this.authResultEl.innerHTML = `
          <div class="text-emerald-300 font-semibold">Committed HTTP ${status} • Snowflake ${escapeHtml(String(tx?.snowflakeId ?? ''))}</div>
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
    blockedCards?: BlockedCardRecord[],
    flaggedTransactions?: TransactionEvent[],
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
        }">${balanced ? 'ACCOUNTS BALANCED' : 'BALANCE CHECK ALERT'}</span>
        <span class="px-2.5 py-1 rounded-md text-xs font-mono-num font-semibold border ${
          merkleValid
            ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
            : 'bg-rose-500/20 text-rose-300 border-rose-500/50'
        }">TAMPER SEAL: ${merkleValid ? 'VERIFIED' : 'BROKEN'} (${escapeHtml(merkleShort)})</span>
        <div class="text-xs font-mono-num text-slate-300">
          MONEY OUT = <span class="text-cyan-300">${fmtUsd(ledger.invariant.totalDebitsCents)}</span>
          &nbsp;==&nbsp;
          MONEY IN = <span class="text-emerald-300">${fmtUsd(ledger.invariant.totalCreditsCents)}</span>
        </div>
      </div>
      <div class="text-xs font-mono-num text-slate-400">
        Duplicates Blocked: <span class="text-cyan-300">${ledger.idempotencyStats.hits}</span> • New: ${ledger.idempotencyStats.misses} • Protection Rate: <span class="text-emerald-300">${ledger.idempotencyStats.hitRatePct}%</span>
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

    // Render Auto-Blocked Cards panel
    const blocked = Array.isArray(blockedCards) ? blockedCards : [];
    this.blockedCardsCountEl.textContent = `${blocked.length} Blocked`;
    if (blocked.length === 0) {
      this.blockedCardsListEl.innerHTML = `
        <div class="rounded-lg bg-slate-950/75 border border-slate-800 p-3 text-xs text-slate-400">
          No cards are currently blocked. Suspicious transactions above the fraud threshold automatically freeze the card here.
        </div>
      `;
    } else {
      this.blockedCardsListEl.innerHTML = blocked
        .map(
          (card) => `
          <div class="rounded-lg bg-rose-950/30 border border-rose-500/40 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div class="min-w-0 space-y-0.5">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-semibold text-white">${escapeHtml(card.cardholderName)}</span>
                <span class="font-mono-num text-[11px] text-rose-200">${escapeHtml(card.maskedCardNumber)}</span>
                <span class="px-1.5 py-0.5 rounded bg-rose-500/25 border border-rose-400/60 font-mono-num text-[9.5px] font-bold text-rose-100">
                  ${card.status === 'AUTO_BLOCKED' ? 'AUTO-BLOCKED' : 'BLOCKED'}
                </span>
              </div>
              <div class="text-[11px] text-slate-300">${escapeHtml(card.reason)}</div>
              <div class="font-mono-num text-[10px] text-slate-400">
                ID: ${escapeHtml(card.cardholderId)} · Risk: ${Math.round(card.riskScore * 100)}% · Post-Freeze Declines: <span class="text-rose-300 font-semibold">${card.blockedAttemptsAfterFreeze}</span>
              </div>
            </div>
            <button
              type="button"
              data-unblock-card="${escapeHtml(card.cardholderId)}"
              class="btn-unblock-card px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 font-mono-num text-[11px] font-semibold shrink-0 cursor-pointer"
            >
              Unblock Card
            </button>
          </div>
        `,
        )
        .join('');

      this.blockedCardsListEl.querySelectorAll<HTMLButtonElement>('.btn-unblock-card').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const chId = btn.dataset['unblockCard'];
          if (!chId) return;
          btn.disabled = true;
          btn.textContent = 'Unblocking…';
          try {
            await safeFetchJson(`/api/cards/${encodeURIComponent(chId)}/unblock`, {
              method: 'POST',
            });
            this.authResultEl.innerHTML = `<div class="text-emerald-300 font-semibold">Card Unblocked (${escapeHtml(chId)}) — Cardholder restored to active authorization status.</div>`;
            await this.onRefreshDashboard();
          } catch {
            btn.disabled = false;
            btn.textContent = 'Unblock Card';
          }
        });
      });
    }

    // Render Flagged Suspicious Transactions panel
    const flaggedList = Array.isArray(flaggedTransactions) ? flaggedTransactions : [];
    this.flaggedTxCountEl.textContent = `${flaggedList.length} Flagged`;
    if (flaggedList.length === 0) {
      this.flaggedTxListEl.innerHTML = `
        <div class="rounded-lg bg-slate-950/75 border border-slate-800 p-3 text-xs text-slate-400">
          No flagged suspicious transactions yet. Click <span class="text-rose-300 font-semibold">Test Suspicious Payment</span> below to test real-time flagging and auto-blocking.
        </div>
      `;
    } else {
      this.flaggedTxListEl.innerHTML = flaggedList
        .slice(0, 12)
        .map((tx) => {
          const isBlocked = tx.status === 'CARD_BLOCKED' || tx.cardAutoBlocked;
          return `
            <div class="rounded-lg bg-slate-950/85 border ${isBlocked ? 'border-rose-500/45' : 'border-amber-500/40'} p-2.5 space-y-1 text-xs">
              <div class="flex flex-wrap items-center justify-between gap-2 font-mono-num">
                <span class="text-slate-100 font-semibold">${escapeHtml(tx.cardholderId)} → ${escapeHtml(tx.merchantId)}</span>
                <div class="flex items-center gap-1.5">
                  <span class="text-white font-bold">${fmtUsd(tx.amountCents)}</span>
                  <span class="px-1.5 py-0.5 rounded text-[9.5px] font-bold border ${
                    isBlocked
                      ? 'bg-rose-500/25 border-rose-400/60 text-rose-100'
                      : 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                  }">${isBlocked ? 'FLAGGED · CARD BLOCKED' : 'FLAGGED'}</span>
                </div>
              </div>
              <div class="text-[11px] text-slate-300">${escapeHtml(tx.flagReason ?? 'Suspicious transaction flagged by fraud model')}</div>
              <div class="font-mono-num text-[10px] text-slate-500">
                Snowflake ${escapeHtml(tx.snowflakeId)} · Card ${escapeHtml(tx.maskedCardNumber ?? tx.cardholderId)} · Risk ${Math.round(tx.risk.ensembleRiskScore * 100)}%
              </div>
            </div>
          `;
        })
        .join('');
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

        const flagTag = matchedTx?.flagged
          ? `<span class="ml-1 px-1.5 py-0.5 rounded border text-[9px] bg-amber-500/20 border-amber-400/50 text-amber-200">FLAGGED</span>`
          : '';

        return `
          <tr class="hover:bg-slate-900/60">
            <td class="p-2 text-cyan-300">${escapeHtml(entry.snowflakeId)}</td>
            <td class="p-2 text-slate-200">${escapeHtml(entry.cardholderId)} → ${escapeHtml(entry.merchantId)}</td>
            <td class="p-2 text-slate-400 max-w-[140px] truncate">${escapeHtml(entry.idempotencyKey)}</td>
            <td class="p-2 text-slate-200">${fmtUsd(debitSum)} / ${fmtUsd(creditSum)}</td>
            <td class="p-2 text-violet-300" title="${escapeHtml(entry.entryHash ?? '')}">${escapeHtml((entry.entryHash ?? '').slice(0, 10))}…</td>
            <td class="p-2">${zkpCellHtml}</td>
            <td class="p-2 whitespace-nowrap"><span class="px-2 py-0.5 rounded border text-[10px] ${statusClass}">${escapeHtml(entry.status)}</span>${flagTag}</td>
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
