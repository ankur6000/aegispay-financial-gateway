import type {
  BanditAction,
  BanditPolicyState,
  GraphSagePoint,
  MlOpsGovernanceState,
  TransactionDnaAnalysis,
} from '../../engine/deepMlEngine.ts';
import type { ChaosScenario } from '../../engine/types.ts';

export interface DeepMlViewPayload {
  transactionDna: TransactionDnaAnalysis;
  graphSageEmbeddings: GraphSagePoint[];
  bandit: BanditPolicyState;
  mlops: MlOpsGovernanceState;
  scenario: ChaosScenario;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const CLUSTER_COLORS: Record<GraphSagePoint['cluster'], string> = {
  LEGITIMATE: '#00F0FF',
  STEPUP: '#F59E0B',
  FRAUD_MANIFOLD: '#EF4444',
};

export class DeepMlOpsView {
  readonly root: HTMLElement;
  private scatterCanvas!: HTMLCanvasElement;
  private scatterCtx!: CanvasRenderingContext2D;
  private tooltipEl!: HTMLElement;
  private nodeBreakdownEl!: HTMLElement;

  private points: GraphSagePoint[] = [];
  private selectedPoint: GraphSagePoint | null = null;
  private hoveredPoint: GraphSagePoint | null = null;
  private lastPayload: DeepMlViewPayload | null = null;

  // Interactive scatter zoom/pan state
  private zoom = 1.0;
  private panX = 0;
  private panY = 0;
  private dragging = false;
  private dragStart = { x: 0, y: 0 };
  private didDrag = false;
  private width = 640;
  private height = 310;
  private dpr = 1;

  private onFocusGraphNode: (nodeId: string) => void;
  private onTriggerScenario: (scenario: ChaosScenario) => Promise<void>;
  private onBanditAppetiteChange: (value: number) => Promise<void>;
  private onPromoteModel: () => Promise<void>;

  constructor(callbacks: {
    onFocusGraphNode: (nodeId: string) => void;
    onTriggerScenario: (scenario: ChaosScenario) => Promise<void>;
    onBanditAppetiteChange: (value: number) => Promise<void>;
    onPromoteModel: () => Promise<void>;
  }) {
    this.onFocusGraphNode = callbacks.onFocusGraphNode;
    this.onTriggerScenario = callbacks.onTriggerScenario;
    this.onBanditAppetiteChange = callbacks.onBanditAppetiteChange;
    this.onPromoteModel = callbacks.onPromoteModel;

    this.root = document.createElement('div');
    this.root.className = 'h-full w-full overflow-y-auto p-4 lg:p-5 space-y-4 bg-[#05070B]';
    this.buildLayout();
    this.bindInteractions();
  }

