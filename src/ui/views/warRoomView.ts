import type { ChargebackDossier, PaymentAction, TransactionEvent } from '../../engine/types.ts';
import { authFetch } from '../../lib/firebase.ts';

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
          <h2 class="text-sm font-semibold tracking-wide text-slate-100">AGENTIC AI "ZERO-LOSS" DISPUTE & RISK WAR ROOM</h2>
          <p class="text-xs text-slate-400">Bounded Autonomy: Parallel LLM/RAG investigation → Deterministic Settlement Arbitrator</p>
        </div>
        <div id="warroom-status-banner" class="text-xs font-mono-num text-cyan-300"></div>
      </div>

      <div class="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <section class="aegis-panel rounded-xl p-4 xl:col-span-4 space-y-4">
          <div>
            <h3 class="text-xs font-semibold tracking-wide text-slate-200 mb-2">ARBITRATED CHARGEBACK DOSSIERS</h3>
            <div id="warroom-dossier-list" class="space-y-2 max-h-64 overflow-y-auto pr-1"></div>
          </div>

          <div class="border-t border-slate-800 pt-3">
            <h3 class="text-xs font-semibold tracking-wide text-slate-200 mb-2">RECENT HIGH-RISK TRANSACTIONS</h3>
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
            <div class="text-[11px] text-slate-400">$${(tx.amountCents / 100).toFixed(2)} • Risk ${(tx.risk.ensembleRiskScore * 100).toFixed(0)}%</div>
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
        <div class="text-xs font-semibold text-violet-300 mb-1">SIGNED CHARGEBACK EVIDENCE DOSSIER</div>
        <p class="text-xs text-slate-200 leading-relaxed">${escapeHtml(d.narrativeSummary)}</p>
      </div>

      <div class="border-t border-slate-800 pt-3">
        <div class="text-xs font-semibold text-slate-300 mb-2">HUMAN-IN-THE-LOOP (HITL) DETERMINISTIC ARBITRATION OVERRIDE</div>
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
