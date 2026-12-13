import './index.css';
import * as xb from 'xrblocks';
import { onAuthStateChanged, type User } from 'firebase/auth';
import type { HashRingNode } from './engine/consistentHash.ts';
import type {
  ChaosScenario,
  ChargebackDossier,
  GraphEdgeData,
  GraphNodeData,
  KafkaEventRecord,
  TelemetrySnapshot,
  TransactionEvent,
} from './engine/types.ts';
import { auth, logOut, signInWithGoogle } from './lib/firebase.ts';
import { acousticAlerts } from './ui/acousticAlerts.ts';
import { TransactionTopologyGraph, type GraphSelectionEvent } from './ui/graphCanvas.ts';
import { AiLabView } from './ui/views/aiLabView.ts';
import { LedgerView, type LedgerSnapshotPayload } from './ui/views/ledgerView.ts';
import { TelemetryView } from './ui/views/telemetryView.ts';
import { WarRoomView } from './ui/views/warRoomView.ts';
import { AegisXRScene } from './xr/AegisXRScene.ts';

type ActiveTab = 'topology' | 'telemetry' | 'ledger' | 'warroom' | 'spatialxr' | 'ailab';

interface DashboardState {
  telemetry: TelemetrySnapshot;
  history: TelemetrySnapshot[];
  transactions: TransactionEvent[];
  kafkaEvents: KafkaEventRecord[];
  dossiers: ChargebackDossier[];
  ledger: LedgerSnapshotPayload;
  hashRing: HashRingNode[];
  rateLimiter: {
    activeKeys: number;
    totalAllowed: number;
    totalThrottled: number;
    capacity: number;
    refillPerSec: number;
    windowMs: number;
    windowMaxRequests: number;
  };
  graphStats: {
    nodeCount: number;
    edgeCount: number;
    sccCount: number;
    cycleCount: number;
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const SCENARIO_META: Array<{ id: ChaosScenario; label: string; desc: string }> = [
  { id: 'NORMAL_TRAFFIC', label: 'Normal Traffic', desc: 'Baseline 512 TPS global card authorizations' },
  { id: 'DUPLICATE_RETRY_STORM', label: 'Duplicate Retry Storm', desc: 'Tests Redis Idempotency-Key deduplication' },
  { id: 'COLLUSION_FRAUD_RING', label: 'Collusion Fraud Ring', desc: 'Triggers Tarjan SCC wash-trading cycle & alerts' },
  { id: 'CARD_TESTING_BURST', label: 'Card Testing Burst', desc: 'Tests Token Bucket & Sliding Window throttling' },
  { id: 'POSTGRES_REPLICA_FAILOVER', label: 'Shard Replica Failover', desc: 'Marks shard-pg-03 unhealthy & rebalances ring' },
];

class AegisCommandCenter {
  private rootEl: HTMLElement;
  private activeTab: ActiveTab = 'topology';
  private inspectorCollapsed = false;
  private chaosDrawerOpen = false;
  private searchOpen = false;

  private dashboard: DashboardState | null = null;
  private graphNodes: GraphNodeData[] = [];
  private graphEdges: GraphEdgeData[] = [];
  private selectedGraphNode: GraphSelectionEvent | null = null;
  private lastSccCount = 0;

  private topologyGraph: TransactionTopologyGraph | null = null;
  private telemetryView!: TelemetryView;
  private ledgerView!: LedgerView;
  private warRoomView!: WarRoomView;
  private aiLabView!: AiLabView;

  private xrInitialized = false;
  private xrScene: AegisXRScene | null = null;

  private stageTopologyEl!: HTMLElement;
  private stageTelemetryEl!: HTMLElement;
  private stageLedgerEl!: HTMLElement;
  private stageWarRoomEl!: HTMLElement;
  private stageSpatialXrEl!: HTMLElement;
  private stageAiLabEl!: HTMLElement;

  private inspectorDrawerEl!: HTMLElement;
  private inspectorContentEl!: HTMLElement;
  private chaosDrawerEl!: HTMLElement;
  private searchModalEl!: HTMLElement;
  private searchResultsEl!: HTMLElement;
  private searchInputEl!: HTMLInputElement;
  private authBtnEl!: HTMLButtonElement;
  private muteBtnEl!: HTMLButtonElement;

  private ws: WebSocket | null = null;
  private currentUser: User | null = null;

  constructor(rootEl: HTMLElement) {
    this.rootEl = rootEl;
    this.buildShell();
    this.wireViews();
    this.bindGlobalControls();
    this.bindAuth();
    void this.initialLoad();
    this.connectTelemetrySocket();
  }

  private buildShell(): void {
    this.rootEl.innerHTML = `
      <div class="h-screen w-screen flex flex-col bg-[#05070B] text-slate-100 overflow-hidden select-none">
        <!-- TOP KPI TICKER BAR -->
        <header class="h-14 shrink-0 border-b border-cyan-500/20 bg-[#080C14] px-3 flex items-center justify-between gap-2 z-30">
          <div class="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
            <div class="flex items-center gap-2 shrink-0">
              <div class="w-7 h-7 rounded-lg bg-cyan-500/15 border border-cyan-400/50 flex items-center justify-center text-cyan-300 font-mono-num font-bold text-xs">Æ</div>
              <div>
                <div class="text-xs font-bold tracking-wider text-slate-100 leading-none">AEGISPAY <span class="text-cyan-400">AI</span></div>
                <div class="text-[9.5px] font-mono-num text-slate-400 tracking-wide">GATEWAY • LEDGER • SCC</div>
              </div>
            </div>

            <div class="hidden xl:flex items-center gap-1.5 ml-2 pl-2 border-l border-slate-800 font-mono-num text-[11px] whitespace-nowrap min-w-0">
              <div class="px-2 py-1 rounded-md bg-slate-900/90 border border-slate-800 whitespace-nowrap">
                <span class="text-slate-400 text-[10px]">LIVE TPS</span>
                <span id="kpi-tps" class="ml-1 text-cyan-300 font-semibold">—</span>
              </div>
              <div class="px-2 py-1 rounded-md bg-slate-900/90 border border-slate-800 whitespace-nowrap">
                <span class="text-slate-400 text-[10px]">p99 LAT</span>
                <span id="kpi-p99" class="ml-1 text-emerald-300 font-semibold">—</span>
              </div>
              <div class="px-2 py-1 rounded-md bg-slate-900/90 border border-slate-800 whitespace-nowrap">
                <span class="text-slate-400 text-[10px]">CACHE HIT</span>
                <span id="kpi-cache" class="ml-1 text-violet-300 font-semibold">—</span>
              </div>
              <div class="px-2 py-1 rounded-md bg-slate-900/90 border border-slate-800 whitespace-nowrap">
                <span class="text-slate-400 text-[10px]">PREVENTED</span>
                <span id="kpi-prevented" class="ml-1 text-amber-300 font-semibold">—</span>
              </div>
              <div class="px-2 py-1 rounded-md bg-slate-900/90 border border-slate-800 whitespace-nowrap">
                <span class="text-slate-400 text-[10px]">AGENTS</span>
                <span id="kpi-agents" class="ml-1 text-cyan-200 font-semibold">4</span>
              </div>
            </div>
          </div>

          <div class="flex items-center gap-1.5 shrink-0">
            <button type="button" id="btn-cmd-k" class="px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-mono-num text-slate-300 flex items-center gap-1 whitespace-nowrap">
              <span>Search</span>
              <kbd class="px-1 py-0.5 rounded bg-slate-800 text-[10px] text-cyan-300">⌘K</kbd>
            </button>
            <button type="button" id="btn-toggle-chaos" class="px-2.5 py-1.5 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-400/40 text-[11px] font-semibold text-violet-200 whitespace-nowrap">
              Chaos Lab
            </button>
            <button type="button" id="btn-mute-audio" aria-label="Toggle alert sound" class="px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-mono-num text-slate-300 whitespace-nowrap">
              Audio: Muted
            </button>
            <button type="button" id="btn-toggle-inspector" class="px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-slate-300 whitespace-nowrap">
              Inspector
            </button>
            <button type="button" id="btn-google-auth" class="px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 text-[11px] font-semibold text-cyan-200 whitespace-nowrap">
              Sign In
            </button>
          </div>
        </header>

        <!-- MAIN WORKSPACE -->
        <div class="flex-1 min-h-0 flex overflow-hidden relative">
          <!-- LEFT NAVIGATION RAIL -->
          <nav aria-label="Command Center Navigation" class="w-48 lg:w-52 shrink-0 border-r border-cyan-500/15 bg-[#070A11] p-2.5 flex flex-col justify-between">
            <div class="space-y-1">
              ${this.navButton('topology', 'Topology Graph', 'WebGL SCC & Risk')}
              ${this.navButton('telemetry', 'Telemetry & Systems', 'ECharts, Hash & Kafka')}
              ${this.navButton('ledger', 'ACID Ledger', 'Double-Entry & Replay')}
              ${this.navButton('warroom', 'Agentic War Room', 'LangGraph & HITL')}
              ${this.navButton('spatialxr', '3D Spatial XR', 'XR Blocks Vault Arena')}
              ${this.navButton('ailab', 'Gemini AI Lab', 'Grounding & Voice')}
            </div>

            <div class="aegis-panel rounded-lg p-2.5 text-[11px] font-mono-num space-y-1">
              <div class="flex items-center justify-between">
                <span class="text-slate-400">SCENARIO</span>
                <span id="rail-scenario" class="text-cyan-300 truncate max-w-[100px]">NORMAL</span>
              </div>
              <div class="flex items-center justify-between">
                <span class="text-slate-400">LEDGER</span>
                <span id="rail-ledger" class="text-emerald-400">BALANCED</span>
              </div>
              <div class="flex items-center justify-between">
                <span class="text-slate-400">SCC RINGS</span>
                <span id="rail-scc" class="text-rose-400">1</span>
              </div>
            </div>
          </nav>

          <!-- CENTRAL STAGE -->
          <main class="flex-1 min-w-0 min-h-0 relative bg-[#05070B]">
            <!-- Stage 1: Topology -->
            <div id="stage-topology" class="h-full w-full relative">
              <div id="sigma-graph-container" class="h-full w-full"></div>
              <div class="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
                <div class="aegis-panel rounded-xl px-3 py-2 flex flex-wrap items-center gap-2 pointer-events-auto">
                  <button type="button" id="btn-graph-all" class="px-2.5 py-1 rounded-md bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 text-xs font-medium">All Entities</button>
                  <button type="button" id="btn-graph-rings" class="px-2.5 py-1 rounded-md bg-slate-900/90 hover:bg-rose-500/20 border border-slate-700 text-slate-300 text-xs font-medium">SCC Rings Only</button>
                  <button type="button" id="btn-graph-reset" class="px-2.5 py-1 rounded-md bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-medium">Reset View</button>
                  <span id="graph-summary-pill" class="font-mono-num text-[11px] text-slate-400 ml-1">110 nodes • 1 SCC ring</span>
                </div>
                <div class="aegis-panel rounded-xl px-3 py-1.5 flex items-center gap-3 text-[11px] font-mono-num pointer-events-auto">
                  <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-full bg-[#00F0FF] inline-block"></span>Cardholder</span>
                  <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-full bg-[#10B981] inline-block"></span>Merchant</span>
                  <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-full bg-[#7C3AED] inline-block"></span>Device</span>
                  <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-full bg-[#F59E0B] inline-block"></span>IP Subnet</span>
                  <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-full bg-[#EF4444] inline-block"></span>SCC Ring</span>
                </div>
              </div>
            </div>

            <!-- Stage 2: Telemetry -->
            <div id="stage-telemetry" class="h-full w-full hidden"></div>
            <!-- Stage 3: Ledger -->
            <div id="stage-ledger" class="h-full w-full hidden"></div>
            <!-- Stage 4: War Room -->
            <div id="stage-warroom" class="h-full w-full hidden"></div>
            <!-- Stage 5: 3D Spatial XR -->
            <div id="stage-spatialxr" class="h-full w-full relative hidden">
              <canvas id="xb-canvas" class="h-full w-full block"></canvas>
              <div class="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none z-20">
                <div class="aegis-panel rounded-xl px-3.5 py-2 pointer-events-auto">
                  <div class="text-xs font-semibold text-cyan-300">AEGISPAY 3D SPATIAL TOPOLOGY & VAULT ARENA</div>
                  <div class="text-[11px] text-slate-400">Central ACID Vault Core + 6 Consistent Hashing Shard Towers • XR Blocks WebXR Ready</div>
                </div>
                <div class="flex items-center gap-2 pointer-events-auto">
                  <button type="button" id="btn-xr-sim" class="px-3 py-1.5 rounded-lg bg-slate-950/90 hover:bg-slate-900 border border-cyan-400/60 text-cyan-300 text-xs font-semibold shadow-lg">Launch XR Simulator</button>
                  <button type="button" id="btn-xr-ring" class="px-3 py-1.5 rounded-lg bg-slate-950/90 hover:bg-slate-900 border border-rose-400/60 text-rose-300 text-xs font-semibold shadow-lg">Simulate SCC Ring</button>
                </div>
              </div>
            </div>
            <!-- Stage 6: AI Lab -->
            <div id="stage-ailab" class="h-full w-full hidden"></div>

            <!-- CHAOS SIMULATOR DRAWER -->
            <aside id="chaos-drawer" class="hidden absolute top-3 right-3 w-80 aegis-panel-violet rounded-xl p-3.5 z-40 shadow-2xl space-y-2">
              <div class="flex items-center justify-between border-b border-slate-800 pb-2">
                <h3 class="text-xs font-semibold tracking-wide text-violet-300">CHAOS & LOAD SIMULATOR</h3>
                <button type="button" id="btn-close-chaos" class="text-xs text-slate-400 hover:text-slate-200">Close</button>
              </div>
              <div class="space-y-1.5" id="chaos-scenario-list">
                ${SCENARIO_META.map(
                  (s) => `
                  <button type="button" data-chaos="${s.id}" class="chaos-btn w-full text-left p-2 rounded-lg bg-slate-950/85 hover:bg-slate-900 border border-slate-800 hover:border-violet-400/50 transition-colors">
                    <div class="text-xs font-semibold text-slate-100">${escapeHtml(s.label)}</div>
                    <div class="text-[11px] text-slate-400">${escapeHtml(s.desc)}</div>
                  </button>
                `,
                ).join('')}
              </div>
            </aside>
          </main>

          <!-- RIGHT INSPECTOR & AGENTIC TRACE DRAWER -->
          <aside id="inspector-drawer" class="w-80 lg:w-88 shrink-0 border-l border-cyan-500/15 bg-[#070A11] flex flex-col overflow-hidden">
            <div class="px-3.5 py-2.5 border-b border-slate-800 flex items-center justify-between">
              <span class="text-xs font-semibold tracking-wide text-cyan-300">FORENSIC & SHAP INSPECTOR</span>
              <span class="font-mono-num text-[10px] text-slate-500">LIVE ML + GRAPH</span>
            </div>
            <div id="inspector-content" class="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs"></div>
          </aside>
        </div>

        <!-- CMD+K SEARCH MODAL -->
        <div id="cmdk-modal" class="hidden fixed inset-0 z-50 bg-black/75 flex items-start justify-center pt-20 px-4">
          <div class="w-full max-w-xl aegis-panel rounded-xl overflow-hidden shadow-2xl">
            <div class="p-3 border-b border-slate-800 flex items-center gap-2">
              <input id="cmdk-input" type="text" placeholder="Search Snowflake ID, Cardholder (CH-0001), Merchant, Device, or IP..." class="flex-1 bg-transparent text-sm font-mono-num text-slate-100 focus:outline-none" />
              <button type="button" id="btn-close-cmdk" class="px-2 py-1 rounded bg-slate-900 text-xs text-slate-400 hover:text-slate-200">ESC</button>
            </div>
            <div id="cmdk-results" class="max-h-80 overflow-y-auto divide-y divide-slate-800/70"></div>
          </div>
        </div>
      </div>
    `;

    this.stageTopologyEl = this.rootEl.querySelector('#stage-topology')!;
    this.stageTelemetryEl = this.rootEl.querySelector('#stage-telemetry')!;
    this.stageLedgerEl = this.rootEl.querySelector('#stage-ledger')!;
    this.stageWarRoomEl = this.rootEl.querySelector('#stage-warroom')!;
    this.stageSpatialXrEl = this.rootEl.querySelector('#stage-spatialxr')!;
    this.stageAiLabEl = this.rootEl.querySelector('#stage-ailab')!;

    this.inspectorDrawerEl = this.rootEl.querySelector('#inspector-drawer')!;
    this.inspectorContentEl = this.rootEl.querySelector('#inspector-content')!;
    this.chaosDrawerEl = this.rootEl.querySelector('#chaos-drawer')!;
    this.searchModalEl = this.rootEl.querySelector('#cmdk-modal')!;
    this.searchResultsEl = this.rootEl.querySelector('#cmdk-results')!;
    this.searchInputEl = this.rootEl.querySelector('#cmdk-input') as HTMLInputElement;
    this.authBtnEl = this.rootEl.querySelector('#btn-google-auth') as HTMLButtonElement;
    this.muteBtnEl = this.rootEl.querySelector('#btn-mute-audio') as HTMLButtonElement;
  }

  private navButton(tab: ActiveTab, title: string, subtitle: string): string {
    const active = tab === 'topology';
    return `
      <button type="button" data-nav-tab="${tab}" class="nav-tab-btn w-full text-left px-3 py-2 rounded-lg border transition-colors ${
        active
          ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200'
          : 'bg-transparent border-transparent hover:bg-slate-900/80 text-slate-300'
      }">
        <div class="text-xs font-semibold leading-tight">${escapeHtml(title)}</div>
        <div class="text-[10px] text-slate-400 mt-0.5">${escapeHtml(subtitle)}</div>
      </button>
    `;
  }

  private wireViews(): void {
    const sigmaContainer = this.rootEl.querySelector('#sigma-graph-container') as HTMLElement;
    this.topologyGraph = new TransactionTopologyGraph(sigmaContainer, (sel) => {
      this.selectedGraphNode = sel;
      this.renderInspector();
    });

    this.telemetryView = new TelemetryView(async (nodeId) => {
      await fetch('/api/hash-ring/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nodeId }),
      });
      await this.refreshDashboard();
    });
    this.stageTelemetryEl.appendChild(this.telemetryView.root);

    this.ledgerView = new LedgerView(async () => {
      await this.refreshDashboard();
      await this.refreshGraph();
    });
    this.stageLedgerEl.appendChild(this.ledgerView.root);

    this.warRoomView = new WarRoomView(async () => {
      await this.refreshDashboard();
    });
    this.stageWarRoomEl.appendChild(this.warRoomView.root);

    this.aiLabView = new AiLabView();
    this.stageAiLabEl.appendChild(this.aiLabView.root);
  }

  private bindGlobalControls(): void {
    this.rootEl.querySelectorAll('.nav-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.getAttribute('data-nav-tab') as ActiveTab | null;
        if (tab) this.switchTab(tab);
      });
    });

    this.rootEl.querySelector('#btn-graph-all')?.addEventListener('click', () => {
      this.topologyGraph?.setRingOnlyFilter(false);
    });
    this.rootEl.querySelector('#btn-graph-rings')?.addEventListener('click', () => {
      this.topologyGraph?.setRingOnlyFilter(true);
    });
    this.rootEl.querySelector('#btn-graph-reset')?.addEventListener('click', () => {
      this.topologyGraph?.resetCamera();
      this.selectedGraphNode = null;
      this.renderInspector();
    });

    this.rootEl.querySelector('#btn-toggle-inspector')?.addEventListener('click', () => {
      this.inspectorCollapsed = !this.inspectorCollapsed;
      this.inspectorDrawerEl.classList.toggle('hidden', this.inspectorCollapsed);
      this.topologyGraph?.resize();
      this.telemetryView.resize();
    });

    this.rootEl.querySelector('#btn-toggle-chaos')?.addEventListener('click', () => {
      this.chaosDrawerOpen = !this.chaosDrawerOpen;
      this.chaosDrawerEl.classList.toggle('hidden', !this.chaosDrawerOpen);
    });
    this.rootEl.querySelector('#btn-close-chaos')?.addEventListener('click', () => {
      this.chaosDrawerOpen = false;
      this.chaosDrawerEl.classList.add('hidden');
    });

    this.rootEl.querySelectorAll('.chaos-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const scenario = btn.getAttribute('data-chaos') as ChaosScenario | null;
        if (!scenario) return;
        const res = await fetch('/api/chaos/scenario', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ scenario }),
        });
        const data = await res.json();
        if (data.dashboard) {
          this.applyDashboard(data.dashboard as DashboardState);
        }
        await this.refreshGraph();
        this.chaosDrawerOpen = false;
        this.chaosDrawerEl.classList.add('hidden');
      });
    });

    this.muteBtnEl.addEventListener('click', () => {
      acousticAlerts.setMuted(!acousticAlerts.muted);
      this.muteBtnEl.textContent = acousticAlerts.muted ? 'Audio: Muted' : 'Audio: Live';
      if (!acousticAlerts.muted) acousticAlerts.playAlertPing('info');
    });

    this.rootEl.querySelector('#btn-cmd-k')?.addEventListener('click', () => this.toggleSearch(true));
    this.rootEl.querySelector('#btn-close-cmdk')?.addEventListener('click', () => this.toggleSearch(false));
    this.searchInputEl.addEventListener('input', () => this.renderSearchResults());

    window.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        this.toggleSearch(!this.searchOpen);
      } else if (e.key === 'Escape' && this.searchOpen) {
        this.toggleSearch(false);
      }
    });

    this.rootEl.querySelector('#btn-xr-sim')?.addEventListener('click', () => {
      void xb.core?.startSimulator?.();
    });

    this.rootEl.querySelector('#btn-xr-ring')?.addEventListener('click', async () => {
      await fetch('/api/chaos/scenario', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario: 'COLLUSION_FRAUD_RING' }),
      });
      await this.refreshDashboard();
      await this.refreshGraph();
    });

    window.addEventListener('resize', () => {
      this.topologyGraph?.resize();
      this.telemetryView.resize();
      if (this.xrInitialized && this.activeTab === 'spatialxr') {
        const rect = this.stageSpatialXrEl.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          xb.core?.renderer?.setSize(rect.width, rect.height, false);
        }
      }
    });
  }

  private bindAuth(): void {
    this.authBtnEl.addEventListener('click', async () => {
      if (this.currentUser) {
        await logOut();
      } else {
        await signInWithGoogle().catch(() => {});
      }
    });

    onAuthStateChanged(auth, (user) => {
      this.currentUser = user;
      const signedIn = Boolean(user);
      this.authBtnEl.textContent = user ? `Sign Out (${user.email?.split('@')[0] ?? 'User'})` : 'Sign In';
      this.ledgerView.setAuthenticated(signedIn);
      this.warRoomView.setAuthenticated(signedIn);
    });
  }

  private switchTab(tab: ActiveTab): void {
    this.activeTab = tab;
    this.stageTopologyEl.classList.toggle('hidden', tab !== 'topology');
    this.stageTelemetryEl.classList.toggle('hidden', tab !== 'telemetry');
    this.stageLedgerEl.classList.toggle('hidden', tab !== 'ledger');
    this.stageWarRoomEl.classList.toggle('hidden', tab !== 'warroom');
    this.stageSpatialXrEl.classList.toggle('hidden', tab !== 'spatialxr');
    this.stageAiLabEl.classList.toggle('hidden', tab !== 'ailab');

    this.rootEl.querySelectorAll('.nav-tab-btn').forEach((btn) => {
      const active = btn.getAttribute('data-nav-tab') === tab;
      btn.className = `nav-tab-btn w-full text-left px-3 py-2 rounded-lg border transition-colors ${
        active
          ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200'
          : 'bg-transparent border-transparent hover:bg-slate-900/80 text-slate-300'
      }`;
    });

    if (tab === 'topology') {
      requestAnimationFrame(() => this.topologyGraph?.resize());
    } else if (tab === 'telemetry') {
      requestAnimationFrame(() => this.telemetryView.onShow());
    } else if (tab === 'spatialxr') {
      this.ensureXrInitialized();
      this.xrScene?.setActiveInViewport(true);
    }

    if (tab !== 'spatialxr') {
      this.xrScene?.setActiveInViewport(false);
    }
  }

  private ensureXrInitialized(): void {
    if (this.xrInitialized) return;
    this.xrInitialized = true;
    const canvas = this.rootEl.querySelector('#xb-canvas') as HTMLCanvasElement;
    this.xrScene = new AegisXRScene(async () => {
      await fetch('/api/chaos/scenario', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario: 'COLLUSION_FRAUD_RING' }),
      });
      await this.refreshDashboard();
    });

    const options = new xb.Options();
    options.canvas = canvas;
    options.setAppTitle('AegisPay AI');
    options.setAppDescription('Spatial Transaction Topology & Consistent Hashing Arena');
    options.xrButton.enabled = false;
    options.xrButton.alwaysAutostartSimulator = false;
    options.simulator.instructions.enabled = false;
    options.simulator.simulatorSettingsPanel.enabled = false;

    xb.add(this.xrScene);
    void xb.init(options).then(() => {
      const rect = this.stageSpatialXrEl.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        xb.core?.renderer?.setSize(rect.width, rect.height, false);
      }
      this.syncXrScene();
    });
  }

  private async initialLoad(): Promise<void> {
    await Promise.all([this.refreshDashboard(), this.refreshGraph()]);
  }

  private async refreshDashboard(): Promise<void> {
    const res = await fetch('/api/dashboard');
    if (!res.ok) return;
    const data = (await res.json()) as DashboardState;
    this.applyDashboard(data);
  }

  private async refreshGraph(): Promise<void> {
    const res = await fetch('/api/graph');
    if (!res.ok) return;
    const data = (await res.json()) as {
      nodes: GraphNodeData[];
      edges: GraphEdgeData[];
      sccs: string[][];
    };
    this.graphNodes = data.nodes;
    this.graphEdges = data.edges;
    this.topologyGraph?.updateData(data.nodes, data.edges);
    const pill = this.rootEl.querySelector('#graph-summary-pill');
    if (pill) {
      pill.textContent = `${data.nodes.length} nodes • ${data.edges.length} edges • ${data.sccs.length} SCC ring(s)`;
    }
  }

  private applyDashboard(data: DashboardState): void {
    this.dashboard = data;
    const t = data.telemetry;

    if (t.sccRingCount > this.lastSccCount && this.lastSccCount > 0) {
      acousticAlerts.playAlertPing('critical');
    }
    this.lastSccCount = t.sccRingCount;

    const setText = (id: string, val: string) => {
      const el = this.rootEl.querySelector(id);
      if (el) el.textContent = val;
    };
    setText('#kpi-tps', `${t.liveTps}`);
    setText('#kpi-p99', `${t.p99LatencyMs.toFixed(1)}ms`);
    setText('#kpi-cache', `${t.cacheHitRatePct.toFixed(1)}%`);
    setText('#kpi-prevented', `$${t.preventedFraudUsd.toLocaleString()}`);
    setText('#kpi-agents', `${t.activeAgents}`);
    setText('#rail-scenario', t.scenario.replace(/_/g, ' '));
    setText('#rail-ledger', t.ledgerBalanced ? 'BALANCED' : 'ALERT');
    setText('#rail-scc', String(t.sccRingCount));

    this.telemetryView.update({
      telemetry: t,
      history: data.history,
      hashRing: data.hashRing,
      rateLimiter: data.rateLimiter,
      kafkaEvents: data.kafkaEvents,
      recentSnowflakeIds: data.transactions.map((tx) => tx.snowflakeId),
    });

    this.ledgerView.update(data.ledger);
    this.warRoomView.update(data.dossiers, data.transactions);
    this.syncXrScene();
    this.renderInspector();
  }

  private syncXrScene(): void {
    if (!this.xrScene || !this.dashboard) return;
    this.xrScene.updateFromTelemetry({
      tps: this.dashboard.telemetry.liveTps,
      p99Ms: this.dashboard.telemetry.p99LatencyMs,
      sccRings: this.dashboard.telemetry.sccRingCount,
      balanced: this.dashboard.telemetry.ledgerBalanced,
      shards: this.dashboard.hashRing,
    });
  }

  private connectTelemetrySocket(): void {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}/ws/telemetry`);
    this.ws = ws;

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data) as {
          type: 'snapshot' | 'tick';
          payload?: DashboardState;
          telemetry?: TelemetrySnapshot;
          latestTransaction?: TransactionEvent;
          latestKafka?: KafkaEventRecord;
          latestDossier?: ChargebackDossier;
          hashRing?: HashRingNode[];
          rateLimiter?: DashboardState['rateLimiter'];
        };
        if (msg.type === 'snapshot' && msg.payload) {
          this.applyDashboard(msg.payload);
        } else if (msg.type === 'tick' && this.dashboard && msg.telemetry) {
          this.dashboard.telemetry = msg.telemetry;
          this.dashboard.history = [...this.dashboard.history.slice(-59), msg.telemetry];
          if (msg.latestTransaction) {
            this.dashboard.transactions = [
              msg.latestTransaction,
              ...this.dashboard.transactions.slice(0, 29),
            ];
          }
          if (msg.latestKafka) {
            this.dashboard.kafkaEvents = [
              msg.latestKafka,
              ...this.dashboard.kafkaEvents.slice(0, 24),
            ];
          }
          if (msg.hashRing) this.dashboard.hashRing = msg.hashRing;
          if (msg.rateLimiter) this.dashboard.rateLimiter = msg.rateLimiter;
          this.applyDashboard(this.dashboard);
        }
      } catch {
        // ignore malformed telemetry tick
      }
    };

    ws.onclose = () => {
      if (this.ws === ws) {
        setTimeout(() => this.connectTelemetrySocket(), 2500);
      }
    };
  }

  private inspectorSlotsInitialized = false;

  private ensureInspectorStructure(): void {
    if (this.inspectorSlotsInitialized) return;
    this.inspectorSlotsInitialized = true;
    this.inspectorContentEl.innerHTML = `
      <div id="inspector-node-slot"></div>
      <div class="bg-slate-950/80 border border-slate-800 rounded-lg p-3 space-y-2">
        <div class="text-[11px] font-mono-num text-slate-400">SHORTEST PATH TRACER (BFS)</div>
        <div class="flex gap-1.5">
          <input id="path-from" type="text" value="CH-0001" aria-label="Path source node" class="w-1/2 bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono-num text-[11px] text-slate-100" />
          <input id="path-to" type="text" value="M-VELO-EX" aria-label="Path target node" class="w-1/2 bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono-num text-[11px] text-slate-100" />
        </div>
        <div class="flex gap-1.5">
          <button type="button" id="btn-trace-path" class="flex-1 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 font-mono-num text-[11px]">Trace Hops</button>
          <button type="button" id="btn-clear-path" class="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-slate-400 text-[11px]">Clear</button>
        </div>
        <div id="path-trace-output" class="text-[11px] font-mono-num text-slate-400"></div>
      </div>
      <div id="inspector-ml-slot"></div>
    `;

    this.inspectorContentEl.querySelector('#btn-trace-path')?.addEventListener('click', async () => {
      const from = (this.inspectorContentEl.querySelector('#path-from') as HTMLInputElement).value.trim();
      const to = (this.inspectorContentEl.querySelector('#path-to') as HTMLInputElement).value.trim();
      const outEl = this.inspectorContentEl.querySelector('#path-trace-output')!;
      const res = await fetch(`/api/graph/path?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
      const data = await res.json();
      if (Array.isArray(data.path) && data.path.length > 0) {
        this.topologyGraph?.setHighlightedPath(data.path);
        outEl.innerHTML = `<span class="text-cyan-300">${data.hops} hop(s): ${escapeHtml(data.path.join(' → '))}</span>`;
      } else {
        outEl.innerHTML = `<span class="text-amber-300">No directed path found between nodes.</span>`;
      }
    });

    this.inspectorContentEl.querySelector('#btn-clear-path')?.addEventListener('click', () => {
      this.topologyGraph?.setHighlightedPath([]);
      const outEl = this.inspectorContentEl.querySelector('#path-trace-output');
      if (outEl) outEl.textContent = '';
    });
  }

  private renderInspector(): void {
    this.ensureInspectorStructure();
    const latestTx = this.dashboard?.transactions[0];
    const sel = this.selectedGraphNode;

    if (sel) {
      const pathFrom = this.inspectorContentEl.querySelector('#path-from') as HTMLInputElement | null;
      if (pathFrom) pathFrom.value = sel.node.id;
    }

    const nodeSlot = this.inspectorContentEl.querySelector('#inspector-node-slot')!;
    nodeSlot.innerHTML = `
      <div class="text-[11px] font-mono-num text-slate-400 mb-1.5">SELECTED GRAPH ENTITY</div>
      ${
        sel
          ? `
        <div class="bg-slate-950/85 border border-cyan-500/35 rounded-lg p-3 space-y-2">
          <div class="flex items-center justify-between">
            <span class="font-mono-num font-semibold text-cyan-300">${escapeHtml(sel.node.id)}</span>
            <span class="px-1.5 py-0.5 rounded text-[10px] font-mono-num ${
              sel.node.inFraudRing ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/15 text-emerald-300'
            }">${sel.node.inFraudRing ? `SCC RING #${sel.node.sccId ?? 1}` : sel.node.kind}</span>
          </div>
          <div class="text-slate-300 font-medium">${escapeHtml(sel.node.label)}</div>
          <div class="grid grid-cols-2 gap-1.5 font-mono-num text-[11px]">
            <div class="bg-slate-900 p-1.5 rounded">PageRank: <span class="text-amber-300">${(sel.node.propagatedRisk * 100).toFixed(1)}%</span></div>
            <div class="bg-slate-900 p-1.5 rounded">Louvain: <span class="text-violet-300">C-${sel.node.communityId}</span></div>
            <div class="bg-slate-900 p-1.5 rounded">Volume: <span class="text-slate-100">$${sel.node.volumeUsd.toLocaleString()}</span></div>
            <div class="bg-slate-900 p-1.5 rounded">Links: <span class="text-cyan-300">${sel.neighbors.length}</span></div>
          </div>
        </div>
      `
          : `
        <div class="bg-slate-950/75 border border-slate-800 rounded-lg p-3 text-slate-400">
          Click any node in the WebGL Topology Graph to isolate its ego-subgraph and inspect Tarjan SCC & PageRank risk.
        </div>
      `
      }
    `;

    const mlSlot = this.inspectorContentEl.querySelector('#inspector-ml-slot')!;
    if (!latestTx) {
      mlSlot.innerHTML = '';
      return;
    }

    const shapHtml = latestTx.risk.shapDrivers
      .map((d) => {
        const pct = Math.min(100, Math.round(Math.abs(d.contribution) * 180));
        return `
          <div class="space-y-1">
            <div class="flex justify-between font-mono-num text-[11px]">
              <span class="text-slate-300">${escapeHtml(d.label)}</span>
              <span class="${d.contribution >= 0 ? 'text-rose-300' : 'text-emerald-300'}">${d.contribution >= 0 ? '+' : ''}${d.contribution.toFixed(2)}</span>
            </div>
            <div class="h-1.5 bg-slate-900 rounded-full overflow-hidden">
              <div class="h-full ${d.contribution >= 0 ? 'bg-rose-500' : 'bg-emerald-500'}" style="width:${pct}%"></div>
            </div>
          </div>
        `;
      })
      .join('');

    mlSlot.innerHTML = `
      <div class="bg-slate-950/80 border border-slate-800 rounded-lg p-3 space-y-2">
        <div class="flex items-center justify-between">
          <span class="text-[11px] font-mono-num text-slate-400">LATEST ML & SHAP ENSEMBLE</span>
          <span class="font-mono-num text-[11px] text-cyan-300">${(latestTx.risk.ensembleRiskScore * 100).toFixed(1)}%</span>
        </div>
        <div class="font-mono-num text-[11px] text-slate-300">
          ${escapeHtml(latestTx.cardholderId)} → ${escapeHtml(latestTx.merchantId)} ($${(latestTx.amountCents / 100).toFixed(2)})
        </div>
        <div class="grid grid-cols-2 gap-1.5 font-mono-num text-[10px] text-slate-400">
          <div>IsoForest: <span class="text-slate-200">${latestTx.risk.isolationForestScore.toFixed(2)}</span></div>
          <div>XGBoost: <span class="text-slate-200">${latestTx.risk.xgboostScore.toFixed(2)}</span></div>
        </div>
        <div class="space-y-1.5 pt-1">${shapHtml}</div>
        <button type="button" id="btn-inspector-triage" class="w-full mt-1 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/45 text-violet-200 text-xs font-semibold">
          Run Agentic Triage in War Room
        </button>
      </div>
    `;

    mlSlot.querySelector('#btn-inspector-triage')?.addEventListener('click', async () => {
      this.switchTab('warroom');
      await this.warRoomView.runTriage(latestTx.snowflakeId);
    });
  }

  private toggleSearch(open: boolean): void {
    this.searchOpen = open;
    this.searchModalEl.classList.toggle('hidden', !open);
    if (open) {
      this.searchInputEl.focus();
      this.searchInputEl.select();
      this.renderSearchResults();
    }
  }

  private renderSearchResults(): void {
    const q = this.searchInputEl.value.trim().toLowerCase();
    const txMatches = (this.dashboard?.transactions ?? [])
      .filter(
        (t) =>
          !q ||
          t.snowflakeId.toLowerCase().includes(q) ||
          t.cardholderId.toLowerCase().includes(q) ||
          t.merchantId.toLowerCase().includes(q) ||
          t.deviceId.toLowerCase().includes(q),
      )
      .slice(0, 6);

    const nodeMatches = this.graphNodes
      .filter((n) => !q || n.id.toLowerCase().includes(q) || n.label.toLowerCase().includes(q))
      .slice(0, 6);

    const items: string[] = [];
    for (const n of nodeMatches) {
      items.push(`
        <button type="button" data-search-node="${escapeHtml(n.id)}" class="search-node-btn w-full text-left px-3.5 py-2.5 hover:bg-slate-900 flex items-center justify-between text-xs font-mono-num">
          <span><span class="text-cyan-300 font-semibold">${escapeHtml(n.id)}</span> <span class="text-slate-400 ml-1">${escapeHtml(n.label)}</span></span>
          <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">${escapeHtml(n.kind)}</span>
        </button>
      `);
    }
    for (const t of txMatches) {
      items.push(`
        <button type="button" data-search-tx="${escapeHtml(t.snowflakeId)}" class="search-tx-btn w-full text-left px-3.5 py-2.5 hover:bg-slate-900 flex items-center justify-between text-xs font-mono-num">
          <span><span class="text-violet-300 font-semibold">TX ${escapeHtml(t.snowflakeId)}</span> <span class="text-slate-400 ml-1">${escapeHtml(t.cardholderId)} → ${escapeHtml(t.merchantId)}</span></span>
          <span class="text-[10px] text-emerald-300">$${(t.amountCents / 100).toFixed(2)}</span>
        </button>
      `);
    }

    this.searchResultsEl.innerHTML =
      items.join('') ||
      `<div class="px-4 py-6 text-center text-xs text-slate-500">No matching entities or Snowflake transactions found.</div>`;

    this.searchResultsEl.querySelectorAll('.search-node-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-search-node');
        this.toggleSearch(false);
        this.switchTab('topology');
        if (id) this.topologyGraph?.selectNode(id);
      });
    });

    this.searchResultsEl.querySelectorAll('.search-tx-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-search-tx');
        this.toggleSearch(false);
        this.switchTab('warroom');
        if (id) await this.warRoomView.runTriage(id);
      });
    });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const root = document.getElementById('root');
  if (root) {
    new AegisCommandCenter(root);
  }
});