  private buildLayout(): void {
    this.root.innerHTML = `
      <!-- Row 1: Inductive GraphSAGE Latent Manifold + Contextual Bandit RL Optimizer -->
      <div class="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <!-- Inductive GraphSAGE Latent Embedding Visualizer -->
        <section class="aegis-panel rounded-xl p-4 xl:col-span-7 flex flex-col gap-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="text-sm font-semibold tracking-wide text-slate-100">Inductive GraphSAGE 2D Latent Embedding Manifold</h2>
              <p class="text-xs text-slate-400">Real-time 2-hop neighborhood aggregation projection · Click any point to inspect &amp; highlight in 2D Forensic Graph</p>
            </div>
            <div class="flex items-center gap-1.5">
              <button type="button" id="btn-gnn-smurf" class="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/50 text-rose-200 text-[11px] font-semibold whitespace-nowrap">
                Trigger Smurfing Evasion
              </button>
              <button type="button" id="btn-gnn-reset" class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-medium whitespace-nowrap">
                Reset Zoom
              </button>
            </div>
          </div>

          <div class="relative rounded-lg border border-slate-800 bg-[#05070B] overflow-hidden" id="gnn-canvas-wrap" style="height: 300px;">
            <canvas id="gnn-scatter-canvas" data-testid="gnn-scatter-canvas" class="block w-full h-full cursor-crosshair"></canvas>
            <div id="gnn-hover-tooltip" class="hidden pointer-events-none absolute z-30 w-60 rounded-lg p-2.5 text-[11px] font-mono-num shadow-2xl" style="background: rgba(13, 18, 28, 0.92); border: 1px solid rgba(0, 240, 255, 0.35);"></div>
            <div class="pointer-events-none absolute top-2.5 left-3 flex items-center gap-3 text-[10.5px] font-mono-num text-slate-300">
              <span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-[#00F0FF] inline-block"></span>Legitimate Cluster</span>
              <span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-[#F59E0B] inline-block"></span>Step-Up Anomaly</span>
              <span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-[#EF4444] inline-block"></span>Crimson Fraud Manifold</span>
            </div>
          </div>

          <div id="gnn-node-breakdown" class="rounded-lg bg-slate-950/85 border border-slate-800 p-3 text-xs">
            <div class="text-slate-400">Click any point in the GraphSAGE latent manifold above to inspect its 2-Hop Neighbor Risk, Shared Device Degree, and Merchant Chargeback Rate.</div>
          </div>
        </section>

        <!-- Contextual Multi-Armed Bandit (RL) Dynamic Friction & Revenue Optimizer -->
        <section class="aegis-panel rounded-xl p-4 xl:col-span-5 flex flex-col justify-between gap-3">
          <div class="space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div>
                <h2 class="text-sm font-semibold tracking-wide text-slate-100">Contextual Bandit (RL) Friction &amp; Revenue Optimizer</h2>
                <p class="text-xs text-slate-400">LinUCB 4-arm policy balancing customer LTV retention against fraud loss</p>
              </div>
              <span id="bandit-mode-label" class="font-mono-num text-[11px] text-cyan-300 font-semibold whitespace-nowrap">Balanced</span>
            </div>

            <!-- Interactive Business Risk Appetite Slider -->
            <div class="rounded-lg bg-slate-950/85 border border-cyan-500/30 p-3 space-y-2">
              <div class="flex items-center justify-between text-xs font-mono-num">
                <span class="text-slate-300 font-semibold">Business Risk Appetite</span>
                <span id="bandit-appetite-val" class="text-cyan-300 font-bold">50 / 100</span>
              </div>
              <input id="bandit-appetite-slider" type="range" min="0" max="100" step="1" value="50" aria-label="Business Risk Appetite Slider" class="w-full accent-cyan-400 cursor-pointer" />
              <div class="flex items-center justify-between text-[10px] font-mono-num text-slate-400">
                <span>Growth / Low Friction</span>
                <span>Balanced</span>
                <span>Strict Zero-Loss</span>
              </div>
            </div>

            <!-- False-Decline vs. Fraud Loss Trade-off KPIs -->
            <div class="grid grid-cols-2 gap-2 font-mono-num">
              <div class="rounded-lg bg-slate-950/80 border border-emerald-500/30 p-2.5">
                <div class="text-[10px] text-slate-400">Net Retained Revenue</div>
                <div id="bandit-retained-rev" class="text-base font-bold text-emerald-300 mt-0.5">—</div>
              </div>
              <div class="rounded-lg bg-slate-950/80 border border-rose-500/30 p-2.5">
                <div class="text-[10px] text-slate-400">Fraud Loss Prevented</div>
                <div id="bandit-fraud-saved" class="text-base font-bold text-cyan-300 mt-0.5">—</div>
              </div>
              <div class="rounded-lg bg-slate-950/80 border border-amber-500/30 p-2.5">
                <div class="text-[10px] text-slate-400">False Decline Rate</div>
                <div id="bandit-fd-rate" class="text-base font-bold text-amber-300 mt-0.5">—%</div>
              </div>
              <div class="rounded-lg bg-slate-950/80 border border-slate-800 p-2.5">
                <div class="text-[10px] text-slate-400">Frictionless Approve</div>
                <div id="bandit-frictionless" class="text-base font-bold text-slate-100 mt-0.5">—%</div>
              </div>
            </div>

            <!-- 4-Arm Bandit Action Distribution -->
            <div class="space-y-2" id="bandit-arms-slot"></div>
          </div>

          <div class="border-t border-slate-800 pt-2.5 font-mono-num text-[10.5px] text-slate-400 flex items-center justify-between" id="bandit-cutoffs-bar">
            <span>Cutoffs — Step-Up: 0.44 · Micro-Hold: 0.67 · Hard Decline: 0.83</span>
          </div>
        </section>
      </div>

      <!-- Row 2: MLOps Concept Drift Monitor (PSI Gauge) & Shadow Champion-Challenger Router -->
      <div class="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <!-- Real-Time Concept Drift (PSI Gauge) -->
        <section class="aegis-panel rounded-xl p-4 xl:col-span-5 flex flex-col gap-3">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h2 class="text-sm font-semibold tracking-wide text-slate-100">Real-Time Concept Drift Monitor (PSI)</h2>
              <p class="text-xs text-slate-400">Population Stability Index across live payment feature distributions</p>
            </div>
            <div id="psi-overall-readout" class="font-mono-num text-xs font-bold text-emerald-300">PSI 0.04 · STABLE</div>
          </div>

          <div id="psi-features-list" class="space-y-2.5"></div>

          <div class="text-[11px] font-mono-num text-slate-400 border-t border-slate-800 pt-2.5 flex items-center justify-between">
            <span>Thresholds: &lt;0.10 Stable · 0.10–0.25 Moderate · &gt;0.25 Severe Drift</span>
          </div>
        </section>

        <!-- Shadow Champion vs Challenger Model Governance -->
        <section class="aegis-panel rounded-xl p-4 xl:col-span-7 flex flex-col gap-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="text-sm font-semibold tracking-wide text-slate-100">Shadow Champion–Challenger Model Router</h2>
              <p class="text-xs text-slate-400">100% live traffic mirrored across production Champion and shadow Challenger</p>
            </div>
            <button type="button" id="btn-promote-challenger" class="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/60 text-cyan-200 text-xs font-semibold whitespace-nowrap">
              Promote Challenger to Production
            </button>
          </div>

          <div id="shadow-models-grid" class="grid grid-cols-1 md:grid-cols-2 gap-3"></div>

          <div class="border-t border-slate-800 pt-2.5 space-y-1.5">
            <div class="text-[11px] font-mono-num text-slate-400">Audited Deployment &amp; Promotion Log</div>
            <div id="deployment-audit-log" class="space-y-1.5 max-h-36 overflow-y-auto pr-1"></div>
          </div>
        </section>
      </div>
    `;

    this.scatterCanvas = this.root.querySelector('#gnn-scatter-canvas') as HTMLCanvasElement;
    this.scatterCtx = this.scatterCanvas.getContext('2d')!;
    this.tooltipEl = this.root.querySelector('#gnn-hover-tooltip')!;
    this.nodeBreakdownEl = this.root.querySelector('#gnn-node-breakdown')!;
  }

