import {
  BLUE_STRATEGIES,
  CAUSAL_EDGES,
  CAUSAL_NODES,
  CausalDagEngine,
  NashWarGameEngine,
  RED_STRATEGIES,
  SpectralSonarEngine,
  sharedMlDsaEngine,
  type CausalNodeId,
  type NashStateSnapshot,
  type PqcSignatureReceipt,
  type RicciSummary,
  type SpectralTelemetry,
} from '../../engine/frontierMath.ts';
import type { ChaosScenario } from '../../engine/types.ts';
import { LatticeCubeCanvas } from '../../xr/LatticeCubeCanvas.ts';
import { acousticAlerts } from '../acousticAlerts.ts';

export interface FrontierLabCallbacks {
  onOpenRicciGraph: () => void;
  onTriggerScenario: (scenario: ChaosScenario) => Promise<void>;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class FrontierLabView {
  readonly root: HTMLElement;
  private callbacks: FrontierLabCallbacks;

  // Engines
  private nashEngine = new NashWarGameEngine();
  private sonarEngine = new SpectralSonarEngine();
  private causalEngine = new CausalDagEngine();

  // State & Animation Buffers
  private active = false;
  private disposed = false;
  private rafId: number | null = null;
  private lastMs = performance.now();
  private nashStepAcc = 0;
  private dspTickAcc = 0;

  private nashSnapshot: NashStateSnapshot = this.nashEngine.getSnapshot();
  private lerpedMatrix: number[][] = this.nashSnapshot.payoffMatrix.map((r) => [...r]);
  private phaseTrail: Array<{ x: number; y: number }> = [];
  private lerpedPhase = { x: 0.4, y: -0.3 };

  private oscopeHistory: number[] = new Array(140).fill(0);
  private latestSpectral: SpectralTelemetry = this.sonarEngine.pushTick();
  private waterfallBufferCanvas: HTMLCanvasElement;
  private waterfallBufferCtx: CanvasRenderingContext2D;

  private causalEval = this.causalEngine.evaluate();
  private scissorPulses: Array<{ edgeId: string; progress: number; x: number; y: number }> = [];

  private ricciSummary: RicciSummary | null = null;
  private ricciLensOn = false;

  // Canvases
  private ricciPreviewCanvas!: HTMLCanvasElement;
  private nashPhaseCanvas!: HTMLCanvasElement;
  private sonarOscopeCanvas!: HTMLCanvasElement;
  private sonarWaterfallCanvas!: HTMLCanvasElement;
  private causalDagCanvas!: HTMLCanvasElement;
  private latticeCube!: LatticeCubeCanvas;

  // DOM References
  private nashMatrixGridEl!: HTMLElement;
  private nashReadoutEl!: HTMLElement;
  private sonarBadgeEl!: HTMLElement;
  private causalObsEl!: HTMLElement;
  private causalDoEl!: HTMLElement;
  private causalDeltaEl!: HTMLElement;
  private causalPillsEl!: HTMLElement;
  private ricciStatsEl!: HTMLElement;
  private ricciEdgesEl!: HTMLElement;
  private ricciLensBtn!: HTMLButtonElement;
  private pqcLogEl!: HTMLElement;
  private pqcToggleBtn!: HTMLButtonElement;

  private unsubShockwave: (() => void) | null = null;

  constructor(callbacks: FrontierLabCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'h-full w-full overflow-y-auto p-4 lg:p-5 space-y-4 bg-[#05070B]';
    this.root.setAttribute('data-testid', 'frontier-lab-view');

    this.waterfallBufferCanvas = document.createElement('canvas');
    this.waterfallBufferCanvas.width = 256;
    this.waterfallBufferCanvas.height = 160;
    this.waterfallBufferCtx = this.waterfallBufferCanvas.getContext('2d')!;
    this.waterfallBufferCtx.fillStyle = '#040914';
    this.waterfallBufferCtx.fillRect(0, 0, 256, 160);

    this.buildLayout();
    this.bindEvents();
    this.startLoop();
  }

  private buildLayout(): void {
    this.root.innerHTML = `
      <!-- HEADER BANNER -->
      <header class="rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3" style="background: rgba(13, 18, 28, 0.82); border: 1px solid rgba(0, 240, 255, 0.25);">
        <div class="space-y-1">
          <div class="flex flex-wrap items-center gap-2">
            <span class="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/50 font-mono-num text-[10px] font-bold text-cyan-200 tracking-wider">
              60 FPS LIVE VISUAL TOOLS
            </span>
            <span class="px-2 py-0.5 rounded bg-violet-500/15 border border-violet-400/50 font-mono-num text-[10px] font-bold text-violet-200">
              5 SMART SAFETY ENGINES
            </span>
          </div>
          <h1 class="text-lg sm:text-xl font-bold tracking-tight text-white">
            Smart Fraud Math &amp; Security Lab
          </h1>
          <p class="text-xs text-slate-400">
            Watch five live animated fraud checks in simple visuals: Hidden Money Funnels, Hacker Defense Strategy, Bot Timing Sonar, Root-Cause Checker &amp; Bank Signature Lock.
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2 font-mono-num text-xs">
          <button type="button" data-frontier-chaos="COLLUSION_FRAUD_RING" class="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/45 text-rose-200 text-[11px] font-semibold cursor-pointer">
            Test Scam Group
          </button>
          <button type="button" data-frontier-chaos="ADVERSARIAL_SMURFING" class="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 text-[11px] font-semibold cursor-pointer">
            Test Split Payments
          </button>
          <button type="button" data-frontier-chaos="NORMAL_TRAFFIC" class="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-semibold cursor-pointer">
            Back to Normal
          </button>
        </div>
      </header>

      <!-- ROW 1: OLLIVIER-RICCI TOPOLOGICAL ENGINE + NASH EQUILIBRIUM WAR-GAME -->
      <div class="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <!-- MODULE 1: OLLIVIER-RICCI CURVATURE -->
        <section class="xl:col-span-5 rounded-2xl p-4 space-y-3 flex flex-col" style="background: rgba(13, 18, 28, 0.82); border: 1px solid rgba(124, 58, 237, 0.35);">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div class="font-mono-num text-[10px] text-violet-300 font-semibold tracking-wider">01 • NETWORK SHAPE CHECK</div>
              <h2 class="text-sm font-bold text-white">Hidden Money Funnel Finder</h2>
              <p class="text-[11px] text-slate-400">Spots pinched bottleneck bridges where scam groups push stolen ₹ money out fast</p>
            </div>
            <button type="button" id="btn-frontier-ricci-lens" data-testid="btn-frontier-ricci-lens" class="px-3 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/35 border border-violet-400/60 text-violet-100 font-mono-num text-[11px] font-semibold cursor-pointer">
              Highlight Bottlenecks on Map
            </button>
          </div>

          <div id="ricci-stats-row" class="grid grid-cols-3 gap-2 font-mono-num text-xs"></div>

          <div class="rounded-xl overflow-hidden border border-violet-500/25 bg-[#04070D] h-40 relative">
            <canvas id="ricci-preview-canvas" data-testid="ricci-preview-canvas" class="block w-full h-full"></canvas>
            <div class="pointer-events-none absolute top-2 left-2.5 px-2 py-0.5 rounded bg-slate-950/85 border border-violet-400/35 font-mono-num text-[9.5px] text-violet-200">
              Pinched Bridge: High Scam Funnel Alert
            </div>
          </div>

          <div class="space-y-1">
            <div class="flex items-center justify-between font-mono-num text-[10px] text-slate-400">
              <span>TOP RISKY FUNNEL BRIDGES</span>
              <span class="text-emerald-300">Normal Group: Positive Score</span>
            </div>
            <div id="ricci-edges-list" class="space-y-1 max-h-36 overflow-y-auto pr-1 font-mono-num text-[11px]"></div>
          </div>
        </section>

        <!-- MODULE 2: ADVERSARIAL NASH EQUILIBRIUM WAR-GAME -->
        <section class="xl:col-span-7 rounded-2xl p-4 space-y-3 flex flex-col" style="background: rgba(13, 18, 28, 0.82); border: 1px solid rgba(0, 240, 255, 0.28);">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div class="font-mono-num text-[10px] text-cyan-300 font-semibold tracking-wider">02 • LIVE ATTACKER VS. DEFENDER STRATEGY</div>
              <h2 class="text-sm font-bold text-white">Adaptive Hacker Defense Balance</h2>
              <p class="text-[11px] text-slate-400">Watches hackers try new tricks and picks the best defense mix automatically</p>
            </div>
            <button type="button" id="btn-unleash-red-team" data-testid="btn-unleash-red-team" class="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/60 text-rose-100 font-mono-num text-[11px] font-semibold cursor-pointer">
              Test New Hacker Attack
            </button>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-12 gap-3 flex-1 min-h-0">
            <div class="md:col-span-5 rounded-xl overflow-hidden border border-cyan-500/25 bg-[#04070D] h-56 relative">
              <canvas id="nash-phase-canvas" data-testid="nash-phase-canvas" class="block w-full h-full"></canvas>
              <div class="pointer-events-none absolute top-2 left-2.5 px-2 py-0.5 rounded bg-slate-950/85 border border-cyan-400/35 font-mono-num text-[9.5px] text-cyan-200">
                Defense Locking Onto Best Balance
              </div>
            </div>
            <div class="md:col-span-7 flex flex-col justify-between gap-2.5">
              <div id="nash-matrix-grid" class="space-y-1.5"></div>
              <div id="nash-readout" class="rounded-lg bg-slate-950/85 border border-slate-800 p-2.5 font-mono-num text-[11px] grid grid-cols-3 gap-2"></div>
            </div>
          </div>
        </section>
      </div>

      <!-- ROW 2: SPECTRAL FFT SONAR & WATERFALL SPECTROGRAM + PEARL'S do(X) CAUSAL DAG -->
      <div class="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <!-- MODULE 3: SPECTRAL FFT FINANCIAL SONAR -->
        <section class="xl:col-span-6 rounded-2xl p-4 space-y-3 flex flex-col" style="background: rgba(13, 18, 28, 0.82); border: 1px solid rgba(0, 240, 255, 0.30);">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div class="font-mono-num text-[10px] text-cyan-300 font-semibold tracking-wider">03 • LIVE RHYTHM &amp; PULSE SCANNER</div>
              <h2 class="text-sm font-bold text-white">Bot Timing Sonar &amp; Rhythm Chart</h2>
              <p class="text-[11px] text-slate-400">Natural human shopping (blue) vs. robotic card-guessing spikes (red/gold)</p>
            </div>
            <div class="flex items-center gap-2">
              <span id="sonar-status-badge" class="px-2 py-1 rounded bg-cyan-500/15 border border-cyan-400/40 font-mono-num text-[10.5px] text-cyan-200">
                NATURAL TRAFFIC
              </span>
              <button type="button" id="btn-inject-botnet" data-testid="btn-inject-botnet" class="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/60 text-amber-100 font-mono-num text-[11px] font-semibold cursor-pointer">
                Inject Bot Attack Pulse
              </button>
            </div>
          </div>

          <div class="space-y-2">
            <div class="rounded-xl overflow-hidden border border-cyan-500/25 bg-[#040811] h-24 relative">
              <canvas id="sonar-oscope-canvas" data-testid="sonar-oscope-canvas" class="block w-full h-full"></canvas>
              <div class="pointer-events-none absolute top-1.5 left-2.5 font-mono-num text-[9.5px] text-cyan-300">
                LIVE PAYMENT PULSE WAVE
              </div>
            </div>
            <div class="rounded-xl overflow-hidden border border-cyan-500/25 bg-[#040811] h-40 relative">
              <canvas id="sonar-waterfall-canvas" data-testid="sonar-waterfall-canvas" class="block w-full h-full"></canvas>
              <div class="pointer-events-none absolute top-1.5 left-2.5 px-2 py-0.5 rounded bg-slate-950/80 font-mono-num text-[9.5px] text-cyan-200">
                LIVE HEATMAP (LIGHTS UP IF A BOT REPEATS TIMING)
              </div>
            </div>
          </div>
        </section>

        <!-- MODULE 4: PEARL'S do(X) CAUSAL INFERENCE DAG -->
        <section class="xl:col-span-6 rounded-2xl p-4 space-y-3 flex flex-col" style="background: rgba(13, 18, 28, 0.82); border: 1px solid rgba(16, 185, 129, 0.30);">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div class="font-mono-num text-[10px] text-emerald-300 font-semibold tracking-wider">04 • CAUSE-AND-EFFECT CHECKER</div>
              <h2 class="text-sm font-bold text-white">Real vs. Coincidence Fraud Checker</h2>
              <p class="text-[11px] text-slate-400">Click any box to test if changing it truly lowers fraud or was just a coincidence</p>
            </div>
            <button type="button" id="btn-causal-clear" class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 font-mono-num text-[10.5px] text-slate-300 cursor-pointer">
              Reset Check
            </button>
          </div>

          <div class="rounded-xl overflow-hidden border border-emerald-500/25 bg-[#040811] h-48 relative">
            <canvas id="causal-dag-canvas" data-testid="causal-dag-canvas" class="block w-full h-full cursor-pointer"></canvas>
          </div>

          <div id="causal-node-pills" class="flex flex-wrap gap-1.5 font-mono-num text-[10.5px]"></div>

          <div class="grid grid-cols-3 gap-2 font-mono-num text-xs">
            <div class="rounded-lg bg-slate-950/85 border border-slate-800 p-2">
              <div class="text-[9.5px] text-slate-400">SURFACE RISK</div>
              <div id="causal-obs-val" class="text-amber-300 font-bold text-sm mt-0.5">—</div>
            </div>
            <div class="rounded-lg bg-slate-950/85 border border-emerald-500/35 p-2">
              <div class="text-[9.5px] text-slate-400">TRUE CAUSE RISK</div>
              <div id="causal-do-val" class="text-emerald-300 font-bold text-sm mt-0.5">—</div>
            </div>
            <div class="rounded-lg bg-slate-950/85 border border-cyan-500/35 p-2">
              <div class="text-[9.5px] text-slate-400">FALSE LINK BIAS</div>
              <div id="causal-delta-val" class="text-cyan-300 font-bold text-sm mt-0.5">—</div>
            </div>
          </div>
        </section>
      </div>

      <!-- ROW 3: POST-QUANTUM LATTICE SETTLEMENT SIGNER (ML-DSA-65) -->
      <section class="rounded-2xl p-4 space-y-3" style="background: rgba(13, 18, 28, 0.82); border: 1px solid rgba(168, 85, 247, 0.35);">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div class="font-mono-num text-[10px] text-violet-300 font-semibold tracking-wider">05 • FUTURE-PROOF DIGITAL SIGNATURE</div>
            <h2 class="text-sm font-bold text-white">Extra-Strong Bank Signature Lock (3D Cube)</h2>
            <p class="text-[11px] text-slate-400">Spinning 3D security lock that flashes purple waves whenever a large Rupee payment is sealed</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="btn-frontier-pqc-toggle" data-testid="btn-frontier-pqc-toggle" class="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 font-mono-num text-[11px] font-semibold cursor-pointer">
              Extra Signature Lock: OFF
            </button>
            <button type="button" id="btn-frontier-pqc-sign" data-testid="btn-frontier-pqc-sign" class="px-3 py-1.5 rounded-lg bg-violet-500/25 hover:bg-violet-500/40 border border-violet-400/65 text-violet-100 font-mono-num text-[11px] font-semibold cursor-pointer">
              Seal Large Payment (₹2,50,000)
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <div id="frontier-lattice-cube-host" class="lg:col-span-4 h-52 rounded-xl bg-[#04070D] border border-violet-500/30 overflow-hidden"></div>
          <div class="lg:col-span-8 space-y-2">
            <div class="grid grid-cols-3 gap-2 font-mono-num text-xs">
              <div class="rounded-lg bg-slate-950/85 border border-slate-800 p-2.5">
                <div class="text-[9.5px] text-slate-400">LOCK GRID SIZE</div>
                <div class="text-violet-300 font-bold mt-0.5">256x5 Safe Grid</div>
              </div>
              <div class="rounded-lg bg-slate-950/85 border border-slate-800 p-2.5">
                <div class="text-[9.5px] text-slate-400">CHECK SPEED</div>
                <div id="pqc-verify-latency" class="text-cyan-300 font-bold mt-0.5">0.42 ms</div>
              </div>
              <div class="rounded-lg bg-slate-950/85 border border-slate-800 p-2.5">
                <div class="text-[9.5px] text-slate-400">SAFETY LEVEL</div>
                <div class="text-emerald-300 font-bold mt-0.5">Bank-Grade Protection</div>
              </div>
            </div>
            <div id="frontier-pqc-log" class="rounded-xl bg-slate-950/90 border border-slate-800 p-2.5 max-h-32 overflow-y-auto space-y-1.5 font-mono-num text-[10.5px]"></div>
          </div>
        </div>
      </section>
    `;

    this.ricciPreviewCanvas = this.root.querySelector('#ricci-preview-canvas') as HTMLCanvasElement;
    this.nashPhaseCanvas = this.root.querySelector('#nash-phase-canvas') as HTMLCanvasElement;
    this.sonarOscopeCanvas = this.root.querySelector('#sonar-oscope-canvas') as HTMLCanvasElement;
    this.sonarWaterfallCanvas = this.root.querySelector('#sonar-waterfall-canvas') as HTMLCanvasElement;
    this.causalDagCanvas = this.root.querySelector('#causal-dag-canvas') as HTMLCanvasElement;

    this.nashMatrixGridEl = this.root.querySelector('#nash-matrix-grid')!;
    this.nashReadoutEl = this.root.querySelector('#nash-readout')!;
    this.sonarBadgeEl = this.root.querySelector('#sonar-status-badge')!;
    this.causalObsEl = this.root.querySelector('#causal-obs-val')!;
    this.causalDoEl = this.root.querySelector('#causal-do-val')!;
    this.causalDeltaEl = this.root.querySelector('#causal-delta-val')!;
    this.causalPillsEl = this.root.querySelector('#causal-node-pills')!;
    this.ricciStatsEl = this.root.querySelector('#ricci-stats-row')!;
    this.ricciEdgesEl = this.root.querySelector('#ricci-edges-list')!;
    this.ricciLensBtn = this.root.querySelector('#btn-frontier-ricci-lens') as HTMLButtonElement;
    this.pqcLogEl = this.root.querySelector('#frontier-pqc-log')!;
    this.pqcToggleBtn = this.root.querySelector('#btn-frontier-pqc-toggle') as HTMLButtonElement;

    const cubeHost = this.root.querySelector('#frontier-lattice-cube-host') as HTMLElement;
    this.latticeCube = new LatticeCubeCanvas(cubeHost, false);
    this.latticeCube.setActive(false);

    this.unsubShockwave = sharedMlDsaEngine.onShockwave((receipt) => {
      this.renderPqcLog(receipt);
    });

    this.renderRicciDom();
    this.renderNashDom();
    this.renderCausalDom();
    this.renderPqcDom();
  }

  private bindEvents(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-frontier-chaos]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const scenario = btn.getAttribute('data-frontier-chaos') as ChaosScenario | null;
        if (!scenario) return;
        this.onScenarioChanged(scenario);
        void this.callbacks.onTriggerScenario(scenario);
      });
    });

    this.ricciLensBtn.addEventListener('click', () => {
      this.callbacks.onOpenRicciGraph();
    });

    this.root.querySelector('#btn-unleash-red-team')?.addEventListener('click', () => {
      this.nashSnapshot = this.nashEngine.perturbRedTeam();
      this.phaseTrail.push({ ...this.nashSnapshot.phasePoint });
      if (this.phaseTrail.length > 72) this.phaseTrail.shift();
      this.renderNashDom();
    });

    this.root.querySelector('#btn-inject-botnet')?.addEventListener('click', () => {
      this.sonarEngine.injectBotnetPulse(120);
      acousticAlerts.playSonarPing();
      this.latestSpectral = this.sonarEngine.pushTick();
      this.sonarBadgeEl.textContent = '4.0 Hz BOTNET HARMONIC';
      this.sonarBadgeEl.className =
        'px-2 py-1 rounded bg-rose-500/25 border border-rose-400/60 font-mono-num text-[10.5px] font-bold text-rose-200';
    });

    this.root.querySelector('#btn-causal-clear')?.addEventListener('click', () => {
      this.causalEval = this.causalEngine.clearInterventions();
      this.renderCausalDom();
    });

    this.causalDagCanvas.addEventListener('click', (ev) => {
      const rect = this.causalDagCanvas.getBoundingClientRect();
      const x = ev.clientX - rect.left;
      const y = ev.clientY - rect.top;
      for (const node of CAUSAL_NODES) {
        const nx = node.xNorm * rect.width;
        const ny = node.yNorm * rect.height;
        if (Math.hypot(x - nx, y - ny) <= 34) {
          this.applyCausalIntervention(node.id, rect.width, rect.height);
          break;
        }
      }
    });

    this.pqcToggleBtn.addEventListener('click', () => {
      sharedMlDsaEngine.setHybridMode(!sharedMlDsaEngine.hybridModeEnabled);
      this.renderPqcDom();
      if (sharedMlDsaEngine.hybridModeEnabled) {
        sharedMlDsaEngine.signHighValueSettlement({
          snowflakeId: `HYBRID-INIT-${Date.now().toString(36).toUpperCase()}`,
          amountRs: 125000,
        });
      }
    });

    this.root.querySelector('#btn-frontier-pqc-sign')?.addEventListener('click', () => {
      sharedMlDsaEngine.setHybridMode(true);
      this.renderPqcDom();
      sharedMlDsaEngine.signHighValueSettlement({
        snowflakeId: `SETTLE-INR-${Math.floor(10000 + Math.random() * 89999)}`,
        amountRs: 250000,
      });
    });
  }

  private applyCausalIntervention(nodeId: CausalNodeId, w = 520, h = 192): void {
    this.causalEval = this.causalEngine.cycleIntervention(nodeId);
    const intervened = this.causalEval.interventions[nodeId] !== null;
    if (intervened) {
      for (const edge of CAUSAL_EDGES) {
        if (edge.target === nodeId) {
          const srcNode = CAUSAL_NODES.find((n) => n.id === edge.source)!;
          const dstNode = CAUSAL_NODES.find((n) => n.id === edge.target)!;
          this.scissorPulses.push({
            edgeId: edge.id,
            progress: 0,
            x: ((srcNode.xNorm + dstNode.xNorm) * 0.5) * w,
            y: ((srcNode.yNorm + dstNode.yNorm) * 0.5) * h,
          });
        }
      }
    }
    this.renderCausalDom();
  }

  setActive(active: boolean): void {
    this.active = active;
    this.latticeCube.setActive(active);
    if (active) {
      this.lastMs = performance.now();
      this.resize();
      this.renderPqcDom();
    }
  }

  setRicciState(summary: RicciSummary | null, lensEnabled: boolean): void {
    this.ricciSummary = summary;
    this.ricciLensOn = lensEnabled;
    this.renderRicciDom();
  }

  onPaymentTelemetry(amountRs: number): void {
    this.sonarEngine.injectPaymentPulse(amountRs);
  }

  onScenarioChanged(scenario: ChaosScenario): void {
    if (scenario === 'COLLUSION_FRAUD_RING' || scenario === 'ADVERSARIAL_SMURFING' || scenario === 'CARD_TESTING_BURST') {
      this.nashSnapshot = this.nashEngine.perturbRedTeam(scenario);
      if (scenario === 'CARD_TESTING_BURST') {
        this.sonarEngine.injectBotnetPulse(90);
      }
    }
    this.causalEval = this.causalEngine.applyScenarioShift(scenario);
    this.renderNashDom();
    this.renderCausalDom();
  }

  resize(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const canvases = [
      this.ricciPreviewCanvas,
      this.nashPhaseCanvas,
      this.sonarOscopeCanvas,
      this.sonarWaterfallCanvas,
      this.causalDagCanvas,
    ];
    for (const c of canvases) {
      if (!c) continue;
      const rect = c.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        c.width = Math.floor(rect.width * dpr);
        c.height = Math.floor(rect.height * dpr);
      }
    }
    this.latticeCube?.resize();
  }

  private renderRicciDom(): void {
    const avgPos = this.ricciSummary?.avgPositiveKappa ?? 0.44;
    const avgNeg = this.ricciSummary?.avgNegativeKappa ?? -0.58;
    const bottlenecks = this.ricciSummary?.bottleneckCount ?? 6;

    this.ricciStatsEl.innerHTML = `
      <div class="rounded-lg bg-slate-950/85 border border-emerald-500/30 p-2">
        <div class="text-[9.5px] text-slate-400">CLUSTER AVG +κ</div>
        <div class="text-emerald-300 font-bold text-sm">+${avgPos.toFixed(2)}</div>
      </div>
      <div class="rounded-lg bg-slate-950/85 border border-rose-500/35 p-2">
        <div class="text-[9.5px] text-slate-400">BRIDGE AVG −κ</div>
        <div class="text-rose-300 font-bold text-sm">${avgNeg.toFixed(2)}</div>
      </div>
      <div class="rounded-lg bg-slate-950/85 border border-violet-500/35 p-2">
        <div class="text-[9.5px] text-slate-400">BOTTLENECKS</div>
        <div class="text-violet-300 font-bold text-sm">${bottlenecks} Edges</div>
      </div>
    `;

    this.ricciLensBtn.textContent = this.ricciLensOn
      ? 'Ricci Curvature Lens: ACTIVE (View 2D)'
      : 'Open Ricci Lens on 2D Graph';

    const list = this.ricciSummary
      ? Array.from(this.ricciSummary.edges.values())
          .sort((a, b) => a.curvature - b.curvature)
          .slice(0, 6)
      : [
          { edgeId: 'CH-0001→M-VELO-EX', source: 'CH-0001', target: 'M-VELO-EX', curvature: -0.78, triangles: 0, jaccard: 0, isBottleneck: true },
          { edgeId: 'CH-0002→M-VORTEX-FX', source: 'CH-0002', target: 'M-VORTEX-FX', curvature: -0.64, triangles: 0, jaccard: 0, isBottleneck: true },
          { edgeId: 'CH-0008→M-APEX-CLOUD', source: 'CH-0008', target: 'M-APEX-CLOUD', curvature: 0.48, triangles: 3, jaccard: 0.5, isBottleneck: false },
        ];

    this.ricciEdgesEl.innerHTML = list
      .map(
        (m) => `
        <div class="flex items-center justify-between gap-2 px-2.5 py-1 rounded bg-slate-950/80 border ${
          m.isBottleneck ? 'border-rose-500/35' : 'border-emerald-500/25'
        }">
          <span class="text-slate-200 truncate">${escapeHtml(m.source)} → ${escapeHtml(m.target)}</span>
          <div class="flex items-center gap-2 shrink-0">
            <span class="text-slate-500 text-[10px]">△${m.triangles}</span>
            <span class="${m.isBottleneck ? 'text-rose-300 font-bold' : 'text-emerald-300 font-semibold'}">
              κ=${m.curvature >= 0 ? '+' : ''}${m.curvature.toFixed(2)}
            </span>
          </div>
        </div>
      `,
      )
      .join('');
  }

  private renderNashDom(): void {
    const s = this.nashSnapshot;
    const headerRow = `
      <div class="grid grid-cols-4 gap-1.5 font-mono-num text-[9.5px] text-slate-400">
        <div>RED \\ BLUE</div>
        ${BLUE_STRATEGIES.map(
          (b, j) => `<div class="text-center truncate ${j === s.activeBlueBest ? 'text-cyan-300 font-bold' : ''}">${escapeHtml(b.split(' ')[0])} ${(s.blueProbs[j] * 100).toFixed(0)}%</div>`,
        ).join('')}
      </div>
    `;
    const rows = RED_STRATEGIES.map((r, i) => {
      const cells = BLUE_STRATEGIES.map((_, j) => {
        const val = this.lerpedMatrix[i][j];
        const activeCell = i === s.activeRedBest && j === s.activeBlueBest;
        const pos = val >= 0;
        const alpha = Math.min(0.45, 0.1 + Math.abs(val) * 0.35);
        const bg = pos ? `rgba(16, 185, 129, ${alpha.toFixed(2)})` : `rgba(239, 68, 68, ${alpha.toFixed(2)})`;
        return `
          <div data-nash-cell="${i}-${j}" class="rounded px-2 py-2 text-center font-mono-num text-xs font-bold transition-transform ${
            activeCell ? 'ring-1 ring-cyan-300 text-white' : 'text-slate-200'
          }" style="background:${bg};border:1px solid rgba(255,255,255,0.08)">
            ${val >= 0 ? '+' : ''}${val.toFixed(2)}
          </div>
        `;
      }).join('');

      return `
        <div class="grid grid-cols-4 gap-1.5 items-center">
          <div class="font-mono-num text-[10px] truncate ${i === s.activeRedBest ? 'text-rose-300 font-bold' : 'text-slate-300'}">
            ${escapeHtml(r.split(' ')[0])} ${(s.redProbs[i] * 100).toFixed(0)}%
          </div>
          ${cells}
        </div>
      `;
    }).join('');

    this.nashMatrixGridEl.innerHTML = headerRow + rows;
    this.nashReadoutEl.innerHTML = `
      <div>
        <div class="text-[9px] text-slate-400">NASH VALUE V*</div>
        <div class="text-cyan-300 font-bold">${s.equilibriumValue.toFixed(3)}</div>
      </div>
      <div>
        <div class="text-[9px] text-slate-400">CURRENT E[U]</div>
        <div class="text-emerald-300 font-bold">${s.expectedValue.toFixed(3)}</div>
      </div>
      <div>
        <div class="text-[9px] text-slate-400">DUALITY GAP</div>
        <div class="${s.dualityGap > 0.75 ? 'text-rose-300' : 'text-violet-300'} font-bold">${s.dualityGap.toFixed(3)} (it #${s.iteration})</div>
      </div>
    `;
  }

  private renderCausalDom(): void {
    const ev = this.causalEval;
    this.causalObsEl.textContent = `${(ev.observationalFraudProb * 100).toFixed(1)}%`;
    this.causalDoEl.textContent = `${(ev.interventionalFraudProb * 100).toFixed(1)}%`;
    this.causalDeltaEl.textContent = `${(ev.spuriousCorrelationRatio * 100).toFixed(1)}% bias`;

    this.causalPillsEl.innerHTML = CAUSAL_NODES.filter((n) => n.id !== 'True_Fraud_Probability')
      .map((n) => {
        const mode = ev.interventions[n.id];
        const cls =
          mode === 'HIGH'
            ? 'bg-rose-500/25 border-rose-400/70 text-rose-100'
            : mode === 'LOW'
              ? 'bg-emerald-500/25 border-emerald-400/70 text-emerald-100'
              : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-cyan-400/50';
        const suffix = mode ? `do(${mode})` : 'Observe';
        return `
          <button type="button" data-causal-node="${n.id}" class="px-2 py-1 rounded border ${cls} cursor-pointer">
            ${escapeHtml(n.shortLabel)}: <strong>${suffix}</strong>
          </button>
        `;
      })
      .join('');

    this.causalPillsEl.querySelectorAll<HTMLButtonElement>('[data-causal-node]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nodeId = btn.getAttribute('data-causal-node') as CausalNodeId | null;
        if (!nodeId) return;
        const rect = this.causalDagCanvas.getBoundingClientRect();
        this.applyCausalIntervention(nodeId, rect.width || 520, rect.height || 192);
      });
    });
  }

  private renderPqcDom(): void {
    const enabled = sharedMlDsaEngine.hybridModeEnabled;
    this.pqcToggleBtn.textContent = `Extra Signature Lock: ${enabled ? 'ACTIVE' : 'OFF'}`;
    this.pqcToggleBtn.className = enabled
      ? 'px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/60 text-emerald-200 font-mono-num text-[11px] font-semibold cursor-pointer'
      : 'px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 font-mono-num text-[11px] font-semibold cursor-pointer';

    if (sharedMlDsaEngine.receipts.length === 0) {
      this.pqcLogEl.innerHTML = `<div class="text-slate-400">Turn on Extra Signature Lock or click Seal Large Payment to watch the 3D security wave lock a ₹2,50,000 payment.</div>`;
    } else {
      this.pqcLogEl.innerHTML = sharedMlDsaEngine.receipts
        .map(
          (r) => `
          <div class="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-slate-900/90 border border-violet-500/30">
            <span class="text-violet-300 font-bold">${escapeHtml(r.id)} • ${escapeHtml(r.snowflakeId)}</span>
            <span class="text-cyan-200">₹${r.amountRs.toLocaleString('en-IN')}</span>
            <span class="text-emerald-300">Dim: ${r.latticeDim} • Verify: ${r.verifyTimeMs}ms • ${r.quantumSecurity}</span>
          </div>
        `,
        )
        .join('');
    }
  }

  private renderPqcLog(receipt: PqcSignatureReceipt): void {
    const latEl = this.root.querySelector('#pqc-verify-latency');
    if (latEl) latEl.textContent = `${receipt.verifyTimeMs.toFixed(2)} ms`;
    this.renderPqcDom();
  }

  private startLoop(): void {
    const tick = (nowMs: number) => {
      if (this.disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastMs) / 1000));
      this.lastMs = nowMs;

      if (this.active && this.root.offsetParent !== null) {
        this.stepSimulation(dt);
        this.drawAllCanvases(nowMs / 1000, dt);
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stepSimulation(dt: number): void {
    // 1. 250ms Fictitious Play step
    this.nashStepAcc += dt;
    if (this.nashStepAcc >= 0.25) {
      this.nashStepAcc -= 0.25;
      this.nashSnapshot = this.nashEngine.step();
      this.phaseTrail.push({ ...this.nashSnapshot.phasePoint });
      if (this.phaseTrail.length > 72) this.phaseTrail.shift();
      this.renderNashDom();
    }

    // Smooth matrix & phase interpolation
    const rate = Math.min(1, dt * 8);
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        this.lerpedMatrix[i][j] += (this.nashSnapshot.payoffMatrix[i][j] - this.lerpedMatrix[i][j]) * rate;
      }
    }
    this.lerpedPhase.x += (this.nashSnapshot.phasePoint.x - this.lerpedPhase.x) * rate;
    this.lerpedPhase.y += (this.nashSnapshot.phasePoint.y - this.lerpedPhase.y) * rate;

    // 2. Spectral DSP tick (~32 Hz)
    this.dspTickAcc += dt;
    if (this.dspTickAcc >= 1 / 32) {
      this.dspTickAcc -= 1 / 32;
      this.latestSpectral = this.sonarEngine.pushTick();
      this.oscopeHistory.shift();
      this.oscopeHistory.push(this.latestSpectral.latestSample);
      this.pushWaterfallRow(this.latestSpectral.bins);

      if (this.latestSpectral.botnetHarmonicDetected) {
        this.sonarBadgeEl.textContent = `${this.latestSpectral.dominantHz.toFixed(1)} Hz BOTNET SPIKE`;
        this.sonarBadgeEl.className =
          'px-2 py-1 rounded bg-rose-500/25 border border-rose-400/60 font-mono-num text-[10.5px] font-bold text-rose-200';
      } else {
        this.sonarBadgeEl.textContent = `1/f NOMINAL (${this.latestSpectral.dominantHz.toFixed(1)} Hz)`;
        this.sonarBadgeEl.className =
          'px-2 py-1 rounded bg-cyan-500/15 border border-cyan-400/40 font-mono-num text-[10.5px] text-cyan-200';
      }
    }

    // 3. Advance laser scissor pulses
    for (let i = this.scissorPulses.length - 1; i >= 0; i--) {
      this.scissorPulses[i].progress += dt * 1.4;
      if (this.scissorPulses[i].progress >= 1) this.scissorPulses.splice(i, 1);
    }
  }

  private pushWaterfallRow(bins: number[]): void {
    const w = this.waterfallBufferCanvas.width;
    const h = this.waterfallBufferCanvas.height;
    const ctx = this.waterfallBufferCtx;

    // Scroll pixel buffer down by 2px at 60/32 FPS
    ctx.drawImage(this.waterfallBufferCanvas, 0, 0, w, h - 2, 0, 2, w, h - 2);

    const rowImg = ctx.createImageData(w, 2);
    const data = rowImg.data;
    for (let x = 0; x < w; x++) {
      const binPos = (x / w) * (bins.length - 1);
      const b0 = Math.floor(binPos);
      const b1 = Math.min(bins.length - 1, b0 + 1);
      const frac = binPos - b0;
      const mag = Math.min(1, bins[b0] * (1 - frac) + bins[b1] * frac);

      let r = 6;
      let g = 16;
      let b = 42;
      if (mag < 0.25) {
        const t = mag / 0.25;
        r = 6 + t * 10;
        g = 18 + t * 145;
        b = 48 + t * 140;
      } else if (mag < 0.55) {
        const t = (mag - 0.25) / 0.3;
        r = 16 + t * 230;
        g = 163 + t * 50;
        b = 188 - t * 140;
      } else {
        const t = (mag - 0.55) / 0.45;
        r = 246 + t * 9;
        g = 213 - t * 165;
        b = 48 + t * 32;
      }

      for (let row = 0; row < 2; row++) {
        const idx = (row * w + x) * 4;
        data[idx] = Math.round(r);
        data[idx + 1] = Math.round(g);
        data[idx + 2] = Math.round(b);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(rowImg, 0, 0);
  }

  private drawAllCanvases(timeSec: number, _dt: number): void {
    this.drawRicciPreview(timeSec);
    this.drawNashPhase(timeSec);
    this.drawSonarOscope();
    this.drawSonarWaterfall();
    this.drawCausalDag(timeSec);
  }

  private drawRicciPreview(timeSec: number): void {
    const c = this.ricciPreviewCanvas;
    if (!c || c.width === 0) return;
    const ctx = c.getContext('2d')!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = c.width / dpr;
    const h = c.height / dpr;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#04070D';
    ctx.fillRect(0, 0, w, h);

    // Left: Positive-curvature merchant triangle (+κ)
    const tri = [
      { x: w * 0.14, y: h * 0.35 },
      { x: w * 0.28, y: h * 0.26 },
      { x: w * 0.24, y: h * 0.74 },
    ];
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.7)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(tri[0].x, tri[0].y);
    ctx.lineTo(tri[1].x, tri[1].y);
    ctx.lineTo(tri[2].x, tri[2].y);
    ctx.closePath();
    ctx.stroke();

    // Right: Mule funnel node
    const mule = { x: w * 0.78, y: h * 0.52 };
    const sink1 = { x: w * 0.90, y: h * 0.28 };
    const sink2 = { x: w * 0.90, y: h * 0.76 };
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.55)';
    ctx.beginPath();
    ctx.moveTo(mule.x, mule.y);
    ctx.lineTo(sink1.x, sink1.y);
    ctx.moveTo(mule.x, mule.y);
    ctx.lineTo(sink2.x, sink2.y);
    ctx.stroke();

    // Negative curvature pinched sinusoidal bottleneck bridge between tri[1] -> mule
    const p1 = tri[1];
    const p2 = mule;
    const grad = ctx.createLinearGradient(p1.x, p1.y, p2.x, p2.y);
    grad.addColorStop(0, '#7C3AED');
    grad.addColorStop(0.5, '#EC4899');
    grad.addColorStop(1, '#EF4444');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.6;
    ctx.shadowColor = '#7C3AED';
    ctx.shadowBlur = 12;

    const sampleBridge = (t: number) => {
      const bx = p1.x + (p2.x - p1.x) * t;
      const by = p1.y + (p2.y - p1.y) * t;
      const pinch = Math.sin(Math.PI * t) * Math.sin(t * Math.PI * 3 - timeSec * 5.2) * 12;
      return { x: bx, y: by + pinch };
    };

    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const pt = sampleBridge(i / 24);
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.stroke();

    // Energy packets accelerating across bottleneck
    for (let p = 0; p < 4; p++) {
      const ph = (timeSec * 1.15 + p * 0.25) % 1;
      const pt = sampleBridge(ph);
      ctx.fillStyle = '#FDE68A';
      ctx.shadowColor = '#EF4444';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3.0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Concentric gravitational field rings around mule hub
    ctx.shadowBlur = 0;
    for (let r = 0; r < 3; r++) {
      const ph = (timeSec * 0.8 + r * 0.33) % 1;
      ctx.beginPath();
      ctx.arc(mule.x, mule.y, 8 + ph * 26, 0, Math.PI * 2);
      ctx.strokeStyle = r % 2 === 0 ? `rgba(124,58,237,${(1 - ph) * 0.7})` : `rgba(239,68,68,${(1 - ph) * 0.7})`;
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }

    for (const n of [...tri, mule, sink1, sink2]) {
      const isMule = n === mule || n === sink1 || n === sink2;
      ctx.beginPath();
      ctx.arc(n.x, n.y, n === mule ? 7 : 5, 0, Math.PI * 2);
      ctx.fillStyle = '#05070B';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = isMule ? '#EF4444' : '#10B981';
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawNashPhase(timeSec: number): void {
    const c = this.nashPhaseCanvas;
    if (!c || c.width === 0) return;
    const ctx = c.getContext('2d')!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = c.width / dpr;
    const h = c.height / dpr;
    const cx = w * 0.5;
    const cy = h * 0.52;
    const radius = Math.min(w, h) * 0.38;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#04070D';
    ctx.fillRect(0, 0, w, h);

    // Coordinate crosshairs & concentric attractor rings
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - radius * 1.15, cy);
    ctx.lineTo(cx + radius * 1.15, cy);
    ctx.moveTo(cx, cy - radius * 1.15);
    ctx.lineTo(cx, cy + radius * 1.15);
    ctx.stroke();

    for (const scale of [0.33, 0.66, 1.0]) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius * scale, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Equilibrium V* attractor pulse
    const pulse = 5 + Math.sin(timeSec * 3.8) * 2;
    ctx.beginPath();
    ctx.arc(cx, cy, pulse, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(16, 185, 129, 0.25)';
    ctx.fill();
    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Fading comet trail
    for (let i = 1; i < this.phaseTrail.length; i++) {
      const p0 = this.phaseTrail[i - 1];
      const p1 = this.phaseTrail[i];
      const frac = i / this.phaseTrail.length;
      ctx.beginPath();
      ctx.moveTo(cx + p0.x * radius, cy - p0.y * radius);
      ctx.lineTo(cx + p1.x * radius, cy - p1.y * radius);
      ctx.strokeStyle =
        this.nashSnapshot.perturbationEnergy > 0.25
          ? `rgba(239, 68, 68, ${(frac * 0.85).toFixed(2)})`
          : `rgba(0, 240, 255, ${(frac * 0.85).toFixed(2)})`;
      ctx.lineWidth = 1.2 + frac * 1.8;
      ctx.stroke();
    }

    // Active orbit particle
    const px = cx + this.lerpedPhase.x * radius;
    const py = cy - this.lerpedPhase.y * radius;
    const headColor = this.nashSnapshot.perturbationEnergy > 0.25 ? '#EF4444' : '#00F0FF';
    ctx.shadowColor = headColor;
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(px, py, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawSonarOscope(): void {
    const c = this.sonarOscopeCanvas;
    if (!c || c.width === 0) return;
    const ctx = c.getContext('2d')!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = c.width / dpr;
    const h = c.height / dpr;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#040811';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(0, 240, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.5);
    ctx.lineTo(w, h * 0.5);
    ctx.stroke();

    const isBotnet = this.latestSpectral.botnetHarmonicDetected;
    ctx.strokeStyle = isBotnet ? '#F59E0B' : '#00F0FF';
    ctx.shadowColor = isBotnet ? '#EF4444' : '#00F0FF';
    ctx.shadowBlur = 10;
    ctx.lineWidth = 2;

    ctx.beginPath();
    const len = this.oscopeHistory.length;
    for (let i = 0; i < len; i++) {
      const x = (i / (len - 1)) * w;
      const y = h * 0.54 - this.oscopeHistory[i] * (h * 0.26);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawSonarWaterfall(): void {
    const c = this.sonarWaterfallCanvas;
    if (!c || c.width === 0) return;
    const ctx = c.getContext('2d')!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = c.width / dpr;
    const h = c.height / dpr;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.drawImage(this.waterfallBufferCanvas, 0, 0, w, h);

    // Subtle 4 Hz harmonic marker line
    const x4Hz = (16 / 64) * w;
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.35)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(x4Hz, 0);
    ctx.lineTo(x4Hz, h);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  private drawCausalDag(timeSec: number): void {
    const c = this.causalDagCanvas;
    if (!c || c.width === 0) return;
    const ctx = c.getContext('2d')!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = c.width / dpr;
    const h = c.height / dpr;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#040811';
    ctx.fillRect(0, 0, w, h);

    // Draw edges + animated causal particles
    for (const edge of CAUSAL_EDGES) {
      const src = CAUSAL_NODES.find((n) => n.id === edge.source)!;
      const dst = CAUSAL_NODES.find((n) => n.id === edge.target)!;
      const x1 = src.xNorm * w;
      const y1 = src.yNorm * h;
      const x2 = dst.xNorm * w;
      const y2 = dst.yNorm * h;
      const cx = (x1 + x2) * 0.5;
      const cy = (y1 + y2) * 0.5 - (y2 > y1 ? 14 : -14);

      const isSevered = this.causalEval.severedEdges.has(edge.id);
      const strength = this.causalEval.edgeStrengths[edge.id] ?? edge.weight;

      ctx.save();
      ctx.globalAlpha = isSevered ? 0.15 : 0.85;
      ctx.strokeStyle = isSevered
        ? '#64748B'
        : strength > 0.45
          ? '#EF4444'
          : '#10B981';
      ctx.lineWidth = isSevered ? 1.1 : 1.5 + strength * 2.2;
      if (isSevered) ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(cx, cy, x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);

      if (!isSevered) {
        const count = 2;
        for (let p = 0; p < count; p++) {
          const t = (timeSec * (0.45 + strength * 0.7) + p * 0.5) % 1;
          const inv = 1 - t;
          const px = inv * inv * x1 + 2 * inv * t * cx + t * t * x2;
          const py = inv * inv * y1 + 2 * inv * t * cy + t * t * y2;
          ctx.fillStyle = strength > 0.45 ? '#FCA5A5' : '#6EE7B7';
          ctx.shadowColor = strength > 0.45 ? '#EF4444' : '#10B981';
          ctx.shadowBlur = 8;
          ctx.beginPath();
          ctx.arc(px, py, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // Laser-cut scissor pulses on severed confounder paths
    for (const sp of this.scissorPulses) {
      ctx.save();
      const alpha = 1 - sp.progress;
      ctx.strokeStyle = `rgba(244, 63, 94, ${alpha.toFixed(2)})`;
      ctx.lineWidth = 2.4;
      const size = 12 + sp.progress * 16;
      ctx.beginPath();
      ctx.moveTo(sp.x - size, sp.y - size * 0.6);
      ctx.lineTo(sp.x + size, sp.y + size * 0.6);
      ctx.moveTo(sp.x + size, sp.y - size * 0.6);
      ctx.lineTo(sp.x - size, sp.y + size * 0.6);
      ctx.stroke();
      ctx.restore();
    }

    // Nodes
    for (const node of CAUSAL_NODES) {
      const nx = node.xNorm * w;
      const ny = node.yNorm * h;
      const val = this.causalEval.nodeValues[node.id] ?? 0.2;
      const intervened = this.causalEval.interventions[node.id];

      const color =
        intervened === 'HIGH'
          ? '#EF4444'
          : intervened === 'LOW'
            ? '#10B981'
            : val > 0.6
              ? '#F59E0B'
              : '#00F0FF';

      ctx.save();
      ctx.beginPath();
      ctx.arc(nx, ny, 14, 0, Math.PI * 2);
      ctx.fillStyle = '#05070B';
      ctx.fill();
      ctx.lineWidth = intervened ? 2.6 : 1.8;
      ctx.strokeStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = intervened ? 14 : 8;
      ctx.stroke();
      ctx.shadowBlur = 0;

      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.fillStyle = '#F8FAFC';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${Math.round(val * 100)}%`, nx, ny);

      ctx.font = '600 9px "JetBrains Mono", monospace';
      ctx.fillStyle = intervened ? color : '#CBD5E1';
      ctx.fillText(
        intervened ? `do(${node.shortLabel})` : node.shortLabel,
        nx,
        ny + 22,
      );
      ctx.restore();
    }

    ctx.restore();
  }

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unsubShockwave?.();
    this.latticeCube?.dispose();
  }
}
