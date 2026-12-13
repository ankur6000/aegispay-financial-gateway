import type { CompiledPolicyRule } from '../../engine/ruleEngine.ts';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const RULE_PRESETS = [
  {
    label: 'High-Value Crypto Escrow',
    text: 'Escrow hold transactions >= $2,000 on high-risk crypto MCC with device velocity >= 5 tx/hr',
  },
  {
    label: 'Impossible Travel 3DS',
    text: 'Trigger 3DS challenge when geo velocity >= 1200 km/h and amount >= $500',
  },
  {
    label: 'Synthetic Shared Device',
    text: 'Escrow hold synthetic identity transactions with shared device and amount >= $1,000',
  },
  {
    label: 'SCC Collusion Ring Guard',
    text: 'Escrow hold any entity detected in an SCC wash-trading ring or geo velocity >= 1800 km/h',
  },
];

export class RuleStudioView {
  readonly root: HTMLElement;
  private rules: CompiledPolicyRule[] = [];
  private selectedRuleId: string | null = null;
  private policyInput!: HTMLTextAreaElement;
  private autoPublishCheck!: HTMLInputElement;
  private statusEl!: HTMLElement;
  private astCodeEl!: HTMLElement;
  private backtestKpiEl!: HTMLElement;
  private backtestSamplesEl!: HTMLElement;
  private rulesListEl!: HTMLElement;
  private activeCountBadgeEl!: HTMLElement;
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
          <h2 class="text-sm font-semibold tracking-wide text-slate-100">NEURO-SYMBOLIC RULE STUDIO & 5,000-EVENT BACKTESTER</h2>
          <p class="text-xs text-slate-400">Compile natural-language risk policies into executable JSON ASTs, backtest against 5,000 historical events, and hot-publish to the live gateway stream.</p>
        </div>
        <div id="rs-active-badge" class="px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-mono-num font-semibold">
          1 LIVE RULE ENFORCING
        </div>
      </div>

      <div class="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <!-- LEFT: COMPILER & AST -->
        <section class="aegis-panel rounded-xl p-4 xl:col-span-5 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-xs font-semibold tracking-wide text-cyan-300">NATURAL-LANGUAGE POLICY COMPILER</h3>
            <span class="text-[10px] font-mono-num text-slate-500">STRICT JSON AST SCHEMA</span>
          </div>

          <div class="flex flex-wrap gap-1.5">
            ${RULE_PRESETS.map(
              (p, i) => `
              <button type="button" data-preset-idx="${i}" class="rs-preset-btn px-2 py-1 rounded-md bg-slate-950 hover:bg-slate-900 border border-slate-700 hover:border-cyan-400/50 text-[11px] text-slate-300 transition-colors">
                ${escapeHtml(p.label)}
              </button>
            `,
            ).join('')}
          </div>

          <textarea id="rs-policy-input" rows="3" class="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-xs font-mono-num text-slate-100 focus:outline-none focus:border-cyan-400/70" placeholder="Describe a risk policy in plain English...">${escapeHtml(RULE_PRESETS[0].text)}</textarea>

          <label class="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input id="rs-auto-publish" type="checkbox" checked class="accent-cyan-400" />
            <span>Auto-publish compiled rule to live authorization stream</span>
          </label>

          <div class="flex flex-wrap gap-2">
            <button type="button" id="rs-btn-gemini" class="flex-1 px-3 py-2 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/55 text-cyan-200 text-xs font-semibold">
              Compile with Gemini
            </button>
            <button type="button" id="rs-btn-local" class="flex-1 px-3 py-2 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/55 text-violet-200 text-xs font-semibold">
              Compile Locally (Fast)
            </button>
          </div>

          <div id="rs-status" class="text-xs font-mono-num bg-slate-950/80 border border-slate-800 rounded-lg p-2.5 text-slate-400">
            Ready to compile natural-language policy into verified AST predicates.
          </div>