  private bindInteractions(): void {
    // GraphSAGE Canvas Zoom / Pan / Hover / Click
    this.scatterCanvas.addEventListener('pointerdown', (ev) => {
      this.dragging = true;
      this.didDrag = false;
      this.dragStart = { x: ev.clientX, y: ev.clientY };
      this.scatterCanvas.setPointerCapture(ev.pointerId);
    });

    this.scatterCanvas.addEventListener('pointermove', (ev) => {
      const rect = this.scatterCanvas.getBoundingClientRect();
      const sx = ev.clientX - rect.left;
      const sy = ev.clientY - rect.top;

      if (this.dragging) {
        const dx = ev.clientX - this.dragStart.x;
        const dy = ev.clientY - this.dragStart.y;
        if (Math.hypot(dx, dy) > 4) this.didDrag = true;
        this.panX += dx;
        this.panY += dy;
        this.dragStart = { x: ev.clientX, y: ev.clientY };
        this.renderScatter();
        return;
      }

      const hit = this.hitTestScatter(sx, sy);
      this.hoveredPoint = hit;
      this.scatterCanvas.style.cursor = hit ? 'pointer' : 'crosshair';
      if (hit) {
        this.showScatterTooltip(hit, sx, sy);
      } else {
        this.tooltipEl.classList.add('hidden');
      }
      this.renderScatter();
    });

    const release = (ev: PointerEvent) => {
      if (this.scatterCanvas.hasPointerCapture(ev.pointerId)) {
        this.scatterCanvas.releasePointerCapture(ev.pointerId);
      }
      const wasClick = !this.didDrag;
      this.dragging = false;
      if (wasClick) {
        const rect = this.scatterCanvas.getBoundingClientRect();
        const hit = this.hitTestScatter(ev.clientX - rect.left, ev.clientY - rect.top);
        if (hit) {
          this.selectedPoint = hit;
          this.renderNodeBreakdown(hit);
          this.renderScatter();
        }
      }
    };
    this.scatterCanvas.addEventListener('pointerup', release);
    this.scatterCanvas.addEventListener('pointercancel', release);
    this.scatterCanvas.addEventListener('pointerleave', () => {
      if (!this.dragging) {
        this.hoveredPoint = null;
        this.tooltipEl.classList.add('hidden');
        this.renderScatter();
      }
    });

    this.scatterCanvas.addEventListener(
      'wheel',
      (ev) => {
        ev.preventDefault();
        const factor = ev.deltaY < 0 ? 1.15 : 0.87;
        this.zoom = Math.max(0.7, Math.min(3.5, this.zoom * factor));
        this.renderScatter();
      },
      { passive: false },
    );

    this.root.querySelector('#btn-gnn-reset')?.addEventListener('click', () => {
      this.zoom = 1.0;
      this.panX = 0;
      this.panY = 0;
      this.renderScatter();
    });

    this.root.querySelector('#btn-gnn-smurf')?.addEventListener('click', () => {
      void this.onTriggerScenario('ADVERSARIAL_SMURFING');
    });

    // Business Risk Appetite Slider
    const slider = this.root.querySelector('#bandit-appetite-slider') as HTMLInputElement;
    let sliderTimer: number | null = null;
    slider.addEventListener('input', () => {
      const val = Number(slider.value);
      const valEl = this.root.querySelector('#bandit-appetite-val');
      if (valEl) valEl.textContent = `${val} / 100`;
      if (sliderTimer) window.clearTimeout(sliderTimer);
      sliderTimer = window.setTimeout(() => {
        void this.onBanditAppetiteChange(val);
      }, 90);
    });

    // Promote Challenger to Production button
    this.root.querySelector('#btn-promote-challenger')?.addEventListener('click', () => {
      void this.onPromoteModel();
    });
  }

