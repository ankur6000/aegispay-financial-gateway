import {
  DisputeSagaEngine,
  GcraCodelEngine,
  JepsenLinearizabilityEngine,
  TwoPhaseLedgerEngine,
  VoprDstEngine,
  type DisputeSagaInstance,
  type GcraCodelSnapshot,
  type JepsenSnapshot,
  type SagaState,
  type TwoPhaseLedgerSnapshot,
  type VoprSnapshot,
} from '../../engine/distributedCoreEngine.ts';
import { safeFetchJson } from '../../lib/safeFetch.ts';

function formatInrPaise(paise: number): string {
  const neg = paise < 0;
  const absRs = Math.abs(paise) / 100;
  return `${neg ? '-' : ''}₹${absRs.toLocaleString('en-IN', {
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

const SAGA_STATES_ORDER: SagaState[] = [
  'AUTHORIZED',
  'DISPUTE_OPENED',
  'PROVISIONAL_CREDIT_ISSUED',
  'EVIDENCE_SUBMITTED',
  'REPRESENTMENT_REVIEW',
  'MERCHANT_WIN',
  'CHARGEBACK_FINAL',
];

export class DistributedCoreView {
  readonly root: HTMLElement;

  // Deterministic client engines synchronized with /v1/* backend endpoints
  private vopr = new VoprDstEngine(849201);
  private twoPhase = new TwoPhaseLedgerEngine();
  private saga = new DisputeSagaEngine();
  private gcraCodel = new GcraCodelEngine();
  private jepsen = new JepsenLinearizabilityEngine();

  private active = false;
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private voprTickAccumMs = 0;
  private gcraAccumMs = 0;
  private jepsenAccumMs = 0;
  private domSyncAccumMs = 0;
  private pulsePhase = 0;

  // Cached Canvases
  private voprCanvas!: HTMLCanvasElement;
  private gcraCanvas!: HTMLCanvasElement;
  private codelCanvas!: HTMLCanvasElement;
  private jepsenCanvas!: HTMLCanvasElement;

  // Cached DOM nodes
  private voprSeedInput!: HTMLInputElement;
  private voprDropSlider!: HTMLInputElement;
  private voprReorderSlider!: HTMLInputElement;
  private voprDropVal!: HTMLElement;
  private voprReorderVal!: HTMLElement;
  private voprClockEl!: HTMLElement;
  private voprInvariantsEl!: HTMLElement;
  private voprEventLogEl!: HTMLElement;
  private voprPartitionBtn!: HTMLButtonElement;
  private voprCrashBtn!: HTMLButtonElement;

  private twoPhaseAmountInput!: HTMLInputElement;
  private twoPhaseTimeoutSelect!: HTMLSelectElement;
  private twoPhaseStatusEl!: HTMLElement;
  private twoPhaseAccountsBody!: HTMLElement;
  private twoPhaseAuthList!: HTMLElement;
  private twoPhaseBalancedBadge!: HTMLElement;

  private sagaSvgWrap!: HTMLElement;
  private sagaKpisEl!: HTMLElement;
  private sagaWalLogEl!: HTMLElement;
  private sagaSlaBadge!: HTMLElement;

  private gcraBannerEl!: HTMLElement;
  private gcraMerchantsEl!: HTMLElement;
  private gcraMetricsEl!: HTMLElement;
  private gcraSurgeBtn!: HTMLButtonElement;

  private jepsenStatusStrip!: HTMLElement;
  private jepsenViolationBanner!: HTMLElement;
  private jepsenRaceBtn!: HTMLButtonElement;
  private jepsenBalanceEl!: HTMLElement;

  // Header summary KPIs
  private hdrVoprTick!: HTMLElement;
  private hdrLedgerStatus!: HTMLElement;
  private hdrSagaState!: HTMLElement;
  private hdrTier1P99!: HTMLElement;
  private hdrJepsenStatus!: HTMLElement;

  // Cached remote/synced snapshots for two-phase and saga
  private twoPhaseSnap: TwoPhaseLedgerSnapshot;
  private sagaSnap: DisputeSagaInstance;

  constructor() {
    this.root = document.createElement('div');
    this.root.className = 'h-full w-full overflow-y-auto bg-[#05070B] p-4 sm:p-5 space-y-5';
    this.root.setAttribute('data-testid', 'distributed-core-lab');
    this.twoPhaseSnap = this.twoPhase.getSnapshot();
    this.sagaSnap = this.saga.getActiveSnapshot();

    this.buildLayout();
    this.cacheRefs();
    this.bindEvents();
    this.syncAllDom();
    void this.syncFromServer();
  }

  private buildLayout(): void {
    this.root.innerHTML = `
      <!-- HERO HEADER & LIVE INVARIANT STRIP -->
      <section class="aegis-panel rounded-2xl p-4 sm:p-5 border border-cyan-500/25 space-y-4">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div class="space-y-1">
            <div class="font-mono-num text-[11px] text-cyan-300 tracking-wider uppercase">
              TigerBeetle-Grade Distributed Core · Deterministic Simulation &amp; Ledger Lab
            </div>
            <h1 class="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Distributed Core &amp; DST Lab (5 Live Systems Engines)
            </h1>
            <p class="text-xs sm:text-sm text-slate-300 max-w-4xl leading-relaxed">
              Test fault-tolerant consensus under seeded chaos, reserve &amp; capture two-phase Rupee (₹) authorizations, prove crash-safe chargeback sagas, protect Tier-1 payments with GCRA + CoDel load shedding, and verify linearizability with a live Jepsen checker.
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-1.5 shrink-0 font-mono-num text-[11px]">
            <button type="button" data-dst-jump="dst-panel-vopr" class="px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 text-cyan-200 font-semibold cursor-pointer">1. VOPR DST</button>
            <button type="button" data-dst-jump="dst-panel-twophase" class="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/45 text-emerald-200 font-semibold cursor-pointer">2. 2-Phase Ledger</button>
            <button type="button" data-dst-jump="dst-panel-saga" class="px-2.5 py-1.5 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-400/45 text-violet-200 font-semibold cursor-pointer">3. Dispute Saga</button>
            <button type="button" data-dst-jump="dst-panel-gcra" class="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 font-semibold cursor-pointer">4. GCRA + CoDel</button>
            <button type="button" data-dst-jump="dst-panel-jepsen" class="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/45 text-rose-200 font-semibold cursor-pointer">5. Jepsen Verifier</button>
          </div>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-5 gap-2.5 font-mono-num text-xs">
          <div class="rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2">
            <div class="text-[10px] text-slate-400">VOPR VIRTUAL CLOCK</div>
            <div id="dst-hdr-vopr" class="text-cyan-300 font-bold mt-0.5">Tick 0 · 0ms</div>
          </div>
          <div class="rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2">
            <div class="text-[10px] text-slate-400">2-PHASE LEDGER</div>
            <div id="dst-hdr-ledger" class="text-emerald-300 font-bold mt-0.5">BALANCED (₹)</div>
          </div>
          <div class="rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2">
            <div class="text-[10px] text-slate-400">DISPUTE SAGA FSM</div>
            <div id="dst-hdr-saga" class="text-violet-300 font-bold mt-0.5 truncate">AUTHORIZED</div>
          </div>
          <div class="rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2">
            <div class="text-[10px] text-slate-400">CODEL TIER-1 p99</div>
            <div id="dst-hdr-p99" class="text-emerald-300 font-bold mt-0.5">11.2 ms</div>
          </div>
          <div class="rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2 col-span-2 sm:col-span-1">
            <div class="text-[10px] text-slate-400">JEPSEN CHECKER</div>
            <div id="dst-hdr-jepsen" class="text-emerald-300 font-bold mt-0.5">LINEARIZABLE</div>
          </div>
        </div>
      </section>

      <!-- ===================================================================
           ENGINE 1: VOPR DETERMINISTIC SIMULATION TESTING (DST) ENGINE
           =================================================================== -->
      <section id="dst-panel-vopr" class="aegis-panel rounded-2xl p-4 sm:p-5 border border-cyan-500/25 space-y-4">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div class="font-mono-num text-[10.5px] text-cyan-300 uppercase tracking-wider">Engine 01 · Deterministic Simulation Testing (Mulberry32 PRNG)</div>
            <h2 class="text-lg font-bold text-white">VOPR 3-Replica Consensus &amp; Fault Fuzz Simulator</h2>
            <p class="text-xs text-slate-400 mt-0.5">
              Single-threaded tick-based simulator with virtual monotonic clock, configurable packet drop/reordering, asymmetric partitions, and automatic Raft-style leader failover.
            </p>
          </div>
          <div id="dst-vopr-clock" class="font-mono-num text-xs px-3 py-1.5 rounded-lg bg-[#070B13] border border-cyan-500/35 text-cyan-200 shrink-0">
            Seed #849201 · Tick 0 · t = 0 ms
          </div>
        </div>

        <!-- VOPR Interactive Controls -->
        <div class="rounded-xl bg-[#070B13] border border-slate-800 p-3 flex flex-wrap items-center gap-2.5">
          <div class="flex items-center gap-1.5">
            <label for="dst-vopr-seed" class="font-mono-num text-[11px] text-slate-400">Seed</label>
            <input id="dst-vopr-seed" type="number" value="849201" class="w-28 rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 font-mono-num text-xs text-cyan-200 focus:outline-none focus:border-cyan-400" />
            <button type="button" id="btn-vopr-apply-seed" class="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer">Reset Seed</button>
          </div>

          <button type="button" id="btn-vopr-fuzz" data-testid="btn-vopr-fuzz" class="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold cursor-pointer">
            Run 1,000-Tick Fault Fuzz
          </button>
          <button type="button" id="btn-vopr-replay" data-testid="btn-vopr-replay" class="px-3 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/50 text-violet-200 text-xs font-semibold cursor-pointer">
            Replay Failing Seed (#404911)
          </button>

          <div class="flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800 font-mono-num text-[11px]">
            <span class="px-1.5 text-slate-400">Speed</span>
            <button type="button" data-vopr-speed="1" class="vopr-speed-btn px-2 py-0.5 rounded bg-cyan-500/25 border border-cyan-400/60 text-cyan-200 font-bold cursor-pointer">1x</button>
            <button type="button" data-vopr-speed="10" class="vopr-speed-btn px-2 py-0.5 rounded bg-transparent border border-transparent text-slate-400 hover:text-white cursor-pointer">10x</button>
            <button type="button" data-vopr-speed="100" class="vopr-speed-btn px-2 py-0.5 rounded bg-transparent border border-transparent text-slate-400 hover:text-white cursor-pointer">100x</button>
          </div>

          <button type="button" id="btn-vopr-partition" class="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-200 text-xs font-semibold cursor-pointer">
            Partition Primary
          </button>
          <button type="button" id="btn-vopr-crash" class="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/50 text-rose-200 text-xs font-semibold cursor-pointer">
            Crash Primary
          </button>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono-num text-xs">
          <div class="rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2 flex items-center gap-3">
            <span class="text-slate-400 whitespace-nowrap">Packet Drop %</span>
            <input id="dst-vopr-drop" type="range" min="0" max="50" value="8" class="flex-1 accent-rose-400 cursor-pointer" />
            <span id="dst-vopr-drop-val" class="text-rose-300 font-bold w-10 text-right">8%</span>
          </div>
          <div class="rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2 flex items-center gap-3">
            <span class="text-slate-400 whitespace-nowrap">Packet Reorder %</span>
            <input id="dst-vopr-reorder" type="range" min="0" max="50" value="12" class="flex-1 accent-amber-400 cursor-pointer" />
            <span id="dst-vopr-reorder-val" class="text-amber-300 font-bold w-10 text-right">12%</span>
          </div>
        </div>

        <!-- 60 FPS 3-Replica Consensus Canvas + Event Log -->
        <div class="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div class="xl:col-span-8 rounded-xl bg-[#04070D] border border-slate-800 overflow-hidden relative">
            <canvas id="dst-vopr-canvas" class="w-full h-[290px] block"></canvas>
          </div>
          <div class="xl:col-span-4 rounded-xl bg-[#070B13] border border-slate-800 p-3 flex flex-col justify-between gap-2 max-h-[290px]">
            <div class="font-mono-num text-[10.5px] font-bold text-cyan-300 uppercase tracking-wider">Deterministic Fault &amp; Commit Log</div>
            <div id="dst-vopr-log" class="flex-1 overflow-y-auto space-y-1.5 font-mono-num text-[11px] text-slate-300 pr-1"></div>
          </div>
        </div>

        <!-- External Invariant Assertion Strip -->
        <div id="dst-vopr-invariants" class="grid grid-cols-2 sm:grid-cols-5 gap-2.5 font-mono-num text-xs"></div>
      </section>

      <!-- ===================================================================
           ENGINE 2: TWO-PHASE PENDING RESERVATION & ATOMIC LINKED-TRANSFER LEDGER
           =================================================================== -->
      <section id="dst-panel-twophase" class="aegis-panel rounded-2xl p-4 sm:p-5 border border-emerald-500/25 space-y-4">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div class="font-mono-num text-[10.5px] text-emerald-300 uppercase tracking-wider">Engine 02 · TigerBeetle Two-Phase Accounting (₹ INR)</div>
            <h2 class="text-lg font-bold text-white">Two-Phase Pending Reservation &amp; Atomic Linked-Transfer Ledger</h2>
            <p class="text-xs text-slate-400 mt-0.5">
              Every account tracks 4 immutable counters (<code class="text-cyan-300">debits_pending</code>, <code class="text-cyan-300">debits_posted</code>, <code class="text-cyan-300">credits_pending</code>, <code class="text-cyan-300">credits_posted</code>). Capturing splits funds atomically: <strong>97.1%</strong> Merchant / <strong>2.4%</strong> Network Interchange / <strong>0.5%</strong> Dispute Reserve Escrow.
            </p>
          </div>
          <div id="dst-2p-balanced" class="font-mono-num text-xs font-bold px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/50 text-emerald-300 shrink-0">
            INVARIANT: SUM(DEBITS) == SUM(CREDITS) · PASS
          </div>
        </div>

        <!-- POST /v1/authorizations Control Bar -->
        <div class="rounded-xl bg-[#070B13] border border-slate-800 p-3 flex flex-wrap items-center gap-2.5">
          <span class="font-mono-num text-[11px] px-2 py-1 rounded bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 font-bold">POST /v1/authorizations</span>
          <div class="flex items-center gap-1.5">
            <label for="dst-2p-amount" class="font-mono-num text-[11px] text-slate-400">Hold Amount (₹)</label>
            <input id="dst-2p-amount" type="number" min="100" step="500" value="15000" class="w-28 rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 font-mono-num text-xs text-white focus:outline-none focus:border-emerald-400" />
          </div>
          <div class="flex items-center gap-1.5">
            <label for="dst-2p-timeout" class="font-mono-num text-[11px] text-slate-400">timeout_ms</label>
            <select id="dst-2p-timeout" class="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 font-mono-num text-xs text-cyan-200 focus:outline-none">
              <option value="15000" selected>15,000 ms (15s)</option>
              <option value="8000">8,000 ms (Fast Auto-Expiry)</option>
              <option value="30000">30,000 ms (30s)</option>
            </select>
          </div>
          <button type="button" id="btn-2p-authorize" data-testid="btn-2p-authorize" class="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer">
            Reserve PENDING Hold
          </button>
          <span id="dst-2p-status" class="font-mono-num text-[11px] text-slate-300 ml-auto"></span>
        </div>

        <div class="grid grid-cols-1 2xl:grid-cols-12 gap-4">
          <!-- 4-Bucket Ledger Account Table -->
          <div class="2xl:col-span-7 rounded-xl bg-[#070B13] border border-slate-800 overflow-x-auto">
            <table class="w-full text-left font-mono-num text-[11px] border-collapse">
              <thead>
                <tr class="border-b border-slate-800 text-slate-400 bg-[#0A101C]">
                  <th class="px-3 py-2.5">Account</th>
                  <th class="px-2.5 py-2.5 text-right">debits_pending</th>
                  <th class="px-2.5 py-2.5 text-right">debits_posted</th>
                  <th class="px-2.5 py-2.5 text-right">credits_pending</th>
                  <th class="px-2.5 py-2.5 text-right">credits_posted</th>
                  <th class="px-3 py-2.5 text-right text-cyan-300">available_balance</th>
                </tr>
              </thead>
              <tbody id="dst-2p-accounts-body" class="divide-y divide-slate-800/70"></tbody>
            </table>
          </div>

          <!-- Active Pending Authorizations & Linked Capture Split Queue -->
          <div class="2xl:col-span-5 rounded-xl bg-[#070B13] border border-slate-800 p-3 space-y-2.5 max-h-[300px] overflow-y-auto">
            <div class="flex items-center justify-between font-mono-num text-[10.5px]">
              <span class="font-bold text-emerald-300 uppercase tracking-wider">Pending Holds &amp; Linked Captures</span>
              <span class="text-slate-400">Auto-expires at 0.0s</span>
            </div>
            <div id="dst-2p-auth-list" class="space-y-2"></div>
          </div>
        </div>
      </section>

      <!-- ===================================================================
           ENGINE 3: DURABLE DISPUTE & CHARGEBACK SAGA STATE MACHINE (FSM)
           =================================================================== -->
      <section id="dst-panel-saga" class="aegis-panel rounded-2xl p-4 sm:p-5 border border-violet-500/25 space-y-4">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div class="font-mono-num text-[10.5px] text-violet-300 uppercase tracking-wider">Engine 03 · Durable Write-Ahead Log (WAL) Saga Orchestrator</div>
            <h2 class="text-lg font-bold text-white">Durable Dispute &amp; Chargeback Saga State Machine (FSM)</h2>
            <p class="text-xs text-slate-400 mt-0.5">
              Compensating ledger postings (<code class="text-violet-300">TXN-PROV</code>) are protected by per-step idempotency keys. Simulating a mid-saga worker crash proves deterministic WAL replay resumes at the exact checkpoint with <strong>0 duplicate provisional credits</strong>.
            </p>
          </div>
          <div id="dst-saga-sla" class="font-mono-num text-xs font-bold px-3 py-1.5 rounded-lg bg-[#070B13] border border-violet-400/45 text-violet-200 shrink-0">
            SLA Timer: Standby
          </div>
        </div>

        <!-- Saga Action Buttons -->
        <div class="rounded-xl bg-[#070B13] border border-slate-800 p-3 flex flex-wrap items-center gap-2.5">
          <button type="button" id="btn-saga-chargeback" data-testid="btn-saga-chargeback" class="px-3.5 py-1.5 rounded-lg bg-violet-500 hover:bg-violet-400 text-slate-950 text-xs font-bold cursor-pointer">
            1. Initiate Chargeback (Issue TXN-PROV)
          </button>
          <button type="button" id="btn-saga-crash" data-testid="btn-saga-crash" class="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/55 text-rose-200 text-xs font-semibold cursor-pointer">
            2. Simulate Worker Crash Mid-Saga
          </button>
          <button type="button" id="btn-saga-representment" data-testid="btn-saga-representment" class="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/55 text-emerald-200 text-xs font-semibold cursor-pointer">
            3. Submit Merchant Representment (Win)
          </button>
          <button type="button" id="btn-saga-finalize" class="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-200 text-xs font-semibold cursor-pointer">
            Finalize Chargeback Loss
          </button>
        </div>

        <!-- Animated SVG FSM Diagram -->
        <div id="dst-saga-svg-wrap" class="rounded-xl bg-[#04070D] border border-slate-800 p-3 overflow-x-auto"></div>

        <div class="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div id="dst-saga-kpis" class="xl:col-span-5 grid grid-cols-2 gap-2.5 font-mono-num text-xs"></div>
          <div class="xl:col-span-7 rounded-xl bg-[#070B13] border border-slate-800 p-3 max-h-[195px] overflow-y-auto space-y-1.5">
            <div class="font-mono-num text-[10.5px] font-bold text-violet-300 uppercase tracking-wider">Durable WAL Checkpoint &amp; Replay Ledger</div>
            <div id="dst-saga-wal" class="space-y-1.5 font-mono-num text-[11px]"></div>
          </div>
        </div>
      </section>

      <!-- ===================================================================
           ENGINE 4: GCRA O(1) RATE LIMITER & CODEL ADAPTIVE LOAD SHEDDING
           =================================================================== -->
      <section id="dst-panel-gcra" class="aegis-panel rounded-2xl p-4 sm:p-5 border border-amber-500/25 space-y-4">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div class="font-mono-num text-[10.5px] text-amber-300 uppercase tracking-wider">Engine 04 · O(1) Generic Cell Rate Algorithm + Controlled Delay (CoDel)</div>
            <h2 class="text-lg font-bold text-white">GCRA Rate Limiter &amp; CoDel Adaptive Load Shedding</h2>
            <p class="text-xs text-slate-400 mt-0.5">
              Tracks a single scalar <code class="text-amber-300">TAT</code> (Theoretical Arrival Time) per merchant in O(1) memory. When queue sojourn exceeds <strong class="text-rose-300">10ms</strong>, CoDel sheds <code class="text-rose-300">TIER-3</code> analytics with <code class="text-amber-300">HTTP 503 Retry-After</code> so <code class="text-emerald-300">TIER-1</code> captures stay flat under <strong>18ms p99</strong>.
            </p>
          </div>
          <button type="button" id="btn-gcra-surge" data-testid="btn-gcra-surge" class="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shrink-0 cursor-pointer">
            ⚡ Trigger 10x Flash-Sale Surge
          </button>
        </div>

        <div id="dst-gcra-banner" class="rounded-xl px-3.5 py-2 bg-[#070B13] border border-slate-800 font-mono-num text-xs text-emerald-300"></div>

        <div id="dst-gcra-merchants" class="grid grid-cols-1 md:grid-cols-3 gap-3 font-mono-num text-xs"></div>

        <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div class="rounded-xl bg-[#04070D] border border-slate-800 p-2.5 space-y-1.5">
            <div class="flex items-center justify-between font-mono-num text-[10.5px] px-1">
              <span class="text-cyan-300 font-bold">GCRA TAT vs. Actual Arrival Timeline</span>
              <span class="text-slate-400">Cyan = Admitted · Rose = Rate-Limited</span>
            </div>
            <canvas id="dst-gcra-canvas" class="w-full h-[215px] block"></canvas>
          </div>
          <div class="rounded-xl bg-[#04070D] border border-slate-800 p-2.5 space-y-1.5">
            <div class="flex items-center justify-between font-mono-num text-[10.5px] px-1">
              <span class="text-amber-300 font-bold">CoDel Queue Sojourn (10ms Limit) &amp; Tier-1 p99</span>
              <span class="text-slate-400">Emerald = Tier-1 p99 (&lt;18ms)</span>
            </div>
            <canvas id="dst-codel-canvas" class="w-full h-[215px] block"></canvas>
          </div>
        </div>

        <div id="dst-gcra-metrics" class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono-num text-xs"></div>
      </section>

      <!-- ===================================================================
           ENGINE 5: LIVE JEPSEN-STYLE LINEARIZABILITY & INVARIANT CHECKER
           =================================================================== -->
      <section id="dst-panel-jepsen" class="aegis-panel rounded-2xl p-4 sm:p-5 border border-rose-500/25 space-y-4">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div class="font-mono-num text-[10.5px] text-rose-300 uppercase tracking-wider">Engine 05 · Concurrent History &amp; Safety/Liveness Verification</div>
            <h2 class="text-lg font-bold text-white">Live Jepsen-Style Linearizability &amp; Invariant Checker</h2>
            <p class="text-xs text-slate-400 mt-0.5">
              Tracks 4 concurrent clients (<code class="text-cyan-300">Client-1</code>..<code class="text-cyan-300">Client-4</code>) across invoke-to-response swimlanes. Inject an intentional race bug to disable the pessimistic row lock and watch the verifier immediately catch <code class="text-rose-300">NoNegativeAvailableBalance</code> and halt execution.
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <button type="button" id="btn-jepsen-race" data-testid="btn-jepsen-race" class="px-3.5 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/60 text-rose-100 text-xs font-bold cursor-pointer">
              Inject Intentional Race Bug (Test Verifier)
            </button>
            <button type="button" id="btn-jepsen-reset" class="px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 text-xs font-semibold cursor-pointer">
              Restore Safe Row Lock
            </button>
          </div>
        </div>

        <div id="dst-jepsen-status-strip" class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono-num text-xs"></div>

        <div id="dst-jepsen-violation" class="hidden rounded-xl px-4 py-3 bg-rose-950/75 border border-rose-500/70 font-mono-num text-xs text-rose-100 leading-relaxed"></div>

        <div class="rounded-xl bg-[#04070D] border border-slate-800 p-2.5 space-y-1.5">
          <div class="flex items-center justify-between font-mono-num text-[10.5px] px-1">
            <span class="text-cyan-300 font-bold">4-Client Concurrent Execution Swimlane (invoke → response)</span>
            <span id="dst-jepsen-balance" class="text-emerald-300 font-bold">Protected Account Balance: ₹50,000.00</span>
          </div>
          <canvas id="dst-jepsen-canvas" class="w-full h-[245px] block"></canvas>
        </div>
      </section>
    `;
  }

  private cacheRefs(): void {
    this.voprCanvas = this.root.querySelector('#dst-vopr-canvas') as HTMLCanvasElement;
    this.gcraCanvas = this.root.querySelector('#dst-gcra-canvas') as HTMLCanvasElement;
    this.codelCanvas = this.root.querySelector('#dst-codel-canvas') as HTMLCanvasElement;
    this.jepsenCanvas = this.root.querySelector('#dst-jepsen-canvas') as HTMLCanvasElement;

    this.voprSeedInput = this.root.querySelector('#dst-vopr-seed') as HTMLInputElement;
    this.voprDropSlider = this.root.querySelector('#dst-vopr-drop') as HTMLInputElement;
    this.voprReorderSlider = this.root.querySelector('#dst-vopr-reorder') as HTMLInputElement;
    this.voprDropVal = this.root.querySelector('#dst-vopr-drop-val')!;
    this.voprReorderVal = this.root.querySelector('#dst-vopr-reorder-val')!;
    this.voprClockEl = this.root.querySelector('#dst-vopr-clock')!;
    this.voprInvariantsEl = this.root.querySelector('#dst-vopr-invariants')!;
    this.voprEventLogEl = this.root.querySelector('#dst-vopr-log')!;
    this.voprPartitionBtn = this.root.querySelector('#btn-vopr-partition') as HTMLButtonElement;
    this.voprCrashBtn = this.root.querySelector('#btn-vopr-crash') as HTMLButtonElement;

    this.twoPhaseAmountInput = this.root.querySelector('#dst-2p-amount') as HTMLInputElement;
    this.twoPhaseTimeoutSelect = this.root.querySelector('#dst-2p-timeout') as HTMLSelectElement;
    this.twoPhaseStatusEl = this.root.querySelector('#dst-2p-status')!;
    this.twoPhaseAccountsBody = this.root.querySelector('#dst-2p-accounts-body')!;
    this.twoPhaseAuthList = this.root.querySelector('#dst-2p-auth-list')!;
    this.twoPhaseBalancedBadge = this.root.querySelector('#dst-2p-balanced')!;

    this.sagaSvgWrap = this.root.querySelector('#dst-saga-svg-wrap')!;
    this.sagaKpisEl = this.root.querySelector('#dst-saga-kpis')!;
    this.sagaWalLogEl = this.root.querySelector('#dst-saga-wal')!;
    this.sagaSlaBadge = this.root.querySelector('#dst-saga-sla')!;

    this.gcraBannerEl = this.root.querySelector('#dst-gcra-banner')!;
    this.gcraMerchantsEl = this.root.querySelector('#dst-gcra-merchants')!;
    this.gcraMetricsEl = this.root.querySelector('#dst-gcra-metrics')!;
    this.gcraSurgeBtn = this.root.querySelector('#btn-gcra-surge') as HTMLButtonElement;

    this.jepsenStatusStrip = this.root.querySelector('#dst-jepsen-status-strip')!;
    this.jepsenViolationBanner = this.root.querySelector('#dst-jepsen-violation')!;
    this.jepsenRaceBtn = this.root.querySelector('#btn-jepsen-race') as HTMLButtonElement;
    this.jepsenBalanceEl = this.root.querySelector('#dst-jepsen-balance')!;

    this.hdrVoprTick = this.root.querySelector('#dst-hdr-vopr')!;
    this.hdrLedgerStatus = this.root.querySelector('#dst-hdr-ledger')!;
    this.hdrSagaState = this.root.querySelector('#dst-hdr-saga')!;
    this.hdrTier1P99 = this.root.querySelector('#dst-hdr-p99')!;
    this.hdrJepsenStatus = this.root.querySelector('#dst-hdr-jepsen')!;
  }

  private bindEvents(): void {
    // Quick Jump buttons
    this.root.querySelectorAll<HTMLButtonElement>('[data-dst-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.dataset['dstJump'];
        const el = targetId ? this.root.querySelector(`#${targetId}`) : null;
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    // Engine 1: VOPR DST
    this.root.querySelector('#btn-vopr-apply-seed')?.addEventListener('click', () => {
      const parsed = Number(this.voprSeedInput.value) || 849201;
      this.vopr.reset(parsed);
      this.voprSeedInput.value = String(this.vopr.seed);
      this.renderVoprDom();
    });

    this.root.querySelector('#btn-vopr-fuzz')?.addEventListener('click', () => {
      this.vopr.runFuzzTicks(1000);
      this.renderVoprDom();
    });

    this.root.querySelector('#btn-vopr-replay')?.addEventListener('click', () => {
      this.vopr.replayFailingSeed();
      this.voprSeedInput.value = String(this.vopr.seed);
      this.voprDropSlider.value = String(this.vopr.dropPct);
      this.voprReorderSlider.value = String(this.vopr.reorderPct);
      this.voprDropVal.textContent = `${this.vopr.dropPct}%`;
      this.voprReorderVal.textContent = `${this.vopr.reorderPct}%`;
      this.renderVoprDom();
    });

    this.root.querySelectorAll<HTMLButtonElement>('.vopr-speed-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const spd = Number(btn.dataset['voprSpeed']) as 1 | 10 | 100;
        this.vopr.setFaultConfig({ speedMultiplier: spd });
        this.root.querySelectorAll<HTMLButtonElement>('.vopr-speed-btn').forEach((b) => {
          const active = Number(b.dataset['voprSpeed']) === spd;
          b.className = active
            ? 'vopr-speed-btn px-2 py-0.5 rounded bg-cyan-500/25 border border-cyan-400/60 text-cyan-200 font-bold cursor-pointer'
            : 'vopr-speed-btn px-2 py-0.5 rounded bg-transparent border border-transparent text-slate-400 hover:text-white cursor-pointer';
        });
      });
    });

    this.voprDropSlider.addEventListener('input', () => {
      const v = Number(this.voprDropSlider.value);
      this.vopr.setFaultConfig({ dropPct: v });
      this.voprDropVal.textContent = `${v}%`;
    });

    this.voprReorderSlider.addEventListener('input', () => {
      const v = Number(this.voprReorderSlider.value);
      this.vopr.setFaultConfig({ reorderPct: v });
      this.voprReorderVal.textContent = `${v}%`;
    });

    this.voprPartitionBtn.addEventListener('click', () => {
      this.vopr.togglePrimaryPartition();
      this.renderVoprDom();
    });

    this.voprCrashBtn.addEventListener('click', () => {
      this.vopr.togglePrimaryCrash();
      this.renderVoprDom();
    });

    // Engine 2: Two-Phase Ledger
    this.root.querySelector('#btn-2p-authorize')?.addEventListener('click', () => {
      void this.handleCreateAuthorization();
    });

    this.twoPhaseAuthList.addEventListener('click', (e) => {
      const target = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-2p-action]');
      if (!target) return;
      const action = target.dataset['2pAction'];
      const authId = target.dataset['authId'];
      if (!authId) return;
      if (action === 'capture') void this.handleCapture(authId);
      else if (action === 'void') void this.handleVoid(authId);
    });

    // Engine 3: Dispute Saga
    this.root.querySelector('#btn-saga-chargeback')?.addEventListener('click', () => {
      void this.handleSagaAction('/v1/sagas/chargeback', () => this.saga.initiateChargeback());
    });
    this.root.querySelector('#btn-saga-crash')?.addEventListener('click', () => {
      void this.handleSagaAction('/v1/sagas/crash-replay', () =>
        this.saga.simulateWorkerCrashMidSaga(),
      );
    });
    this.root.querySelector('#btn-saga-representment')?.addEventListener('click', () => {
      void this.handleSagaAction('/v1/sagas/representment', () =>
        this.saga.submitMerchantRepresentment(),
      );
    });
    this.root.querySelector('#btn-saga-finalize')?.addEventListener('click', () => {
      void this.handleSagaAction('/v1/sagas/finalize', () =>
        this.saga.finalizeChargebackLoss(),
      );
    });

    // Engine 4: GCRA + CoDel
    this.gcraSurgeBtn.addEventListener('click', () => {
      this.gcraCodel.triggerFlashSaleSurge(12_000);
      this.renderGcraDom();
    });

    // Engine 5: Jepsen Linearizability
    this.jepsenRaceBtn.addEventListener('click', () => {
      const next = !this.jepsen.getSnapshot().raceBugInjected;
      this.jepsen.setRaceBugInjected(next);
      this.renderJepsenDom();
    });
    this.root.querySelector('#btn-jepsen-reset')?.addEventListener('click', () => {
      this.jepsen.reset();
      this.renderJepsenDom();
    });
  }

  private async syncFromServer(): Promise<void> {
    try {
      const res = await safeFetchJson<{
        twoPhase?: TwoPhaseLedgerSnapshot;
        saga?: DisputeSagaInstance;
      }>('/v1/distributed/state');
      if (res.ok && res.data.twoPhase) {
        this.twoPhaseSnap = res.data.twoPhase;
        this.renderTwoPhaseDom();
      }
      if (res.ok && res.data.saga) {
        this.sagaSnap = res.data.saga;
        this.renderSagaDom();
      }
    } catch {
      // Local engines remain fully operational if offline
    }
  }

  private async handleCreateAuthorization(): Promise<void> {
    const rupees = Math.max(100, Number(this.twoPhaseAmountInput.value) || 15000);
    const timeoutMs = Number(this.twoPhaseTimeoutSelect.value) || 15000;
    this.twoPhaseStatusEl.textContent = `POST /v1/authorizations (₹${rupees.toLocaleString('en-IN')})...`;

    try {
      const res = await safeFetchJson<{
        authorization?: { authId: string };
        twoPhase?: TwoPhaseLedgerSnapshot;
      }>('/v1/authorizations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountPaise: Math.round(rupees * 100),
          timeout_ms: timeoutMs,
        }),
      });
      if (!res.ok || !res.data.twoPhase || !res.data.authorization) {
        throw new Error(res.data.error || `HTTP ${res.status}`);
      }
      this.twoPhaseSnap = res.data.twoPhase;
      this.twoPhaseStatusEl.textContent = `201 Created: ${res.data.authorization.authId} PENDING (${(timeoutMs / 1000).toFixed(0)}s TTL)`;
    } catch (err) {
      const local = this.twoPhase.authorize({ amountPaise: Math.round(rupees * 100), timeoutMs });
      this.twoPhaseSnap = this.twoPhase.getSnapshot();
      this.twoPhaseStatusEl.textContent = local.ok
        ? `Reserved ${local.authorization?.authId}`
        : err instanceof Error
          ? err.message
          : 'Authorization rejected';
    }
    this.renderTwoPhaseDom();
  }

  private async handleCapture(authId: string): Promise<void> {
    this.twoPhaseStatusEl.textContent = `POST /v1/captures (${authId})...`;
    try {
      const res = await safeFetchJson<{
        authorization?: { authId: string; linkedSplit?: { commitTxId: string } };
        twoPhase?: TwoPhaseLedgerSnapshot;
      }>('/v1/captures', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ authId }),
      });
      if (!res.ok || !res.data.twoPhase || !res.data.authorization) {
        throw new Error(res.data.error || `HTTP ${res.status}`);
      }
      this.twoPhaseSnap = res.data.twoPhase;
      this.twoPhaseStatusEl.textContent = `200 OK: ${authId} captured atomically (${res.data.authorization.linkedSplit?.commitTxId ?? '97.1/2.4/0.5%'})`;
    } catch {
      this.twoPhase.capture(authId);
      this.twoPhaseSnap = this.twoPhase.getSnapshot();
    }
    this.renderTwoPhaseDom();
  }

  private async handleVoid(authId: string): Promise<void> {
    this.twoPhaseStatusEl.textContent = `POST /v1/voids (${authId})...`;
    try {
      const res = await safeFetchJson<{
        twoPhase?: TwoPhaseLedgerSnapshot;
      }>('/v1/voids', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ authId }),
      });
      if (!res.ok || !res.data.twoPhase) {
        throw new Error(res.data.error || `HTTP ${res.status}`);
      }
      this.twoPhaseSnap = res.data.twoPhase;
      this.twoPhaseStatusEl.textContent = `200 OK: ${authId} voided — pending hold released back to available balance.`;
    } catch {
      this.twoPhase.voidPending(authId);
      this.twoPhaseSnap = this.twoPhase.getSnapshot();
    }
    this.renderTwoPhaseDom();
  }

  private async handleSagaAction(
    endpoint: string,
    localFallback: () => DisputeSagaInstance,
  ): Promise<void> {
    try {
      const res = await safeFetchJson<{ saga?: DisputeSagaInstance }>(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sagaId: this.sagaSnap.sagaId }),
      });
      if (res.ok && res.data.saga) {
        this.sagaSnap = res.data.saga;
        this.renderSagaDom();
        return;
      }
    } catch {
      // Fallback locally
    }
    this.sagaSnap = localFallback();
    this.renderSagaDom();
  }

  setActive(active: boolean): void {
    this.active = active;
    if (active) {
      this.resize();
      if (this.rafId === null) {
        this.lastFrameMs = performance.now();
        this.rafId = requestAnimationFrame((ts) => this.loop(ts));
      }
    } else if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const canvases = [this.voprCanvas, this.gcraCanvas, this.codelCanvas, this.jepsenCanvas];
    for (const c of canvases) {
      const rect = c.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        c.width = Math.round(rect.width * dpr);
        c.height = Math.round(rect.height * dpr);
      }
    }
  }

  private loop(nowMs: number): void {
    if (!this.active) return;
    const dtMs = Math.min(80, Math.max(1, nowMs - this.lastFrameMs));
    this.lastFrameMs = nowMs;
    this.pulsePhase += dtMs * 0.005;

    // 1. Step VOPR according to speedMultiplier
    this.voprTickAccumMs += dtMs;
    const voprInterval = this.vopr.speedMultiplier === 100 ? 16 : this.vopr.speedMultiplier === 10 ? 28 : 110;
    if (this.voprTickAccumMs >= voprInterval) {
      this.voprTickAccumMs = 0;
      const steps = this.vopr.speedMultiplier === 100 ? 6 : this.vopr.speedMultiplier === 10 ? 2 : 1;
      for (let i = 0; i < steps; i++) this.vopr.stepTick();
    }

    // 2. Step GCRA + CoDel smoothly
    this.gcraAccumMs += dtMs;
    if (this.gcraAccumMs >= 160) {
      this.gcraAccumMs = 0;
      this.gcraCodel.tick(160);
    }

    // 3. Step Jepsen Linearizability Checker
    this.jepsenAccumMs += dtMs;
    if (this.jepsenAccumMs >= 420) {
      this.jepsenAccumMs = 0;
      this.jepsen.step();
    }

    // 4. Advance local countdown visuals for Two-Phase pending holds & Saga SLA
    let hadPendingExpiry = false;
    const wallNow = Date.now();
    for (const auth of this.twoPhaseSnap.authorizations) {
      if (auth.status === 'PENDING') {
        const rem = Math.max(0, auth.expiresAtMs - wallNow);
        auth.remainingMs = rem;
        if (rem === 0) hadPendingExpiry = true;
      }
    }
    if (hadPendingExpiry) {
      void this.syncFromServer();
    }
    if (this.sagaSnap.state === 'PROVISIONAL_CREDIT_ISSUED' && this.sagaSnap.slaRemainingMs > 0) {
      this.sagaSnap.slaRemainingMs = Math.max(0, this.sagaSnap.slaRemainingMs - dtMs);
    }

    // 5. Render 60 FPS Canvases
    this.drawVoprCanvas(this.vopr.getSnapshot());
    this.drawGcraCanvas(this.gcraCodel.getSnapshot());
    this.drawCodelCanvas(this.gcraCodel.getSnapshot());
    this.drawJepsenCanvas(this.jepsen.getSnapshot());

    // 6. Throttle DOM text updates (~5 Hz) to keep 60 FPS silky-smooth
    this.domSyncAccumMs += dtMs;
    if (this.domSyncAccumMs >= 200) {
      this.domSyncAccumMs = 0;
      this.syncAllDom();
    }

    this.rafId = requestAnimationFrame((ts) => this.loop(ts));
  }

  private syncAllDom(): void {
    this.renderVoprDom();
    this.renderTwoPhaseDom();
    this.renderSagaDom();
    this.renderGcraDom();
    this.renderJepsenDom();
  }

  // ---------------------------------------------------------------------------
  // ENGINE 1 DOM & 60 FPS CANVAS: VOPR 3-REPLICA CONSENSUS
  // ---------------------------------------------------------------------------
  private renderVoprDom(): void {
    const snap = this.vopr.getSnapshot();
    this.voprClockEl.textContent = `Seed #${snap.seed} · Tick ${snap.tick.toLocaleString('en-IN')} · t = ${snap.virtualTimeMs.toLocaleString('en-IN')} ms`;
    this.hdrVoprTick.textContent = `Tick ${snap.tick.toLocaleString('en-IN')} · #${snap.seed}`;

    this.voprPartitionBtn.textContent = snap.primaryPartitioned
      ? 'Heal Partition (Replica-0)'
      : 'Partition Primary';
    this.voprCrashBtn.textContent = snap.primaryCrashed
      ? 'Reboot Replica-0'
      : 'Crash Primary';

    const inv = snap.invariants;
    const badge = (label: string, val: string, ok: boolean) => `
      <div class="rounded-xl px-3 py-2 border ${
        ok ? 'bg-emerald-950/35 border-emerald-500/40' : 'bg-rose-950/50 border-rose-500/60'
      }">
        <div class="text-[9.5px] text-slate-400 uppercase">${label}</div>
        <div class="font-bold mt-0.5 ${ok ? 'text-emerald-300' : 'text-rose-300'}">${val}</div>
      </div>`;

    this.voprInvariantsEl.innerHTML = [
      badge('Strict Serializability', inv.strictSerializability, inv.strictSerializability === 'PASS'),
      badge('Conservation of Funds', inv.conservationOfFunds, inv.conservationOfFunds === 'PASS'),
      badge('Zero Lost Writes', inv.zeroLostWrites, inv.zeroLostWrites === 'PASS'),
      badge('Quorum Commits', `${inv.committedTotal} Entries`, true),
      badge('Failovers / Drops', `${inv.failovers} Failover · ${inv.droppedPackets} Drop`, true),
    ].join('');

    this.voprEventLogEl.innerHTML = snap.eventLog
      .slice(0, 10)
      .map(
        (line, i) => `
        <div class="rounded-lg px-2 py-1 ${
          i === 0 ? 'bg-cyan-500/10 border border-cyan-500/30 text-cyan-100' : 'bg-slate-950/70 border border-slate-800/80 text-slate-400'
        }">${escapeHtml(line)}</div>`,
      )
      .join('');
  }

  private drawVoprCanvas(snap: VoprSnapshot): void {
    const canvas = this.voprCanvas;
    const ctx = canvas.getContext('2d');
    if (!ctx || canvas.width === 0 || canvas.height === 0) return;

    const w = canvas.width;
    const h = canvas.height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#04070D';
    ctx.fillRect(0, 0, w, h);

    // Subtle engineering grid
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.05)';
    ctx.lineWidth = 1;
    const step = 28 * dpr;
    for (let x = 0; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const positions: Record<string, { x: number; y: number }> = {
      Client: { x: w * 0.14, y: h * 0.5 },
      'Replica-0': { x: w * 0.48, y: h * 0.24 },
      'Replica-1': { x: w * 0.8, y: h * 0.34 },
      'Replica-2': { x: w * 0.72, y: h * 0.76 },
    };

    // Draw mesh links
    const links: Array<[string, string]> = [
      ['Client', 'Replica-0'],
      ['Client', 'Replica-1'],
      ['Client', 'Replica-2'],
      ['Replica-0', 'Replica-1'],
      ['Replica-0', 'Replica-2'],
      ['Replica-1', 'Replica-2'],
    ];

    for (const [a, b] of links) {
      const pa = positions[a];
      const pb = positions[b];
      const broken =
        (snap.primaryPartitioned || snap.primaryCrashed) &&
        (a === 'Replica-0' || b === 'Replica-0');
      ctx.save();
      ctx.beginPath();
      if (broken) ctx.setLineDash([6 * dpr, 6 * dpr]);
      ctx.strokeStyle = broken ? 'rgba(244, 63, 94, 0.38)' : 'rgba(56, 189, 248, 0.22)';
      ctx.lineWidth = 1.5 * dpr;
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
      ctx.restore();
    }

    // Partition barrier wall visual around Replica-0
    if (snap.primaryPartitioned) {
      const r0 = positions['Replica-0'];
      ctx.save();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
      ctx.lineWidth = 2.5 * dpr;
      ctx.setLineDash([8 * dpr, 5 * dpr]);
      ctx.beginPath();
      ctx.arc(r0.x, r0.y, 46 * dpr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Animated network packets
    for (const pkt of snap.packets) {
      const pFrom = positions[pkt.from];
      const pTo = positions[pkt.to];
      if (!pFrom || !pTo) continue;
      const t = pkt.progress;
      const x = pFrom.x + (pTo.x - pFrom.x) * t;
      const y = pFrom.y + (pTo.y - pFrom.y) * t;

      const color = pkt.dropped
        ? '#F43F5E'
        : pkt.kind === 'PROPOSE'
          ? '#00F0FF'
          : pkt.kind === 'APPEND'
            ? '#A78BFA'
            : pkt.kind === 'ACK'
              ? '#34D399'
              : pkt.kind === 'ELECTION'
                ? '#FBBF24'
                : '#10B981';

      ctx.save();
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 10 * dpr;
      ctx.beginPath();
      ctx.arc(x, y, (pkt.reordered ? 5.5 : 4.2) * dpr, 0, Math.PI * 2);
      ctx.fill();

      if (pkt.dropped && t > 0.55) {
        ctx.strokeStyle = '#FB7185';
        ctx.lineWidth = 2 * dpr;
        const s = 5 * dpr;
        ctx.beginPath();
        ctx.moveTo(x - s, y - s);
        ctx.lineTo(x + s, y + s);
        ctx.moveTo(x + s, y - s);
        ctx.lineTo(x - s, y + s);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Draw Client Node
    const pc = positions['Client'];
    ctx.save();
    ctx.fillStyle = '#0A192A';
    ctx.strokeStyle = '#00F0FF';
    ctx.lineWidth = 2 * dpr;
    ctx.beginPath();
    ctx.roundRect(pc.x - 42 * dpr, pc.y - 24 * dpr, 84 * dpr, 48 * dpr, 10 * dpr);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#E0F2FE';
    ctx.font = `700 ${11 * dpr}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText('CLIENT', pc.x, pc.y - 2 * dpr);
    ctx.fillStyle = '#38BDF8';
    ctx.font = `500 ${9 * dpr}px "JetBrains Mono", monospace`;
    ctx.fillText('₹ Proposals', pc.x, pc.y + 13 * dpr);
    ctx.restore();

    // Draw 3 Replicas
    for (const r of snap.replicas) {
      const pos = positions[r.id];
      const isPrimary = r.role === 'PRIMARY';
      const isBad = r.role === 'CRASHED' || r.role === 'PARTITIONED';
      const stroke = isBad ? '#F43F5E' : isPrimary ? '#00F0FF' : '#10B981';
      const fill = isBad ? '#230B14' : isPrimary ? '#092033' : '#08201A';

      if (isPrimary) {
        ctx.save();
        const pulse = 36 + Math.sin(this.pulsePhase * 2) * 5;
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.28)';
        ctx.lineWidth = 2 * dpr;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, pulse * dpr, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2.2 * dpr;
      ctx.beginPath();
      ctx.roundRect(pos.x - 60 * dpr, pos.y - 30 * dpr, 120 * dpr, 60 * dpr, 12 * dpr);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F8FAFC';
      ctx.font = `700 ${11 * dpr}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(r.id, pos.x, pos.y - 10 * dpr);

      ctx.fillStyle = stroke;
      ctx.font = `700 ${9.5 * dpr}px "JetBrains Mono", monospace`;
      ctx.fillText(`${r.role} · T${r.term}`, pos.x, pos.y + 5 * dpr);

      ctx.fillStyle = '#94A3B8';
      ctx.font = `500 ${9 * dpr}px "JetBrains Mono", monospace`;
      ctx.fillText(`Commit #${r.commitIndex} · Log ${r.logLength}`, pos.x, pos.y + 19 * dpr);
      ctx.restore();
    }

    // Legend strip
    ctx.save();
    ctx.fillStyle = '#94A3B8';
    ctx.font = `500 ${9.5 * dpr}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.fillText(
      '● PROPOSE (Cyan)   ● APPEND (Violet)   ● ACK/COMMIT (Emerald)   ✕ DROPPED (Rose)',
      14 * dpr,
      h - 12 * dpr,
    );
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // ENGINE 2 DOM: TWO-PHASE PENDING RESERVATION & LINKED-TRANSFER LEDGER
  // ---------------------------------------------------------------------------
  private renderTwoPhaseDom(): void {
    const snap = this.twoPhaseSnap;
    this.twoPhaseBalancedBadge.textContent = snap.invariantBalanced
      ? `INVARIANT: DEBITS == CREDITS (${formatInrPaise(snap.totalCreditsPosted)}) · PASS`
      : 'INVARIANT VIOLATION DETECTED';
    this.hdrLedgerStatus.textContent = snap.invariantBalanced
      ? `BALANCED · ${snap.linkedCommitCount} Splits`
      : 'CHECK FAILED';

    this.twoPhaseAccountsBody.innerHTML = snap.accounts
      .map(
        (acc) => `
        <tr class="hover:bg-slate-900/50">
          <td class="px-3 py-2">
            <div class="font-bold text-slate-100">${escapeHtml(acc.id)}</div>
            <div class="text-[10px] text-slate-400">${escapeHtml(acc.label)}</div>
          </td>
          <td class="px-2.5 py-2 text-right ${acc.debitsPending > 0 ? 'text-amber-300 font-bold' : 'text-slate-500'}">${formatInrPaise(acc.debitsPending)}</td>
          <td class="px-2.5 py-2 text-right text-slate-300">${formatInrPaise(acc.debitsPosted)}</td>
          <td class="px-2.5 py-2 text-right ${acc.creditsPending > 0 ? 'text-cyan-300 font-bold' : 'text-slate-500'}">${formatInrPaise(acc.creditsPending)}</td>
          <td class="px-2.5 py-2 text-right text-emerald-300">${formatInrPaise(acc.creditsPosted)}</td>
          <td class="px-3 py-2 text-right font-bold ${acc.availableBalance >= 0 ? 'text-cyan-200' : 'text-slate-400'}">${formatInrPaise(acc.availableBalance)}</td>
        </tr>`,
      )
      .join('');

    this.twoPhaseAuthList.innerHTML = snap.authorizations
      .slice(0, 6)
      .map((a) => {
        const pct = a.status === 'PENDING' ? Math.max(0, Math.min(100, (a.remainingMs / a.timeoutMs) * 100)) : 0;
        const statusCls =
          a.status === 'PENDING'
            ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
            : a.status === 'POST_PENDING'
              ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
              : a.status === 'VOID_PENDING'
                ? 'bg-slate-800 text-slate-300 border-slate-600'
                : 'bg-rose-500/20 text-rose-200 border-rose-400/50';

        const splitHtml = a.linkedSplit
          ? `<div class="mt-2 pt-2 border-t border-slate-800 grid grid-cols-3 gap-1.5 font-mono-num text-[10px]">
              <div class="rounded bg-emerald-950/40 px-1.5 py-1 text-emerald-200">97.1% Merch<br/><strong>${formatInrPaise(a.linkedSplit.merchantNetPaise)}</strong></div>
              <div class="rounded bg-cyan-950/40 px-1.5 py-1 text-cyan-200">2.4% Net<br/><strong>${formatInrPaise(a.linkedSplit.interchangePaise)}</strong></div>
              <div class="rounded bg-violet-950/40 px-1.5 py-1 text-violet-200">0.5% Reserve<br/><strong>${formatInrPaise(a.linkedSplit.disputeReservePaise)}</strong></div>
            </div>`
          : '';

        const actionsHtml =
          a.status === 'PENDING'
            ? `
              <div class="mt-2 space-y-1.5">
                <div class="flex items-center justify-between font-mono-num text-[10px] text-amber-300">
                  <span>Auto-Expiry Countdown</span>
                  <span>${(a.remainingMs / 1000).toFixed(1)}s / ${(a.timeoutMs / 1000).toFixed(0)}s</span>
                </div>
                <div class="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
                  <div class="h-full bg-amber-400 transition-all duration-150" style="width:${pct.toFixed(1)}%"></div>
                </div>
                <div class="flex items-center gap-2 pt-1">
                  <button type="button" data-2p-action="capture" data-auth-id="${escapeHtml(a.authId)}" class="flex-1 py-1 px-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/55 text-emerald-200 font-mono-num text-[10.5px] font-bold cursor-pointer">
                    POST /v1/captures (97.1/2.4/0.5%)
                  </button>
                  <button type="button" data-2p-action="void" data-auth-id="${escapeHtml(a.authId)}" class="py-1 px-2.5 rounded-lg bg-slate-800 hover:bg-rose-500/25 border border-slate-700 hover:border-rose-400/50 text-slate-200 font-mono-num text-[10.5px] font-semibold cursor-pointer">
                    Void
                  </button>
                </div>
              </div>`
            : '';

        return `
          <div class="rounded-xl bg-[#0A101C] border border-slate-800 p-2.5">
            <div class="flex items-center justify-between gap-2 font-mono-num text-xs">
              <span class="font-bold text-white">${escapeHtml(a.authId)} · ${formatInrPaise(a.amountPaise)}</span>
              <span class="px-2 py-0.5 rounded border text-[10px] font-bold ${statusCls}">${a.status}</span>
            </div>
            <div class="font-mono-num text-[10px] text-slate-400 mt-0.5">${escapeHtml(a.cardholderAccountId)} → ${escapeHtml(a.merchantAccountId)}</div>
            ${actionsHtml}
            ${splitHtml}
          </div>`;
      })
      .join('');
  }

  // ---------------------------------------------------------------------------
  // ENGINE 3 DOM & SVG: DURABLE DISPUTE & CHARGEBACK SAGA FSM
  // ---------------------------------------------------------------------------
  private renderSagaDom(): void {
    const s = this.sagaSnap;
    this.hdrSagaState.textContent = s.state;
    this.sagaSlaBadge.textContent =
      s.state === 'PROVISIONAL_CREDIT_ISSUED'
        ? `Representment SLA: ${(s.slaRemainingMs / 1000).toFixed(1)}s remaining`
        : `Saga ${s.sagaId} · State: ${s.state}`;

    const activeIdx = SAGA_STATES_ORDER.indexOf(s.state);

    // Interactive animated SVG FSM
    const nodes: Array<{ state: SagaState; label: string; x: number; y: number }> = [
      { state: 'AUTHORIZED', label: 'AUTHORIZED', x: 20, y: 58 },
      { state: 'DISPUTE_OPENED', label: 'DISPUTE OPENED', x: 162, y: 58 },
      { state: 'PROVISIONAL_CREDIT_ISSUED', label: 'PROVISIONAL CREDIT', x: 314, y: 58 },
      { state: 'EVIDENCE_SUBMITTED', label: 'EVIDENCE SENT', x: 486, y: 58 },
      { state: 'REPRESENTMENT_REVIEW', label: 'REPRESENTMENT', x: 638, y: 58 },
      { state: 'MERCHANT_WIN', label: 'MERCHANT WIN', x: 805, y: 18 },
      { state: 'CHARGEBACK_FINAL', label: 'CHARGEBACK FINAL', x: 805, y: 98 },
    ];

    const bw = 128;
    const bh = 46;

    const svgNodes = nodes
      .map((n, idx) => {
        const isCurrent = n.state === s.state;
        const isPassed =
          idx < activeIdx &&
          !(s.state === 'CHARGEBACK_FINAL' && n.state === 'MERCHANT_WIN') &&
          !(s.state === 'MERCHANT_WIN' && n.state === 'CHARGEBACK_FINAL');
        const stroke = isCurrent
          ? n.state === 'CHARGEBACK_FINAL'
            ? '#F43F5E'
            : n.state === 'MERCHANT_WIN'
              ? '#10B981'
              : '#00F0FF'
          : isPassed
            ? '#8B5CF6'
            : '#334155';
        const fill = isCurrent ? '#0E2438' : isPassed ? '#15112B' : '#0A101C';
        const textClr = isCurrent ? '#FFFFFF' : isPassed ? '#DDD6FE' : '#94A3B8';

        return `
          <g>
            ${
              isCurrent
                ? `<rect x="${n.x - 4}" y="${n.y - 4}" width="${bw + 8}" height="${bh + 8}" rx="12" fill="none" stroke="${stroke}" stroke-opacity="0.45" stroke-width="2" />`
                : ''
            }
            <rect x="${n.x}" y="${n.y}" width="${bw}" height="${bh}" rx="9" fill="${fill}" stroke="${stroke}" stroke-width="${isCurrent ? 2.2 : 1.3}" />
            <text x="${n.x + bw / 2}" y="${n.y + 21}" text-anchor="middle" fill="${textClr}" font-family="JetBrains Mono, monospace" font-size="9.5" font-weight="700">${n.label}</text>
            <text x="${n.x + bw / 2}" y="${n.y + 36}" text-anchor="middle" fill="${isCurrent ? stroke : '#64748B'}" font-family="JetBrains Mono, monospace" font-size="8.5">${
              isCurrent ? '● ACTIVE' : isPassed ? '✓ COMMITTED' : 'PENDING'
            }</text>
          </g>`;
      })
      .join('');

    this.sagaSvgWrap.innerHTML = `
      <svg viewBox="0 0 956 160" class="w-full min-w-[740px] h-[155px] block" role="img" aria-label="Durable Dispute Saga FSM">
        <defs>
          <marker id="saga-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M 0 1 L 9 5 L 0 9 z" fill="#38BDF8" />
          </marker>
        </defs>
        <line x1="148" y1="81" x2="158" y2="81" stroke="#38BDF8" stroke-width="2" marker-end="url(#saga-arr)" />
        <line x1="290" y1="81" x2="310" y2="81" stroke="#38BDF8" stroke-width="2" marker-end="url(#saga-arr)" />
        <line x1="442" y1="81" x2="482" y2="81" stroke="#38BDF8" stroke-width="2" marker-end="url(#saga-arr)" />
        <line x1="614" y1="81" x2="634" y2="81" stroke="#38BDF8" stroke-width="2" marker-end="url(#saga-arr)" />
        <path d="M 766 72 C 785 72, 785 41, 801 41" fill="none" stroke="#10B981" stroke-width="2" marker-end="url(#saga-arr)" />
        <path d="M 766 90 C 785 90, 785 121, 801 121" fill="none" stroke="#F43F5E" stroke-width="2" marker-end="url(#saga-arr)" />
        ${svgNodes}
      </svg>
    `;

    this.sagaKpisEl.innerHTML = `
      <div class="rounded-xl bg-[#070B13] border border-slate-800 p-3">
        <div class="text-[10px] text-slate-400">DISPUTED AMOUNT</div>
        <div class="text-sm font-bold text-white mt-0.5">${formatInrPaise(s.amountPaise)}</div>
        <div class="text-[10px] text-slate-400 mt-1 truncate">${escapeHtml(s.settledTxRef)}</div>
      </div>
      <div class="rounded-xl bg-[#070B13] border border-emerald-500/35 p-3">
        <div class="text-[10px] text-slate-400">PROVISIONAL CREDITS ISSUED</div>
        <div class="text-sm font-bold text-emerald-300 mt-0.5">${s.provisionalCreditsIssuedCount} · 0 Duplicates</div>
        <div class="text-[10px] text-cyan-300 mt-1">${escapeHtml(s.provisionalCreditTxnId ?? 'Not yet issued')}</div>
      </div>
      <div class="rounded-xl bg-[#070B13] border border-violet-500/35 p-3">
        <div class="text-[10px] text-slate-400">CRASH WAL RECOVERIES</div>
        <div class="text-sm font-bold text-violet-300 mt-0.5">${s.crashRecoveries} Clean Replays</div>
        <div class="text-[10px] text-slate-400 mt-1">Idempotent step keys enforced</div>
      </div>
      <div class="rounded-xl bg-[#070B13] border border-slate-800 p-3">
        <div class="text-[10px] text-slate-400">CARDHOLDER / MERCHANT</div>
        <div class="text-xs font-bold text-cyan-200 mt-0.5 truncate">${escapeHtml(s.cardholderId)}</div>
        <div class="text-[10px] text-slate-400 mt-1 truncate">${escapeHtml(s.merchantName)}</div>
      </div>
    `;

    this.sagaWalLogEl.innerHTML = [...s.walSteps]
      .reverse()
      .map(
        (step) => `
        <div class="rounded-lg px-2.5 py-1.5 border ${
          step.replayed
            ? 'bg-rose-950/35 border-rose-500/45 text-rose-100'
            : 'bg-slate-950/80 border-slate-800 text-slate-200'
        }">
          <div class="flex items-center justify-between text-[10px]">
            <span class="font-bold ${step.replayed ? 'text-rose-300' : 'text-violet-300'}">#${step.stepIndex} ${step.state}${step.replayed ? ' (WAL REPLAY)' : ''}</span>
            <span class="text-slate-400">${escapeHtml(step.idempotencyKey)}</span>
          </div>
          <div class="text-[10.5px] text-slate-300 mt-0.5">${escapeHtml(step.action)}</div>
        </div>`,
      )
      .join('');
  }

  // ---------------------------------------------------------------------------
  // ENGINE 4 DOM & 60 FPS CANVASES: GCRA + CODEL ADAPTIVE LOAD SHEDDING
  // ---------------------------------------------------------------------------
  private renderGcraDom(): void {
    const snap = this.gcraCodel.getSnapshot();
    this.hdrTier1P99.textContent = `${snap.tier1P99Ms.toFixed(1)} ms`;
    this.hdrTier1P99.className = 'text-emerald-300 font-bold mt-0.5';

    this.gcraBannerEl.textContent = snap.lastDecisionBanner;
    this.gcraBannerEl.className = snap.codelDropping
      ? 'rounded-xl px-3.5 py-2 bg-amber-950/45 border border-amber-400/55 font-mono-num text-xs text-amber-200'
      : 'rounded-xl px-3.5 py-2 bg-emerald-950/35 border border-emerald-500/40 font-mono-num text-xs text-emerald-200';

    this.gcraSurgeBtn.textContent = snap.surgeActive
      ? `⚡ 10x Surge Active (${(snap.surgeRemainingMs / 1000).toFixed(1)}s)`
      : '⚡ Trigger 10x Flash-Sale Surge';

    this.gcraMerchantsEl.innerHTML = snap.merchants
      .map(
        (m) => `
        <div class="rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2 flex items-center justify-between gap-2">
          <div>
            <div class="font-bold text-white">${escapeHtml(m.merchantKey)}</div>
            <div class="text-[10px] text-slate-400">O(1) TAT: <span class="text-cyan-300">${m.tatMs}ms</span> · τ=${m.delayToleranceMs}ms</div>
          </div>
          <div class="text-right">
            <div class="text-emerald-300 font-bold">${m.accepted} OK</div>
            <div class="text-rose-300 text-[10px]">${m.limited} 429</div>
          </div>
        </div>`,
      )
      .join('');

    this.gcraMetricsEl.innerHTML = `
      <div class="rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2">
        <div class="text-[10px] text-slate-400">QUEUE SOJOURN</div>
        <div class="font-bold mt-0.5 ${snap.codelDropping ? 'text-rose-300' : 'text-cyan-300'}">${snap.currentSojournMs.toFixed(1)} ms (target 10ms)</div>
      </div>
      <div class="rounded-xl bg-[#070B13] border border-emerald-500/35 px-3 py-2">
        <div class="text-[10px] text-slate-400">TIER-1 CAPTURE p99</div>
        <div class="font-bold text-emerald-300 mt-0.5">${snap.tier1P99Ms.toFixed(1)} ms (&lt;18ms SLA)</div>
      </div>
      <div class="rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2">
        <div class="text-[10px] text-slate-400">TIER-1 ADMITTED</div>
        <div class="font-bold text-cyan-200 mt-0.5">${snap.tier1AdmittedCount.toLocaleString('en-IN')} tx</div>
      </div>
      <div class="rounded-xl bg-[#070B13] border border-amber-500/35 px-3 py-2">
        <div class="text-[10px] text-slate-400">TIER-3 SHED (HTTP 503)</div>
        <div class="font-bold text-amber-300 mt-0.5">${snap.tier3ShedCount.toLocaleString('en-IN')} shed</div>
      </div>
    `;
  }

  private drawGcraCanvas(snap: GcraCodelSnapshot): void {
    const canvas = this.gcraCanvas;
    const ctx = canvas.getContext('2d');
    if (!ctx || canvas.width === 0 || canvas.height === 0) return;

    const w = canvas.width;
    const h = canvas.height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#04070D';
    ctx.fillRect(0, 0, w, h);

    const samples = snap.arrivals;
    if (samples.length < 2) return;

    const padL = 36 * dpr;
    const padR = 14 * dpr;
    const padT = 16 * dpr;
    const padB = 24 * dpr;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    // Horizontal grid
    ctx.strokeStyle = 'rgba(148,163,184,0.12)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = padT + (plotH * i) / 4;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
    }

    // Plot TAT - Actual delta (burst headroom vs limit)
    const deltas = samples.map((s) => s.tatMs - s.actualMs);
    const maxDelta = Math.max(320, ...deltas);
    const minDelta = -60;
    const mapY = (val: number) =>
      padT + plotH - ((val - minDelta) / (maxDelta - minDelta)) * plotH;

    // Delay Tolerance τ = 240ms dashed ceiling
    const tauY = mapY(240);
    ctx.save();
    ctx.setLineDash([6 * dpr, 5 * dpr]);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
    ctx.lineWidth = 1.5 * dpr;
    ctx.beginPath();
    ctx.moveTo(padL, tauY);
    ctx.lineTo(w - padR, tauY);
    ctx.stroke();
    ctx.fillStyle = '#FBBF24';
    ctx.font = `600 ${9 * dpr}px "JetBrains Mono", monospace`;
    ctx.fillText('Burst Ceiling τ (240ms)', padL + 6 * dpr, tauY - 5 * dpr);
    ctx.restore();

    // TAT Staircase Line
    ctx.save();
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2 * dpr;
    ctx.beginPath();
    samples.forEach((s, idx) => {
      const x = padL + (idx / (samples.length - 1)) * plotW;
      const y = mapY(s.tatMs - s.actualMs);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();

    // Arrival Dots
    samples.forEach((s, idx) => {
      const x = padL + (idx / (samples.length - 1)) * plotW;
      const y = mapY(s.tatMs - s.actualMs);
      ctx.beginPath();
      ctx.fillStyle = s.admitted ? '#00F0FF' : '#F43F5E';
      ctx.arc(x, y, (s.admitted ? 3 : 4.2) * dpr, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = '#64748B';
    ctx.font = `500 ${9 * dpr}px "JetBrains Mono", monospace`;
    ctx.fillText('TAT - Arrival (ms)', padL, h - 7 * dpr);
  }

  private drawCodelCanvas(snap: GcraCodelSnapshot): void {
    const canvas = this.codelCanvas;
    const ctx = canvas.getContext('2d');
    if (!ctx || canvas.width === 0 || canvas.height === 0) return;

    const w = canvas.width;
    const h = canvas.height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#04070D';
    ctx.fillRect(0, 0, w, h);

    const hist = snap.codelHistory;
    if (hist.length < 2) return;

    const padL = 36 * dpr;
    const padR = 14 * dpr;
    const padT = 16 * dpr;
    const padB = 24 * dpr;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const maxMs = 30;
    const mapY = (ms: number) => padT + plotH - (Math.min(maxMs, ms) / maxMs) * plotH;

    // Shedding background bars for Tier-3 HTTP 503
    hist.forEach((pt, idx) => {
      if (!pt.dropping) return;
      const x = padL + (idx / (hist.length - 1)) * plotW;
      const barW = Math.max(4 * dpr, plotW / hist.length);
      ctx.fillStyle = 'rgba(244, 63, 94, 0.22)';
      ctx.fillRect(x - barW / 2, padT, barW, plotH);
    });

    // 10ms CoDel Sojourn Target dashed line
    const targetY = mapY(10);
    ctx.save();
    ctx.setLineDash([6 * dpr, 5 * dpr]);
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.85)';
    ctx.lineWidth = 1.5 * dpr;
    ctx.beginPath();
    ctx.moveTo(padL, targetY);
    ctx.lineTo(w - padR, targetY);
    ctx.stroke();
    ctx.fillStyle = '#FB7185';
    ctx.font = `600 ${9 * dpr}px "JetBrains Mono", monospace`;
    ctx.fillText('CoDel Sojourn Limit (10ms)', padL + 6 * dpr, targetY - 5 * dpr);
    ctx.restore();

    // Sojourn Curve (Amber)
    ctx.save();
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2.2 * dpr;
    ctx.beginPath();
    hist.forEach((pt, idx) => {
      const x = padL + (idx / (hist.length - 1)) * plotW;
      const y = mapY(pt.sojournMs);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();

    // Tier-1 p99 Curve (Emerald — flat < 18ms!)
    ctx.save();
    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 2.4 * dpr;
    ctx.beginPath();
    hist.forEach((pt, idx) => {
      const x = padL + (idx / (hist.length - 1)) * plotW;
      const y = mapY(pt.tier1P99Ms);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#64748B';
    ctx.font = `500 ${9 * dpr}px "JetBrains Mono", monospace`;
    ctx.fillText('Amber: Queue Sojourn   ·   Emerald: Tier-1 p99 (<18ms)   ·   Red Band: Tier-3 503 Shed', padL, h - 7 * dpr);
  }

  // ---------------------------------------------------------------------------
  // ENGINE 5 DOM & 60 FPS CANVAS: LIVE JEPSEN LINEARIZABILITY SWIMLANE
  // ---------------------------------------------------------------------------
  private renderJepsenDom(): void {
    const snap = this.jepsen.getSnapshot();
    const ok = snap.noNegativeAvailableBalance === 'PASS';

    this.hdrJepsenStatus.textContent = ok ? 'LINEARIZABLE' : 'VIOLATION HALT';
    this.hdrJepsenStatus.className = ok
      ? 'text-emerald-300 font-bold mt-0.5'
      : 'text-rose-400 font-bold mt-0.5';

    this.jepsenBalanceEl.textContent = `Protected Account Balance: ${formatInrPaise(snap.accountBalancePaise)}`;
    this.jepsenBalanceEl.className = ok
      ? 'text-emerald-300 font-bold'
      : 'text-rose-400 font-bold';

    this.jepsenRaceBtn.textContent = snap.raceBugInjected
      ? 'Race Bug Active — Execution Halted'
      : 'Inject Intentional Race Bug (Test Verifier)';

    this.jepsenStatusStrip.innerHTML = `
      <div class="rounded-xl px-3 py-2 border ${ok ? 'bg-emerald-950/35 border-emerald-500/40' : 'bg-rose-950/60 border-rose-500/70'}">
        <div class="text-[9.5px] text-slate-400">NoNegativeAvailableBalance</div>
        <div class="font-bold mt-0.5 ${ok ? 'text-emerald-300' : 'text-rose-300'}">${snap.noNegativeAvailableBalance}</div>
      </div>
      <div class="rounded-xl px-3 py-2 border ${ok ? 'bg-emerald-950/35 border-emerald-500/40' : 'bg-rose-950/60 border-rose-500/70'}">
        <div class="text-[9.5px] text-slate-400">LINEARIZABLE HISTORY</div>
        <div class="font-bold mt-0.5 ${ok ? 'text-emerald-300' : 'text-rose-300'}">${snap.linearizableHistory}</div>
      </div>
      <div class="rounded-xl px-3 py-2 border border-slate-800 bg-[#070B13]">
        <div class="text-[9.5px] text-slate-400">PESSIMISTIC ROW LOCK</div>
        <div class="font-bold mt-0.5 ${snap.pessimisticRowLockEnabled ? 'text-cyan-300' : 'text-rose-400'}">${snap.pessimisticRowLockEnabled ? 'SELECT FOR UPDATE (ON)' : 'DISABLED (RACE BUG!)'}</div>
      </div>
      <div class="rounded-xl px-3 py-2 border border-slate-800 bg-[#070B13]">
        <div class="text-[9.5px] text-slate-400">VERIFIED CONCURRENT OPS</div>
        <div class="font-bold text-slate-100 mt-0.5">${snap.totalVerifiedOps.toLocaleString('en-IN')} ops ${snap.halted ? '· HALTED' : '· LIVE'}</div>
      </div>
    `;

    if (snap.violationDetail) {
      this.jepsenViolationBanner.classList.remove('hidden');
      this.jepsenViolationBanner.textContent = `🚨 ${snap.violationDetail}`;
    } else {
      this.jepsenViolationBanner.classList.add('hidden');
    }
  }

  private drawJepsenCanvas(snap: JepsenSnapshot): void {
    const canvas = this.jepsenCanvas;
    const ctx = canvas.getContext('2d');
    if (!ctx || canvas.width === 0 || canvas.height === 0) return;

    const w = canvas.width;
    const h = canvas.height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#04070D';
    ctx.fillRect(0, 0, w, h);

    const clients = ['Client-1', 'Client-2', 'Client-3', 'Client-4'];
    const padL = 88 * dpr;
    const padR = 20 * dpr;
    const padT = 18 * dpr;
    const padB = 22 * dpr;
    const laneH = (h - padT - padB) / clients.length;
    const plotW = w - padL - padR;

    // Draw 4 swimlanes
    clients.forEach((c, idx) => {
      const y = padT + idx * laneH;
      ctx.fillStyle = idx % 2 === 0 ? 'rgba(15, 23, 42, 0.45)' : 'rgba(7, 11, 19, 0.45)';
      ctx.fillRect(padL, y + 2 * dpr, plotW, laneH - 4 * dpr);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.beginPath();
      ctx.moveTo(padL, y + laneH);
      ctx.lineTo(w - padR, y + laneH);
      ctx.stroke();

      ctx.fillStyle = '#CBD5E1';
      ctx.font = `700 ${10.5 * dpr}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.fillText(c, 14 * dpr, y + laneH * 0.56);
    });

    const ops = snap.operations;
    if (ops.length === 0) return;
    const minT = Math.min(...ops.map((o) => o.invokeMs)) - 20;
    const maxT = Math.max(...ops.map((o) => o.responseMs), minT + 400) + 20;
    const mapX = (t: number) => padL + ((t - minT) / Math.max(1, maxT - minT)) * plotW;

    // If halted on conflict, draw crimson vertical overlap window
    const conflictOps = ops.filter((o) => o.conflicting);
    if (conflictOps.length >= 2) {
      const ovStart = Math.max(conflictOps[0].invokeMs, conflictOps[1].invokeMs);
      const ovEnd = Math.min(conflictOps[0].responseMs, conflictOps[1].responseMs);
      const x1 = mapX(ovStart);
      const x2 = Math.max(x1 + 12 * dpr, mapX(ovEnd));
      ctx.save();
      ctx.fillStyle = 'rgba(244, 63, 94, 0.24)';
      ctx.fillRect(x1, padT, x2 - x1, h - padT - padB);
      ctx.strokeStyle = '#FB7185';
      ctx.lineWidth = 2 * dpr;
      ctx.strokeRect(x1, padT, x2 - x1, h - padT - padB);
      ctx.restore();
    }

    // Draw each operation invoke -> response bar
    for (const op of ops) {
      const laneIdx = clients.indexOf(op.clientId);
      if (laneIdx < 0) continue;
      const yCenter = padT + laneIdx * laneH + laneH * 0.5;
      const x1 = mapX(op.invokeMs);
      const x2 = Math.max(x1 + 26 * dpr, mapX(op.responseMs));
      const barH = 22 * dpr;

      const isConflict = op.conflicting;
      const fill = isConflict
        ? 'rgba(244, 63, 94, 0.82)'
        : op.kind === 'CREDIT'
          ? 'rgba(16, 185, 129, 0.72)'
          : op.kind === 'BALANCE_READ'
            ? 'rgba(139, 92, 246, 0.72)'
            : op.outcome === 'REJECTED_INSUFFICIENT'
              ? 'rgba(245, 158, 11, 0.75)'
              : 'rgba(14, 165, 233, 0.72)';

      ctx.save();
      ctx.fillStyle = fill;
      ctx.strokeStyle = isConflict ? '#FFE4E6' : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = (isConflict ? 2.2 : 1) * dpr;
      ctx.beginPath();
      ctx.roundRect(x1, yCenter - barH / 2, x2 - x1, barH, 5 * dpr);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${8.5 * dpr}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      const label =
        op.kind === 'BALANCE_READ'
          ? 'READ'
          : `${op.kind === 'CREDIT' ? '+' : '-'}₹${Math.round(op.amountPaise / 100000)}k`;
      if (x2 - x1 > 34 * dpr) {
        ctx.fillText(label, (x1 + x2) / 2, yCenter + 3 * dpr);
      }
      ctx.restore();
    }

    ctx.fillStyle = '#64748B';
    ctx.font = `500 ${9 * dpr}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.fillText(
      'Cyan: Debit   ·   Emerald: Credit   ·   Violet: Read   ·   Crimson Highlight: Non-Linearizable Race Overlap',
      padL,
      h - 6 * dpr,
    );
  }

  dispose(): void {
    this.setActive(false);
  }
}