          <div class="space-y-1.5 pt-1">
            <div class="flex items-center justify-between text-[11px] font-mono-num">
              <span class="text-slate-400">COMPILED EXECUTABLE JSON AST</span>
              <span class="text-cyan-400">DETERMINISTIC EVALUATOR</span>
            </div>
            <pre id="rs-ast-code" class="bg-slate-950 border border-slate-800 rounded-lg p-3 text-[11px] font-mono-num text-cyan-200 overflow-x-auto max-h-60 overflow-y-auto"></pre>
          </div>
        </section>

        <!-- RIGHT: 5,000-EVENT BACKTESTER & LIVE REGISTRY -->
        <section class="aegis-panel rounded-xl p-4 xl:col-span-7 space-y-4">
          <div>
            <div class="flex items-center justify-between mb-2">
              <h3 class="text-xs font-semibold tracking-wide text-slate-100">5,000-EVENT HISTORICAL BACKTEST IMPACT</h3>
              <span class="text-[11px] font-mono-num text-slate-400">CAUGHT FRAUD ($) vs. FALSE POSITIVE (%)</span>
            </div>
            <div id="rs-backtest-kpis" class="grid grid-cols-2 sm:grid-cols-4 gap-2.5"></div>
          </div>

          <div>
            <div class="flex items-center justify-between mb-1.5">
              <h4 class="text-[11px] font-semibold tracking-wide text-slate-300">SAMPLE MATCHED HISTORICAL EVENTS</h4>
              <span class="text-[10px] font-mono-num text-slate-500">CORPUS: 5,000 ARCHIVED TRANSACTIONS</span>
            </div>
            <div class="overflow-x-auto border border-slate-800 rounded-lg">
              <table class="w-full text-left border-collapse text-[11px] font-mono-num">
                <thead class="bg-slate-950 text-slate-400">
                  <tr>
                    <th class="p-2 border-b border-slate-800">Event ID</th>
                    <th class="p-2 border-b border-slate-800">Amount</th>
                    <th class="p-2 border-b border-slate-800">Geo Velocity</th>
                    <th class="p-2 border-b border-slate-800">Ground Truth</th>
                  </tr>
                </thead>
                <tbody id="rs-backtest-samples" class="divide-y divide-slate-800/70"></tbody>
              </table>
            </div>
          </div>