  onShow(): void {
    this.resize();
    if (this.lastPayload) {
      this.update(this.lastPayload);
    }
  }

  resize(): void {
    const wrap = this.root.querySelector('#gnn-canvas-wrap') as HTMLElement | null;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const w = Math.floor(rect.width);
    const h = Math.floor(rect.height);
    if (w <= 0 || h <= 0) return;
    this.width = w;
    this.height = h;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.scatterCanvas.width = Math.floor(w * this.dpr);
    this.scatterCanvas.height = Math.floor(h * this.dpr);
    this.renderScatter();
  }

  private latentToScreen(lx: number, ly: number): { x: number; y: number } {
    const cx = this.width * 0.5 + this.panX;
    const cy = this.height * 0.52 + this.panY;
    const scaleX = this.width * 0.43 * this.zoom;
    const scaleY = this.height * 0.42 * this.zoom;
    return {
      x: cx + lx * scaleX,
      y: cy - ly * scaleY,
    };
  }

  private hitTestScatter(sx: number, sy: number): GraphSagePoint | null {
    let best: GraphSagePoint | null = null;
    let bestD = Infinity;
    for (const p of this.points) {
      const pos = this.latentToScreen(p.x, p.y);
      const d = Math.hypot(sx - pos.x, sy - pos.y);
      if (d <= 11 && d < bestD) {
        best = p;
        bestD = d;
      }
    }
    return best;
  }

