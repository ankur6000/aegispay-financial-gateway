import type { ChargebackDossier, PaymentAction, TransactionEvent } from '../../engine/types.ts';
import { authFetch } from '../../lib/firebase.ts';
import { inferDocumentMimeType, safeFetchJson } from '../../lib/safeFetch.ts';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const ACTION_STYLE: Record<PaymentAction, string> = {
  AUTO_SETTLE: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  TRIGGER_3DS_CHALLENGE: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  DETERMINISTIC_ESCROW_HOLD: 'bg-rose-500/20 text-rose-300 border-rose-500/45',
  ESCALATE_TO_HUMAN_ANALYST: 'bg-violet-500/20 text-violet-300 border-violet-500/45',
};

export class WarRoomView {
  readonly root: HTMLElement;
  private dossierListEl!: HTMLElement;
  private txQueueEl!: HTMLElement;
  private traceStageEl!: HTMLElement;
  private statusBannerEl!: HTMLElement;
  private selectedDossierRef: string | null = null;
  private dossiers: ChargebackDossier[] = [];
  private transactions: TransactionEvent[] = [];
  private isAuthenticated = false;
  private onRefreshDashboard: () => Promise<void>;

  private receiptDropEl!: HTMLElement;
  private receiptFileInput!: HTMLInputElement;
  private receiptPreviewEl!: HTMLElement;
  private receiptResultEl!: HTMLElement;
  private uploadedReceipt: {
    base64Data: string;
    mimeType: string;
    fileName: string;
    dataUrl: string;
    sampleMetadata?: Record<string, unknown>;
  } | null = null;

  constructor(onRefreshDashboard: () => Promise<void>) {
    this.onRefreshDashboard = onRefreshDashboard;
    this.root = document.createElement('div');
    this.root.className = 'h-full w-full overflow-y-auto p-4 lg:p-5 space-y-4';
    this.buildLayout();
  }

  private buildLayout(): void {
    this.root.innerHTML = `
      <div class="aegis-panel rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-sm font-semibold tracking-wide text-slate-100">DISPUTE CASES &amp; RECEIPT CHECKER</h2>
          <p class="text-xs text-slate-400">Automatic Evidence Review + Fake Receipt Check → Easy Final Approval or Hold</p>
        </div>
        <div id="warroom-status-banner" class="text-xs font-mono-num text-cyan-300"></div>
      </div>

      <!-- RECEIPT & INVOICE DISPUTE VERIFICATION -->
      <section class="aegis-panel-violet rounded-xl p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-xs font-semibold tracking-wide text-cyan-300">CHECK A RECEIPT FOR FAKE CHANGES</h3>
            <p class="text-[11px] text-slate-400">Drop any receipt image (PNG/JPG) or invoice PDF to check if the shop name, total Rupee amount, or time was altered.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" id="wr-btn-sample-receipt" class="px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-xs font-semibold">
              Create Sample Fake Receipt (PNG)
            </button>
            <button type="button" id="wr-btn-gemini-audit" class="px-2.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 text-xs font-semibold disabled:opacity-45" disabled>
              Check Receipt Against Bank Record
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 xl:grid-cols-12 gap-3">
          <div class="xl:col-span-4 space-y-2">
            <div id="wr-receipt-drop" class="border border-dashed border-cyan-500/40 hover:border-cyan-400/80 bg-slate-950/80 rounded-lg p-3 text-center cursor-pointer transition-colors">
              <div class="text-xs text-slate-200 font-medium">Drag & drop a receipt photo or invoice PDF</div>
              <div class="text-[11px] text-slate-500 mt-0.5">or click to choose a file from your computer</div>
              <input id="wr-receipt-input" type="file" accept="image/png,image/jpeg,application/pdf" class="hidden" />
            </div>
            <div id="wr-receipt-preview" class="bg-slate-950/80 border border-slate-800 rounded-lg p-2.5 text-[11px] font-mono-num text-slate-400 min-h-[84px] flex items-center justify-center">
              No receipt uploaded yet. Upload a file or click "Create Sample Fake Receipt".
            </div>
          </div>

          <div id="wr-receipt-result" class="xl:col-span-8 bg-slate-950/85 border border-slate-800 rounded-lg p-3 text-xs text-slate-400">
            Clear check results (item list, amount difference in ₹, time mismatch, and bank summary) will appear here.
          </div>
        </div>
      </section>

      <div class="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <section class="aegis-panel rounded-xl p-4 xl:col-span-4 space-y-4">
          <div>
            <h3 class="text-xs font-semibold tracking-wide text-slate-200 mb-2">OPEN DISPUTE CASES</h3>
            <div id="warroom-dossier-list" class="space-y-2 max-h-64 overflow-y-auto pr-1"></div>
          </div>

          <div class="border-t border-slate-800 pt-3">
            <h3 class="text-xs font-semibold tracking-wide text-slate-200 mb-2">RECENT HIGH-RISK PAYMENTS</h3>
            <div id="warroom-tx-queue" class="space-y-2 max-h-60 overflow-y-auto pr-1"></div>
          </div>
        </section>

        <section id="warroom-trace-stage" class="aegis-panel rounded-xl p-4 xl:col-span-8 space-y-4"></section>
      </div>
    `;

    this.dossierListEl = this.root.querySelector('#warroom-dossier-list')!;
    this.txQueueEl = this.root.querySelector('#warroom-tx-queue')!;
    this.traceStageEl = this.root.querySelector('#warroom-trace-stage')!;
    this.statusBannerEl = this.root.querySelector('#warroom-status-banner')!;
    this.receiptDropEl = this.root.querySelector('#wr-receipt-drop')!;
    this.receiptFileInput = this.root.querySelector('#wr-receipt-input') as HTMLInputElement;
    this.receiptPreviewEl = this.root.querySelector('#wr-receipt-preview')!;
    this.receiptResultEl = this.root.querySelector('#wr-receipt-result')!;

    this.wireMultimodalUploader();
  }