          <div class="border-t border-slate-800 pt-3">
            <div class="flex items-center justify-between mb-2">
              <h3 class="text-xs font-semibold tracking-wide text-slate-100">COMPILED POLICY REGISTRY & LIVE STREAM ENFORCEMENT</h3>
              <span class="text-[10px] font-mono-num text-slate-400">HOT-SWAP WITHOUT GATEWAY RESTART</span>
            </div>
            <div id="rs-rules-list" class="space-y-2 max-h-60 overflow-y-auto pr-1"></div>
          </div>
        </section>
      </div>
    `;

    this.policyInput = this.root.querySelector('#rs-policy-input') as HTMLTextAreaElement;
    this.autoPublishCheck = this.root.querySelector('#rs-auto-publish') as HTMLInputElement;
    this.statusEl = this.root.querySelector('#rs-status')!;
    this.astCodeEl = this.root.querySelector('#rs-ast-code')!;
    this.backtestKpiEl = this.root.querySelector('#rs-backtest-kpis')!;
    this.backtestSamplesEl = this.root.querySelector('#rs-backtest-samples')!;
    this.rulesListEl = this.root.querySelector('#rs-rules-list')!;
    this.activeCountBadgeEl = this.root.querySelector('#rs-active-badge')!;

    this.root.querySelectorAll('.rs-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-preset-idx') ?? '0');
        const preset = RULE_PRESETS[idx];
        if (preset) {
          this.policyInput.value = preset.text;
        }
      });
    });

    this.root.querySelector('#rs-btn-gemini')?.addEventListener('click', () => {
      void this.compilePolicy('/api/ai/compile-rule', 'Gemini Structured Schema');
    });
    this.root.querySelector('#rs-btn-local')?.addEventListener('click', () => {
      void this.compilePolicy('/api/rules/compile-local', 'Deterministic Symbolic Compiler');
    });
  }

  private async compilePolicy(endpoint: string, label: string): Promise<void> {
    const policyText = this.policyInput.value.trim();
    if (!policyText) return;
    this.statusEl.innerHTML = `<span class="text-cyan-300">Compiling & backtesting across 5,000 events via ${escapeHtml(label)}...</span>`;

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          policyText,
          publish: this.autoPublishCheck.checked,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        this.statusEl.innerHTML = `<span class="text-rose-400">${escapeHtml(data.error || 'Compilation failed')}.</span> <span class="text-slate-400">You can also run "Compile Locally (Fast)" for deterministic AST synthesis.</span>`;
        return;
      }

      if (data.rule?.id) {
        this.selectedRuleId = data.rule.id;
      }
      if (Array.isArray(data.rules)) {
        this.update(data.rules as CompiledPolicyRule[]);
      }
      this.statusEl.innerHTML = `<span class="text-emerald-300 font-semibold">Compiled ${escapeHtml(data.rule.id)} (${escapeHtml(data.rule.compiledBy)})</span> — caught <span class="text-cyan-300">$${Number(data.rule.backtest.caughtFraudUsd).toLocaleString()}</span> fraud at <span class="text-amber-300">${data.rule.backtest.falsePositivePct}%</span> FP rate.`;
      await this.onRefreshDashboard();
    } catch (error) {
      this.statusEl.innerHTML = `<span class="text-rose-400">Error: ${escapeHtml(error instanceof Error ? error.message : String(error))}</span>`;
    }
  }

  private async togglePublish(ruleId: string, nextPublished: boolean): Promise<void> {
    try {
      const res = await fetch(`/api/rules/${encodeURIComponent(ruleId)}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ published: nextPublished }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.rules)) {
        this.update(data.rules as CompiledPolicyRule[]);
        this.statusEl.innerHTML = `<span class="text-cyan-300">${escapeHtml(ruleId)} ${nextPublished ? 'published to live authorization stream' : 'paused from live enforcement'}.</span>`;
        await this.onRefreshDashboard();
      }
    } catch (error) {
      this.statusEl.innerHTML = `<span class="text-rose-400">${escapeHtml(error instanceof Error ? error.message : String(error))}</span>`;
    }
  }

  private lastFingerprint = '';

  update(rules: CompiledPolicyRule[]): void {
    this.rules = rules;
    if (!this.selectedRuleId && rules.length > 0) {
      this.selectedRuleId = rules[0].id;
    }
    const fp = `${this.selectedRuleId ?? ''}|${rules.map((r) => `${r.id}:${r.published}:${r.liveHits}`).join(',')}`;
    if (fp === this.lastFingerprint) return;
    this.lastFingerprint = fp;

    const activeCount = rules.filter((r) => r.published).length;
    this.activeCountBadgeEl.textContent = `${activeCount} LIVE RULE${activeCount === 1 ? '' : 'S'} ENFORCING`;

    const selected = rules.find((r) => r.id === this.selectedRuleId) ?? rules[0];
    if (selected) {
      const astPayload = {
        ruleId: selected.id,
        name: selected.name,
        compiledBy: selected.compiledBy,
        combinator: selected.combinator,
        conditions: selected.conditions,
        action: selected.action,
        rationale: selected.rationale,
      };
      this.astCodeEl.textContent = JSON.stringify(astPayload, null, 2);

      const bt = selected.backtest;
      this.backtestKpiEl.innerHTML = `
        <div class="bg-slate-950/90 border border-emerald-500/30 rounded-lg p-2.5 font-mono-num">
          <div class="text-[10px] text-slate-400">CAUGHT FRAUD ($)</div>
          <div class="text-base font-bold text-emerald-300 mt-0.5">$${bt.caughtFraudUsd.toLocaleString()}</div>
          <div class="text-[10px] text-slate-500">${bt.caughtFraudCount} fraud tx blocked</div>
        </div>
        <div class="bg-slate-950/90 border border-amber-500/30 rounded-lg p-2.5 font-mono-num">
          <div class="text-[10px] text-slate-400">FALSE POSITIVE IMPACT</div>
          <div class="text-base font-bold text-amber-300 mt-0.5">${bt.falsePositivePct}%</div>
          <div class="text-[10px] text-slate-500">${bt.falsePositiveCount} legit tx affected</div>
        </div>
        <div class="bg-slate-950/90 border border-cyan-500/30 rounded-lg p-2.5 font-mono-num">
          <div class="text-[10px] text-slate-400">PRECISION</div>
          <div class="text-base font-bold text-cyan-300 mt-0.5">${bt.precisionPct}%</div>
          <div class="text-[10px] text-slate-500">${bt.matchedCount} matched / ${bt.evaluatedCount}</div>
        </div>
        <div class="bg-slate-950/90 border border-violet-500/30 rounded-lg p-2.5 font-mono-num">
          <div class="text-[10px] text-slate-400">FRAUD RECALL</div>
          <div class="text-base font-bold text-violet-300 mt-0.5">${bt.recallPct}%</div>
          <div class="text-[10px] text-slate-500">of $${bt.totalFraudUsd.toLocaleString()} archive</div>
        </div>
      `;

      this.backtestSamplesEl.innerHTML =
        bt.sampleMatches.length > 0
          ? bt.sampleMatches
              .map(
                (m) => `
              <tr class="hover:bg-slate-900/60">
                <td class="p-2 text-cyan-300">${escapeHtml(m.id)}</td>
                <td class="p-2 text-slate-200">$${m.amountUsd.toFixed(2)}</td>
                <td class="p-2 text-slate-300">${m.geoVelocityKmh.toLocaleString()} km/h</td>
                <td class="p-2">
                  <span class="px-1.5 py-0.5 rounded text-[10px] border ${
                    m.isActualFraud
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                  }">${m.isActualFraud ? 'TRUE FRAUD CAUGHT' : 'FALSE POSITIVE'}</span>
                </td>
              </tr>
            `,
              )
              .join('')
          : `<tr><td colspan="4" class="p-3 text-center text-slate-500">No historical records matched this predicate.</td></tr>`;
    }

    this.rulesListEl.innerHTML = rules
      .map((r) => {
        const isSel = r.id === this.selectedRuleId;
        return `
          <div class="p-2.5 rounded-lg border transition-colors ${
            isSel ? 'bg-cyan-500/10 border-cyan-400/50' : 'bg-slate-950/80 border-slate-800'
          }">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <button type="button" data-select-rule="${escapeHtml(r.id)}" class="rs-select-rule text-left min-w-0 flex-1">
                <div class="flex items-center gap-2 font-mono-num text-xs">
                  <span class="text-cyan-300 font-semibold">${escapeHtml(r.id)}</span>
                  <span class="text-slate-100 font-medium truncate">${escapeHtml(r.name)}</span>
                  <span class="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] text-slate-400">${escapeHtml(r.compiledBy)}</span>
                </div>
                <div class="text-[11px] font-mono-num text-slate-400 mt-0.5">
                  Action: <span class="text-violet-300">${escapeHtml(r.action)}</span> • Live Hits: <span class="text-emerald-300">${r.liveHits}</span> • Caught $${r.backtest.caughtFraudUsd.toLocaleString()} (${r.backtest.falsePositivePct}% FP)
                </div>
              </button>
              <button type="button" data-toggle-rule="${escapeHtml(r.id)}" data-next-pub="${r.published ? 'false' : 'true'}" class="rs-toggle-pub px-2.5 py-1 rounded-md border text-[11px] font-mono-num font-semibold shrink-0 ${
                r.published
                  ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300 hover:bg-rose-500/20 hover:border-rose-400/50 hover:text-rose-200'
                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-cyan-500/20 hover:border-cyan-400/50 hover:text-cyan-200'
              }">
                ${r.published ? 'LIVE • Pause' : 'Publish to Live'}
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    this.rulesListEl.querySelectorAll('.rs-select-rule').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-select-rule');
        if (id) {
          this.selectedRuleId = id;
          this.lastFingerprint = '';
          this.update(this.rules);
        }
      });
    });

    this.rulesListEl.querySelectorAll('.rs-toggle-pub').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-toggle-rule');
        const nextPub = btn.getAttribute('data-next-pub') === 'true';
        if (id) void this.togglePublish(id, nextPub);
      });
    });
  }
}