  private showScatterTooltip(pt: GraphSagePoint, sx: number, sy: number): void {
    const color = CLUSTER_COLORS[pt.cluster];
    this.tooltipEl.innerHTML = `
      <div class="flex items-center justify-between gap-2 pb-1 border-b border-slate-700/70">
        <span class="font-bold text-slate-100">${escapeHtml(pt.nodeId)}</span>
        <span style="color:${color}">${pt.cluster.replace('_', ' ')}</span>
      </div>
      <div class="text-slate-300 mt-1 truncate">${escapeHtml(pt.label)}</div>
      <div class="grid grid-cols-2 gap-1 mt-1.5 text-[10px]">
        <div>GNN Score: <span class="text-cyan-300">${(pt.gnnScore * 100).toFixed(1)}%</span></div>
        <div>2-Hop Risk: <span class="text-amber-300">${(pt.twoHopNeighborRisk * 100).toFixed(1)}%</span></div>
        <div>Shared Dev: <span class="text-violet-300">${pt.sharedDeviceDegree}</span></div>
        <div>CB Rate: <span class="text-rose-300">${(pt.merchantChargebackRate * 100).toFixed(1)}%</span></div>
      </div>
    `;
    this.tooltipEl.classList.remove('hidden');
    const left = sx + 14 + 244 > this.width ? Math.max(8, sx - 252) : sx + 14;
    const top = sy + 14 + 108 > this.height ? Math.max(8, sy - 112) : sy + 14;
    this.tooltipEl.style.left = `${Math.round(left)}px`;
    this.tooltipEl.style.top = `${Math.round(top)}px`;
  }