  private wireMultimodalUploader(): void {
    const geminiBtn = this.root.querySelector('#wr-btn-gemini-audit') as HTMLButtonElement;
    const sampleBtn = this.root.querySelector('#wr-btn-sample-receipt') as HTMLButtonElement;

    const loadFile = (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result ?? '');
        const base64Data = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
        this.uploadedReceipt = {
          base64Data,
          mimeType: inferDocumentMimeType(file),
          fileName: file.name,
          dataUrl,
        };
        geminiBtn.disabled = false;
        this.renderReceiptPreview();
        void this.runForensicAudit('/api/disputes/forensics-local');
      };
      reader.readAsDataURL(file);
    };

    this.receiptDropEl.addEventListener('click', () => this.receiptFileInput.click());
    this.receiptFileInput.addEventListener('change', () => {
      const file = this.receiptFileInput.files?.[0];
      if (file) loadFile(file);
    });
    this.receiptDropEl.addEventListener('dragover', (e) => {
      e.preventDefault();
      this.receiptDropEl.classList.add('border-cyan-300');
    });
    this.receiptDropEl.addEventListener('dragleave', () => {
      this.receiptDropEl.classList.remove('border-cyan-300');
    });
    this.receiptDropEl.addEventListener('drop', (e) => {
      e.preventDefault();
      this.receiptDropEl.classList.remove('border-cyan-300');
      const file = e.dataTransfer?.files?.[0];
      if (file) loadFile(file);
    });

    sampleBtn.addEventListener('click', () => {
      this.generateSampleTamperedReceipt();
      geminiBtn.disabled = false;
      this.renderReceiptPreview();
      void this.runForensicAudit('/api/disputes/forensics-local');
    });

    geminiBtn.addEventListener('click', () => {
      void this.runForensicAudit('/api/ai/dispute-forensics');
    });
  }

  private generateSampleTamperedReceipt(): void {
    const tx = this.transactions[0];
    const ledgerAmt = tx ? Number((tx.amountCents / 100).toFixed(2)) : 4850.0;
    const tamperedTotal = Number((ledgerAmt + 412.5).toFixed(2));
    const taxAmt = Number((tamperedTotal * 0.14).toFixed(2));
    const subAmt = Number((tamperedTotal - taxAmt).toFixed(2));
    const merchant = `${tx?.merchantId ?? 'M-VORTEX-FX'} DIGITAL HOLDINGS`;
    const driftedIso = new Date(Date.now() - 1000 * 60 * 60 * 19).toISOString();
    const loc = 'Zurich, CH (Offshore Terminal #88)';

    const canvas = document.createElement('canvas');
    canvas.width = 460;
    canvas.height = 290;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 16px monospace';
      ctx.fillText(merchant, 24, 38);
      ctx.font = '11px monospace';
      ctx.fillStyle = '#475569';
      ctx.fillText(`TERMINAL: ${loc}`, 24, 58);
      ctx.fillText(`DATE UTC: ${driftedIso}`, 24, 76);
      ctx.fillText(`REF SNOWFLAKE: ${tx?.snowflakeId ?? 'SF-748291044'}`, 24, 94);

      ctx.beginPath();
      ctx.moveTo(24, 110);
      ctx.lineTo(436, 110);
      ctx.strokeStyle = '#94a3b8';
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.font = '12px monospace';
      ctx.fillText('1x OTC Cross-Border Liquidity Voucher', 24, 138);
      ctx.fillText(`₹${subAmt.toFixed(2)}`, 350, 138);
      ctx.fillText('Settlement Tax / Adjustment (14%)', 24, 162);
      ctx.fillText(`₹${taxAmt.toFixed(2)}`, 350, 162);

      ctx.fillStyle = '#dc2626';
      ctx.font = 'bold 15px monospace';
      ctx.fillText(`GRAND TOTAL (ALTERED): ₹${tamperedTotal.toFixed(2)}`, 24, 206);

      ctx.fillStyle = '#64748b';
      ctx.font = '10px monospace';
      ctx.fillText(`CARDHOLDER: ${tx?.cardholderId ?? 'CH-0001'} • AUTH: MANUAL OVERRIDE`, 24, 244);
      ctx.fillText('TAMPERED SAMPLE EVIDENCE GENERATED FOR FORENSIC DEMO', 24, 264);
    }

    const dataUrl = canvas.toDataURL('image/png');
    const base64Data = dataUrl.split(',')[1] ?? '';
    this.uploadedReceipt = {
      base64Data,
      mimeType: 'image/png',
      fileName: 'sample-tampered-receipt.png',
      dataUrl,
      sampleMetadata: {
        merchantName: merchant,
        extractedTotalUsd: tamperedTotal,
        taxTotalUsd: taxAmt,
        receiptTimestamp: driftedIso,
        receiptLocation: loc,
      },
    };
  }

  private renderReceiptPreview(): void {
    if (!this.uploadedReceipt) return;
    if (this.uploadedReceipt.mimeType.startsWith('image/')) {
      this.receiptPreviewEl.innerHTML = `
        <div class="flex items-center gap-3 w-full">
          <img src="${this.uploadedReceipt.dataUrl}" alt="Uploaded receipt preview" class="h-20 w-32 object-cover rounded border border-slate-700 bg-white shrink-0" />
          <div class="min-w-0">
            <div class="text-cyan-300 font-semibold truncate">${escapeHtml(this.uploadedReceipt.fileName)}</div>
            <div class="text-slate-400 text-[10.5px]">${escapeHtml(this.uploadedReceipt.mimeType)} • Staged for forensic audit</div>
          </div>
        </div>
      `;
    } else {
      this.receiptPreviewEl.innerHTML = `
        <div class="text-cyan-300">${escapeHtml(this.uploadedReceipt.fileName)} (${escapeHtml(this.uploadedReceipt.mimeType)}) staged</div>
      `;
    }
  }

  private async runForensicAudit(endpoint: string): Promise<void> {
    if (!this.uploadedReceipt) return;
    const isGemini = endpoint.includes('/api/ai/');
    this.receiptResultEl.innerHTML = `<div class="font-mono-num text-cyan-300">Running ${isGemini ? 'Smart Receipt Check' : 'Instant Bank Record Check'} on ${escapeHtml(this.uploadedReceipt.fileName)}...</div>`;

    try {
      const includeBinary = isGemini && this.uploadedReceipt.base64Data.length <= 1_600_000;
      const payload = {
        ...(includeBinary ? { base64Data: this.uploadedReceipt.base64Data } : {}),
        mimeType: this.uploadedReceipt.mimeType,
        fileName: this.uploadedReceipt.fileName,
        snowflakeId: this.transactions[0]?.snowflakeId,
        sampleMetadata: this.uploadedReceipt.sampleMetadata,
      };
      const targetEndpoint = isGemini && !includeBinary ? '/api/disputes/forensics-local' : endpoint;
      let { ok, data } = await safeFetchJson<{
        forensics?: Record<string, unknown>;
        ledgerContext?: Record<string, unknown>;
        engine?: string;
      }>(targetEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if ((!ok || !data.forensics) && targetEndpoint !== '/api/disputes/forensics-local') {
        const retryLocal = await safeFetchJson<{
          forensics?: Record<string, unknown>;
          ledgerContext?: Record<string, unknown>;
          engine?: string;
        }>('/api/disputes/forensics-local', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mimeType: this.uploadedReceipt.mimeType,
            fileName: this.uploadedReceipt.fileName,
            snowflakeId: this.transactions[0]?.snowflakeId,
            sampleMetadata: this.uploadedReceipt.sampleMetadata,
          }),
        });
        ok = retryLocal.ok;
        data = retryLocal.data;
      }
      if (!ok || !data.forensics || !data.ledgerContext) {
        this.receiptResultEl.innerHTML = `<div class="text-rose-400 font-mono-num">${escapeHtml(data.error || 'Receipt check failed')}</div>`;
        return;
      }

      const f = data.forensics as {
        tamperingVerdict: string;
        merchantName: string;
        extractedTotalUsd: number;
        confidence?: number;
        rebuttalSummary: string;
        discrepancies?: Array<{ type: string; severity: string; detail: string }>;
      };
      const ctx = data.ledgerContext as { amountUsd: number };
      const verdictClass =
        f.tamperingVerdict === 'VERIFIED_CONSISTENT'
          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
          : f.tamperingVerdict === 'SUSPICIOUS_DRIFT'
            ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
            : 'bg-rose-500/20 text-rose-300 border-rose-500/50';

      const discrepanciesHtml = (f.discrepancies ?? [])
        .map(
          (d: { type: string; severity: string; detail: string }) => `
          <div class="p-2 rounded bg-slate-900/90 border border-rose-500/30 text-[11px]">
            <div class="flex items-center justify-between font-mono-num">
              <span class="text-rose-300 font-semibold">${escapeHtml(d.type)}</span>
              <span class="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-200 text-[10px]">${escapeHtml(d.severity)}</span>
            </div>
            <div class="text-slate-300 mt-0.5">${escapeHtml(d.detail)}</div>
          </div>
        `,
        )
        .join('');

      this.receiptResultEl.innerHTML = `
        <div class="space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 font-mono-num">
              <span class="px-2 py-0.5 rounded border text-[11px] font-bold ${verdictClass}">${escapeHtml(String(f.tamperingVerdict))}</span>
              <span class="text-slate-300">${escapeHtml(String(f.merchantName))}</span>
              <span class="text-[10px] text-slate-500">via ${escapeHtml(String(data.engine))}</span>
            </div>
            <div class="font-mono-num text-[11px] text-slate-300">
              Receipt: <span class="text-rose-300 font-semibold">₹${Number(f.extractedTotalUsd).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              vs Ledger: <span class="text-emerald-300 font-semibold">₹${Number(ctx.amountUsd).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              • Conf: <span class="text-cyan-300">${Math.round(Number(f.confidence ?? 0.9) * 100)}%</span>
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-2">${discrepanciesHtml}</div>

          <div class="p-2.5 rounded bg-slate-900/90 border border-violet-500/30 text-[11px] text-slate-200 leading-relaxed">
            <span class="text-violet-300 font-mono-num font-semibold">REBUTTAL SUMMARY: </span>
            ${escapeHtml(String(f.rebuttalSummary))}
          </div>
        </div>
      `;
    } catch (error) {
      this.receiptResultEl.innerHTML = `<div class="text-rose-400 font-mono-num">${escapeHtml(error instanceof Error ? error.message : String(error))}</div>`;
    }
  }

  setAuthenticated(signedIn: boolean): void {
    this.isAuthenticated = signedIn;
  }

  private lastRenderFingerprint = '';

  update(dossiers: ChargebackDossier[], transactions: TransactionEvent[]): void {
    this.dossiers = dossiers;
    this.transactions = transactions;
    if (!this.selectedDossierRef && dossiers.length > 0) {
      this.selectedDossierRef = dossiers[0].disputeRef;
    }
    const fp = `${this.selectedDossierRef ?? ''}|${dossiers.map((d) => `${d.disputeRef}:${d.finalDecision}:${d.hitlOverride}`).join(',')}|${transactions[0]?.snowflakeId ?? ''}`;
    if (fp === this.lastRenderFingerprint) return;
    this.lastRenderFingerprint = fp;
    this.renderLists();
    this.renderStage();
  }

  selectDossier(disputeRef: string): void {
    this.selectedDossierRef = disputeRef;
    this.lastRenderFingerprint = '';
    this.renderLists();
    this.renderStage();
  }

  async runTriage(snowflakeId: string): Promise<void> {
    this.statusBannerEl.textContent = `Running 5-node fan-out triage on ${snowflakeId}...`;
    try {
      const res = await fetch('/api/agents/triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ snowflakeId }),
      });
      const data = await res.json();
      if (data.dossier) {
        this.selectedDossierRef = data.dossier.disputeRef;
        this.statusBannerEl.textContent = `Dossier ${data.dossier.disputeRef} arbitrated (${data.dossier.finalDecision})`;
      }
      await this.onRefreshDashboard();
    } catch (error) {
      this.statusBannerEl.textContent = `Triage failed: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  private async overrideDecision(disputeRef: string, decision: PaymentAction): Promise<void> {
    this.statusBannerEl.textContent = `Applying HITL override (${decision})...`;
    try {
      const res = await fetch('/api/agents/override', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ disputeRef, decision }),
      });
      const data = await res.json();
      if (data.dossier && this.isAuthenticated) {
        await authFetch('/api/db/disputes', {
          method: 'POST',
          body: JSON.stringify({ dossier: data.dossier }),
        }).catch(() => {});
      }
      this.statusBannerEl.textContent = `HITL override recorded: ${decision}`;
      await this.onRefreshDashboard();
    } catch (error) {
      this.statusBannerEl.textContent = `Override error: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  private renderLists(): void {
    if (this.dossiers.length === 0) {
      this.dossierListEl.innerHTML = `<div class="text-xs text-slate-500">No dossiers generated yet. Run triage on any transaction below.</div>`;
    } else {
      this.dossierListEl.innerHTML = this.dossiers
        .map((d) => {
          const active = d.disputeRef === this.selectedDossierRef;
          return `
            <button type="button" data-dossier="${escapeHtml(d.disputeRef)}" class="dossier-select-btn w-full text-left p-2.5 rounded-lg border transition-colors ${
              active
                ? 'bg-cyan-500/15 border-cyan-400/60'
                : 'bg-slate-950/80 border-slate-800 hover:border-slate-600'
            }">
              <div class="flex items-center justify-between text-xs font-mono-num">
                <span class="text-cyan-300 font-semibold">${escapeHtml(d.disputeRef)}</span>
                <span class="px-1.5 py-0.5 rounded border text-[10px] ${ACTION_STYLE[d.finalDecision]}">${escapeHtml(d.finalDecision)}</span>
              </div>
              <div class="text-[11px] font-mono-num text-slate-400 mt-1">
                TX: ${escapeHtml(d.snowflakeId)} • ${escapeHtml(d.reasonCode)} ${d.hitlOverride ? '• HITL OVERRIDE' : ''}
              </div>
            </button>
          `;
        })
        .join('');

      this.dossierListEl.querySelectorAll('.dossier-select-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ref = btn.getAttribute('data-dossier');
          if (ref) this.selectDossier(ref);
        });
      });
    }

    const candidates = this.transactions.slice(0, 10);
    this.txQueueEl.innerHTML = candidates
      .map(
        (tx) => `
        <div class="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-950/80 border border-slate-800 text-xs font-mono-num">
          <div class="min-w-0">
            <div class="text-slate-200 truncate">${escapeHtml(tx.cardholderId)} → ${escapeHtml(tx.merchantId)}</div>
            <div class="text-[11px] text-slate-400">₹${(tx.amountCents / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} • Risk ${(tx.risk.ensembleRiskScore * 100).toFixed(0)}%</div>
          </div>
          <button type="button" data-tx="${escapeHtml(tx.snowflakeId)}" class="run-triage-btn px-2 py-1 rounded bg-violet-500/20 hover:bg-violet-500/35 border border-violet-400/40 text-violet-200 text-[11px] shrink-0">Triage</button>
        </div>
      `,
      )
      .join('');

    this.txQueueEl.querySelectorAll('.run-triage-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-tx');
        if (id) void this.runTriage(id);
      });
    });
  }

  private renderStage(): void {
    const d = this.dossiers.find((item) => item.disputeRef === this.selectedDossierRef) ?? this.dossiers[0];
    if (!d) {
      this.traceStageEl.innerHTML = `<div class="text-sm text-slate-400 p-8 text-center">Select a transaction and click "Triage" to execute the LangGraph Supervisor workflow.</div>`;
      return;
    }

    const stepsHtml = d.steps
      .map((step, i) => {
        const evidencePairs = Object.entries(step.evidence)
          .map(
            ([k, v]) =>
              `<span class="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-mono-num text-slate-300"><span class="text-slate-500">${escapeHtml(k)}:</span> ${escapeHtml(Array.isArray(v) ? v.join(', ') : String(v))}</span>`,
          )
          .join('');
        return `
          <div class="bg-slate-950/80 border border-slate-800 rounded-lg p-3">
            <div class="flex items-center justify-between text-xs font-mono-num">
              <div class="flex items-center gap-2">
                <span class="w-5 h-5 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 inline-flex items-center justify-center text-[10px]">${i + 1}</span>
                <span class="font-semibold text-slate-100">${escapeHtml(step.node)}</span>
              </div>
              <span class="text-emerald-400">${step.status} • ${step.durationMs}ms</span>
            </div>
            <p class="text-xs text-slate-300 mt-1.5">${escapeHtml(step.summary)}</p>
            <div class="flex flex-wrap gap-1.5 mt-2">${evidencePairs}</div>
          </div>
        `;
      })
      .join('');

    this.traceStageEl.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <div class="flex items-center gap-2">
            <span class="font-mono-num text-base font-semibold text-cyan-300">${escapeHtml(d.disputeRef)}</span>
            <span class="px-2 py-0.5 rounded border text-xs font-mono-num ${ACTION_STYLE[d.finalDecision]}">${escapeHtml(d.finalDecision)}</span>
            ${d.hitlOverride ? '<span class="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-mono-num">HITL SIGNED</span>' : ''}
          </div>
          <div class="text-xs font-mono-num text-slate-400 mt-1">
            Reason: ${escapeHtml(d.reasonCode)} • Policy: ${escapeHtml(d.policyCitation)} • Sig: ${escapeHtml(d.signatureHash.slice(0, 16))}…
          </div>
        </div>
        <div class="text-right font-mono-num">
          <div class="text-[10px] text-slate-500">CONFIDENCE</div>
          <div class="text-sm font-semibold text-emerald-300">${(d.confidence * 100).toFixed(1)}%</div>
        </div>
      </div>

      <div class="space-y-2">${stepsHtml}</div>

      <div class="bg-slate-950/90 border border-violet-500/30 rounded-lg p-3">
        <div class="text-xs font-semibold text-violet-300 mb-1">CASE EVIDENCE SUMMARY</div>
        <p class="text-xs text-slate-200 leading-relaxed">${escapeHtml(d.narrativeSummary)}</p>
      </div>

      <div class="border-t border-slate-800 pt-3">
        <div class="text-xs font-semibold text-slate-300 mb-2">MANUAL ANALYST DECISION (OVERRIDE)</div>
        <div class="flex flex-wrap gap-2">
          ${(['AUTO_SETTLE', 'TRIGGER_3DS_CHALLENGE', 'DETERMINISTIC_ESCROW_HOLD', 'ESCALATE_TO_HUMAN_ANALYST'] as PaymentAction[])
            .map(
              (act) =>
                `<button type="button" data-override-action="${act}" class="hitl-override-btn px-3 py-1.5 rounded-lg border text-xs font-mono-num transition-colors ${ACTION_STYLE[act]} hover:opacity-90">${act}</button>`,
            )
            .join('')}
        </div>
      </div>
    `;

    this.traceStageEl.querySelectorAll('.hitl-override-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.getAttribute('data-override-action') as PaymentAction | null;
        if (action) void this.overrideDecision(d.disputeRef, action);
      });
    });
  }
}