  private renderNodeBreakdown(pt: GraphSagePoint): void {
    const color = CLUSTER_COLORS[pt.cluster];
    this.nodeBreakdownEl.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2 font-mono-num">
          <span class="w-2.5 h-2.5 rounded-full inline-block" style="background:${color}"></span>
          <span class="font-bold text-slate-100">${escapeHtml(pt.nodeId)}</span>
          <span class="text-slate-400">· ${escapeHtml(pt.label)} (${escapeHtml(pt.kind)})</span>
        </div>
        <button type="button" id="btn-jump-2d-node" class="px-2.5 py-1 rounded-md bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 font-mono-num text-[11px] font-semibold">
          Highlight in 2D Forensic Graph
        </button>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2.5 font-mono-num text-[11px]">
        <div class="bg-slate-900/90 border border-slate-800 rounded p-2">
          <div class="text-[9.5px] text-slate-400">2-Hop Neighbor Risk</div>
          <div class="text-sm font-bold text-amber-300 mt-0.5">${(pt.twoHopNeighborRisk * 100).toFixed(1)}%</div>
        </div>
        <div class="bg-slate-900/90 border border-slate-800 rounded p-2">
          <div class="text-[9.5px] text-slate-400">Shared Device Degree</div>
          <div class="text-sm font-bold text-violet-300 mt-0.5">${pt.sharedDeviceDegree} links</div>
        </div>
        <div class="bg-slate-900/90 border border-slate-800 rounded p-2">
          <div class="text-[9.5px] text-slate-400">Merchant Chargeback Rate</div>
          <div class="text-sm font-bold text-rose-300 mt-0.5">${(pt.merchantChargebackRate * 100).toFixed(1)}%</div>
        </div>
        <div class="bg-slate-900/90 border border-slate-800 rounded p-2">
          <div class="text-[9.5px] text-slate-400">GraphSAGE Latent Score</div>
          <div class="text-sm font-bold text-cyan-300 mt-0.5">${(pt.gnnScore * 100).toFixed(1)}%</div>
        </div>
      </div>
    `;
    this.nodeBreakdownEl.querySelector('#btn-jump-2d-node')?.addEventListener('click', () => {
      this.onFocusGraphNode(pt.nodeId);
    });
  }

  private renderScatter(): void {
    const ctx = this.scatterCtx;
    if (!ctx || this.width <= 0 || this.height <= 0) return;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.fillStyle = '#05070B';
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle latent coordinate axes & grid
    const origin = this.latentToScreen(0, 0);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (const v of [-0.8, -0.4, 0, 0.4, 0.8]) {
      const pX = this.latentToScreen(v, 0).x;
      const pY = this.latentToScreen(0, v).y;
      ctx.beginPath();
      ctx.moveTo(pX, 0);
      ctx.lineTo(pX, this.height);
      ctx.moveTo(0, pY);
      ctx.lineTo(this.width, pY);
      ctx.stroke();
    }

    // Center crosshair
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.14)';
    ctx.beginPath();
    ctx.moveTo(origin.x, 0);
    ctx.lineTo(origin.x, this.height);
    ctx.moveTo(0, origin.y);
    ctx.lineTo(this.width, origin.y);
    ctx.stroke();

    // Soft latent manifold cluster envelopes
    const drawHalo = (lx: number, ly: number, rLatent: number, fill: string) => {
      const p = this.latentToScreen(lx, ly);
      const r = rLatent * Math.min(this.width, this.height) * 0.42 * this.zoom;
      const g = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, r);
      g.addColorStop(0, fill);
      g.addColorStop(1, 'rgba(5, 7, 11, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    };
    drawHalo(-0.48, -0.22, 0.56, 'rgba(0, 240, 255, 0.10)');
    drawHalo(0.64, 0.44, 0.48, 'rgba(239, 68, 68, 0.14)');

    // Visible Dashed Decision Boundary separating legitimate manifold from crimson fraud manifold
    const b1 = this.latentToScreen(0.75, -0.88);
    const b2 = this.latentToScreen(-0.18, 0.92);
    ctx.save();
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.72)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(b1.x, b1.y);
    ctx.lineTo(b2.x, b2.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(248, 113, 113, 0.85)';
    ctx.fillText('GNN FRAUD DECISION BOUNDARY', b2.x + 8, Math.max(40, b2.y + 18));
    ctx.restore();

    // Render embedding scatter nodes
    for (const pt of this.points) {
      const pos = this.latentToScreen(pt.x, pt.y);
      const color = CLUSTER_COLORS[pt.cluster];
      const isSelected = this.selectedPoint?.nodeId === pt.nodeId;
      const isHovered = this.hoveredPoint?.nodeId === pt.nodeId;
      const radius = pt.cluster === 'FRAUD_MANIFOLD' ? 5.6 : pt.cluster === 'STEPUP' ? 4.6 : 3.8;

      ctx.beginPath();
      ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = '#05070B';
      ctx.fill();
      ctx.lineWidth = isSelected || isHovered ? 2.4 : 1.6;
      ctx.strokeStyle = color;
      ctx.stroke();

      if (isSelected || isHovered) {
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, radius + 4.5, 0, Math.PI * 2);
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = isSelected ? '#FFFFFF' : color;
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  update(payload: DeepMlViewPayload): void {
    this.lastPayload = payload;
    this.points = payload.graphSageEmbeddings;

    // Auto-select a high-signal fraud manifold point initially so the breakdown card is populated immediately
    if (!this.selectedPoint && this.points.length > 0) {
      const initial =
        this.points.find((p) => p.cluster === 'FRAUD_MANIFOLD') ?? this.points[0];
      this.selectedPoint = initial;
      this.renderNodeBreakdown(initial);
    } else if (this.selectedPoint) {
      const updated = this.points.find((p) => p.nodeId === this.selectedPoint?.nodeId);
      if (updated) {
        this.selectedPoint = updated;
        this.renderNodeBreakdown(updated);
      }
    }

    if (this.root.offsetParent !== null) {
      if (this.width <= 0 || this.scatterCanvas.width === 0) this.resize();
      this.renderScatter();
    }

    this.renderBandit(payload.bandit);
    this.renderMlOps(payload.mlops);
  }

  private renderBandit(bandit: BanditPolicyState): void {
    const setText = (sel: string, val: string) => {
      const el = this.root.querySelector(sel);
      if (el) el.textContent = val;
    };
    setText('#bandit-mode-label', bandit.appetiteLabel);
    setText('#bandit-appetite-val', `${bandit.riskAppetite} / 100`);
    const slider = this.root.querySelector('#bandit-appetite-slider') as HTMLInputElement | null;
    if (slider && document.activeElement !== slider) {
      slider.value = String(bandit.riskAppetite);
    }

    setText('#bandit-retained-rev', `$${bandit.netRetainedRevenueUsd.toLocaleString()}`);
    setText('#bandit-fraud-saved', `$${bandit.fraudLossPreventedUsd.toLocaleString()}`);
    setText('#bandit-fd-rate', `${bandit.falseDeclineRatePct.toFixed(2)}%`);
    setText('#bandit-frictionless', `${bandit.frictionlessRatePct.toFixed(1)}%`);

    setText(
      '#bandit-cutoffs-bar',
      `Cutoffs — Step-Up: ${bandit.thresholds.stepUpCutoff} · Micro-Hold: ${bandit.thresholds.microHoldCutoff} · Hard Decline: ${bandit.thresholds.hardDeclineCutoff}`,
    );

    const armsMeta: Array<{ key: BanditAction; label: string; color: string; desc: string }> = [
      { key: 'FRICTIONLESS_APPROVE', label: 'FRICTIONLESS_APPROVE', color: '#10B981', desc: 'Zero latency · Max LTV' },
      { key: '3DS_BIOMETRIC_STEPUP', label: '3DS_BIOMETRIC_STEPUP', color: '#00F0FF', desc: 'Low friction outlier verify' },
      { key: 'ESCROW_MICRO_HOLD', label: 'ESCROW_MICRO_HOLD', color: '#F59E0B', desc: '15m automated review' },
      { key: 'HARD_DECLINE', label: 'HARD_DECLINE', color: '#EF4444', desc: 'Immediate block' },
    ];
    const total = Math.max(1, bandit.totalEvaluated);
    const slot = this.root.querySelector('#bandit-arms-slot');
    if (slot) {
      slot.innerHTML = armsMeta
        .map((arm) => {
          const count = bandit.actionCounts[arm.key] ?? 0;
          const pct = Math.round((count / total) * 100);
          return `
            <div class="space-y-1 font-mono-num text-[11px]">
              <div class="flex items-center justify-between gap-2">
                <span class="text-slate-200 font-semibold">${arm.label} <span class="text-slate-500 font-normal">· ${arm.desc}</span></span>
                <span class="text-slate-300 shrink-0">${count} (${pct}%)</span>
              </div>
              <div class="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                <div class="h-full rounded-full" style="width:${pct}%;background:${arm.color}"></div>
              </div>
            </div>
          `;
        })
        .join('');
    }
  }

  private renderMlOps(mlops: MlOpsGovernanceState): void {
    const overallEl = this.root.querySelector('#psi-overall-readout');
    if (overallEl) {
      const colorClass =
        mlops.overallStatus === 'SEVERE_DRIFT'
          ? 'text-rose-400'
          : mlops.overallStatus === 'MODERATE_DRIFT'
            ? 'text-amber-300'
            : 'text-emerald-300';
      overallEl.className = `font-mono-num text-xs font-bold ${colorClass}`;
      overallEl.textContent = `PSI ${mlops.overallPsi.toFixed(3)} · ${mlops.overallStatus.replace('_', ' ')}`;
    }

    const featuresEl = this.root.querySelector('#psi-features-list');
    if (featuresEl) {
      featuresEl.innerHTML = mlops.features
        .map((f) => {
          const barColor =
            f.status === 'SEVERE_DRIFT'
              ? '#EF4444'
              : f.status === 'MODERATE_DRIFT'
                ? '#F59E0B'
                : '#10B981';
          const textColor =
            f.status === 'SEVERE_DRIFT'
              ? 'text-rose-300'
              : f.status === 'MODERATE_DRIFT'
                ? 'text-amber-300'
                : 'text-emerald-300';
          const pct = Math.min(100, Math.round((f.psi / 0.4) * 100));
          return `
            <div class="rounded-lg bg-slate-950/80 border border-slate-800 p-3 space-y-1.5 font-mono-num">
              <div class="flex items-center justify-between text-xs">
                <span class="text-slate-100 font-semibold">${escapeHtml(f.feature)}</span>
                <span class="${textColor} font-bold">PSI ${f.psi.toFixed(3)} · ${f.status.replace('_', ' ')}</span>
              </div>
              <div class="h-2 rounded-full bg-slate-900 overflow-hidden">
                <div class="h-full rounded-full transition-all duration-300" style="width:${pct}%;background:${barColor}"></div>
              </div>
              <div class="flex items-center justify-between text-[10.5px] text-slate-400">
                <span>Live Mean: <span class="text-slate-200">${escapeHtml(f.liveMeanLabel)}</span></span>
                <span>Baseline: <span class="text-slate-300">${escapeHtml(f.baselineMeanLabel)}</span></span>
              </div>
            </div>
          `;
        })
        .join('');
    }

    const modelsEl = this.root.querySelector('#shadow-models-grid');
    if (modelsEl) {
      modelsEl.innerHTML = mlops.models
        .map((m) => {
          const isProd = m.role === 'PRODUCTION';
          return `
            <div class="rounded-lg p-3 space-y-2 border ${
              isProd
                ? 'bg-cyan-950/20 border-cyan-400/50'
                : 'bg-slate-950/85 border-violet-500/35'
            }">
              <div class="flex items-center justify-between gap-2">
                <div>
                  <div class="text-xs font-bold text-slate-100 font-mono-num">${escapeHtml(m.label)}</div>
                  <div class="text-[11px] text-slate-400">${escapeHtml(m.architecture)}</div>
                </div>
                <span class="font-mono-num text-[10px] font-bold ${
                  isProd ? 'text-emerald-300' : 'text-violet-300'
                }">${m.role === 'PRODUCTION' ? 'ACTIVE PROD (100%)' : 'SHADOW (100%)'}</span>
              </div>
              <div class="grid grid-cols-2 gap-1.5 font-mono-num text-[11px]">
                <div class="bg-slate-900/90 rounded p-1.5">Precision: <span class="text-cyan-300 font-semibold">${m.precisionPct.toFixed(1)}%</span></div>
                <div class="bg-slate-900/90 rounded p-1.5">Recall: <span class="text-emerald-300 font-semibold">${m.recallPct.toFixed(1)}%</span></div>
                <div class="bg-slate-900/90 rounded p-1.5">False Pos: <span class="text-amber-300 font-semibold">${m.falsePositivePct.toFixed(1)}%</span></div>
                <div class="bg-slate-900/90 rounded p-1.5">p99 Lat: <span class="text-slate-100 font-semibold">${m.p99InferenceMs.toFixed(1)} ms</span></div>
              </div>
              <div class="text-[10.5px] font-mono-num text-slate-400 flex items-center justify-between">
                <span>Smurfing Recall: <span class="text-cyan-200">${m.smurfingRecallPct}%</span></span>
                <span>Scored: ${m.evaluatedCount.toLocaleString()}</span>
              </div>
            </div>
          `;
        })
        .join('');
    }

    const promoteBtn = this.root.querySelector('#btn-promote-challenger');
    if (promoteBtn) {
      promoteBtn.textContent =
        mlops.activeProductionModelId === 'v3.0-challenger'
          ? 'Rollback to v2.4 Champion'
          : 'Promote Challenger to Production';
    }

    const logEl = this.root.querySelector('#deployment-audit-log');
    if (logEl) {
      logEl.innerHTML = mlops.deploymentLog
        .map(
          (entry) => `
          <div class="rounded-lg bg-slate-950/80 border border-slate-800 px-2.5 py-1.5 font-mono-num text-[10.5px] flex flex-wrap items-center justify-between gap-2">
            <div class="min-w-0">
              <span class="text-cyan-300 font-semibold">${escapeHtml(entry.id)}</span>
              <span class="text-slate-400"> · ${escapeHtml(entry.previousModelId)} → </span>
              <span class="text-emerald-300 font-semibold">${escapeHtml(entry.promotedModelId)}</span>
              <span class="text-slate-400"> · ${escapeHtml(entry.note)}</span>
            </div>
            <span class="text-slate-500 shrink-0">PSI ${entry.psiAtPromotion.toFixed(3)} · ${new Date(entry.timestamp).toLocaleTimeString('en-US', { hour12: false })}</span>
          </div>
        `,
        )
        .join('');
    }
  }
}
