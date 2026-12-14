import './index.css';
import * as xb from 'xrblocks';
import type { HashRingNode } from './engine/consistentHash.ts';
import type {
  BlockedCardRecord,
  ChaosScenario,
  ChargebackDossier,
  GraphEdgeData,
  GraphNodeData,
  Iso8583WirePair,
  KafkaEventRecord,
  RaftQuorumState,
  TelemetrySnapshot,
  TimeTravelFrame,
  TransactionEvent,
  ZkpVerificationResult,
} from './engine/types.ts';
import {
  computeCounterfactualBoundary,
  type CompiledPolicyRule,
} from './engine/ruleEngine.ts';
import type {
  BanditPolicyState,
  GraphSagePoint,
  MlOpsGovernanceState,
  TransactionDnaAnalysis,
} from './engine/deepMlEngine.ts';
import { scoreTransactionRisk } from './engine/mlScorer.ts';
import { acousticAlerts } from './ui/acousticAlerts.ts';
import { TransactionTopologyGraph, type GraphSelectionEvent } from './ui/graphCanvas.ts';
import { AiLabView } from './ui/views/aiLabView.ts';
import { BiometricsLabView } from './ui/views/biometricsLabView.ts';
import { DeepMlOpsView } from './ui/views/deepMlOpsView.ts';
import { LedgerView, type LedgerSnapshotPayload } from './ui/views/ledgerView.ts';
import { RuleStudioView } from './ui/views/ruleStudioView.ts';
import { TelemetryView } from './ui/views/telemetryView.ts';
import { WarRoomView } from './ui/views/warRoomView.ts';
import { ThreatDefenseView } from './ui/views/threatDefenseView.ts';
import { HomePresentationController } from './ui/homePresentation.ts';
import { AegisXRScene } from './xr/AegisXRScene.ts';
import { VaultArena3D, type Arena3DSelection } from './xr/VaultArena3D.ts';

type CanvasVizMode = '2d' | '3d';
type DeviceViewMode = 'desktop' | 'tablet' | 'ipad' | 'iphone' | 'mobile';

interface OperatorSession {
  userId: string;
  fullName: string;
  role: string;
}

type ActiveTab =
  | 'topology'
  | 'deepml'
  | 'biometrics'
  | 'rulestudio'
  | 'telemetry'
  | 'ledger'
  | 'warroom'
  | 'spatialxr'
  | 'threatdefense'
  | 'ailab';

interface DeepMlSnapshotPayload {
  transactionDna: TransactionDnaAnalysis;
  graphSageEmbeddings: GraphSagePoint[];
  bandit: BanditPolicyState;
  mlops: MlOpsGovernanceState;
}

interface DashboardState {
  telemetry: TelemetrySnapshot;
  history: TelemetrySnapshot[];
  timeTravelFrames?: TimeTravelFrame[];
  transactions: TransactionEvent[];
  flaggedTransactions?: TransactionEvent[];
  blockedCards?: BlockedCardRecord[];
  iso8583Frames?: Iso8583WirePair[];
  raftQuorum?: RaftQuorumState;
  kafkaEvents: KafkaEventRecord[];
  dossiers: ChargebackDossier[];
  rules?: CompiledPolicyRule[];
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
  deepMl?: DeepMlSnapshotPayload;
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
  { id: 'NORMAL_TRAFFIC', label: 'Normal Global Traffic', desc: 'Baseline 512 TPS multi-region card authorizations' },
  { id: 'DUPLICATE_RETRY_STORM', label: 'Duplicate Retry Storm', desc: 'Tests idempotency-key deduplication under retries' },
  { id: 'COLLUSION_FRAUD_RING', label: 'Collusion Fraud Ring', desc: 'Triggers circular wash-trading detection & alerts' },
  { id: 'CARD_TESTING_BURST', label: 'Card-Testing Burst', desc: 'Tests rate-limit throttling & impossible travel checks' },
  { id: 'ADVERSARIAL_SMURFING', label: 'Threshold-Splitting Smurfing', desc: 'Rapid $790–$950 split structuring caught by sequence model' },
  { id: 'POSTGRES_REPLICA_FAILOVER', label: 'Shard Replica Failover', desc: 'Marks shard-pg-03 offline & rebalances hash ring' },
];

class AegisCommandCenter {
  private rootEl: HTMLElement;
  private activeTab: ActiveTab = 'topology';
  private canvasVizMode: CanvasVizMode = '2d';
  private deviceMode: DeviceViewMode = 'desktop';
  private inspectorTab: 'forensics' | 'copilot' = 'forensics';
  private inspectorCollapsed = false;
  private mobileNavOpen = false;
  private chaosDrawerOpen = false;
  private isoDrawerOpen = false;
  private isoActiveMti: '0200' | '0210' = '0210';
  private isoSelectedTxId: string | null = null;
  private zkpModalTxId: string | null = null;
  private searchOpen = false;

  private dashboard: DashboardState | null = null;
  private timeTravelFrames: TimeTravelFrame[] = [];
  private streamPaused = false;
  private scrubIndex: number | null = null;

  private graphNodes: GraphNodeData[] = [];
  private graphEdges: GraphEdgeData[] = [];
  private selectedGraphNode: GraphSelectionEvent | null = null;
  private selected3DEntity: Arena3DSelection | null = null;
  private selectedDnaOverride: TransactionDnaAnalysis | null = null;
  private lastSccCount = 0;

  private topologyGraph: TransactionTopologyGraph | null = null;
  private vaultArena3D: VaultArena3D | null = null;
  private deepMlOpsView!: DeepMlOpsView;
  private biometricsLabView!: BiometricsLabView;
  private ruleStudioView!: RuleStudioView;
  private telemetryView!: TelemetryView;
  private ledgerView!: LedgerView;
  private warRoomView!: WarRoomView;
  private threatDefenseView!: ThreatDefenseView;
  private aiLabView!: AiLabView;
  private homePresentation: HomePresentationController | null = null;

  private xrInitialized = false;
  private xrScene: AegisXRScene | null = null;

  private outerStageEl!: HTMLElement;
  private authGateEl!: HTMLElement;
  private workspaceShellEl!: HTMLElement;
  private signInModalEl!: HTMLElement;
  private signInFormEl!: HTMLFormElement;
  private signInUserInputEl!: HTMLInputElement;
  private signInPassInputEl!: HTMLInputElement;
  private signInErrorEl!: HTMLElement;
  private leftNavRailEl!: HTMLElement;
  private drawerBackdropEl!: HTMLElement;

  private stageTopologyEl!: HTMLElement;
  private view2dLayerEl!: HTMLElement;
  private view3dLayerEl!: HTMLElement;
  private toolbar2dEl!: HTMLElement;
  private toolbar3dEl!: HTMLElement;
  private stageDeepMlEl!: HTMLElement;
  private stageBiometricsEl!: HTMLElement;
  private stageRuleStudioEl!: HTMLElement;
  private stageTelemetryEl!: HTMLElement;
  private stageLedgerEl!: HTMLElement;
  private stageWarRoomEl!: HTMLElement;
  private stageSpatialXrEl!: HTMLElement;
  private stageThreatDefenseEl!: HTMLElement;
  private stageAiLabEl!: HTMLElement;

  private inspectorDrawerEl!: HTMLElement;
  private inspectorContentEl!: HTMLElement;
  private copilotPanelEl!: HTMLElement;
  private copilotLogEl!: HTMLElement;
  private copilotInputEl!: HTMLInputElement;
  private chaosDrawerEl!: HTMLElement;
  private isoDrawerEl!: HTMLElement;
  private isoDrawerBodyEl!: HTMLElement;
  private zkpModalEl!: HTMLElement;
  private zkpModalBodyEl!: HTMLElement;
  private searchModalEl!: HTMLElement;
  private searchResultsEl!: HTMLElement;
  private searchInputEl!: HTMLInputElement;
  private authBtnEl!: HTMLButtonElement;
  private muteBtnEl!: HTMLButtonElement;

  private timeTravelSliderEl!: HTMLInputElement;
  private timeTravelPlayBtn!: HTMLButtonElement;
  private timeTravelBadgeEl!: HTMLElement;
  private timeTravelSummaryEl!: HTMLElement;

  private ws: WebSocket | null = null;
  private operatorToken: string | null = null;
  private operatorSession: OperatorSession | null = null;

  constructor(rootEl: HTMLElement) {
    this.rootEl = rootEl;
    this.buildShell();
    this.wireViews();
    this.bindGlobalControls();
    this.bindAuth();
    this.syncResponsiveLayout();
  }

  private buildShell(): void {
    this.rootEl.innerHTML = `
      <div id="device-stage-outer" data-device-mode="desktop" data-layout-compact="desktop">
        <div id="app-viewport-frame" class="text-slate-100 select-none">
          <!-- ===============================================================
               PRE-LOGIN ACCESS GATE (Dashboards remain locked until Sign In)
               =============================================================== -->
          <div id="auth-gate-screen" class="h-full w-full flex flex-col bg-[#05070B] overflow-y-auto">
            <header class="sticky top-0 z-30 h-14 shrink-0 border-b border-cyan-500/20 bg-[#080C14]/95 backdrop-blur-md px-4 flex items-center justify-between gap-2">
              <div class="flex items-center gap-2.5 min-w-0">
                <div class="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-400/50 flex items-center justify-center text-cyan-300 font-mono-num font-bold text-xs shrink-0">AP</div>
                <div class="text-sm font-bold tracking-wider text-slate-100 leading-none whitespace-nowrap">AEGIS<span class="text-cyan-400">PAY</span></div>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <select id="gate-device-select" aria-label="Preview Device View" class="bg-slate-900 border border-slate-700 hover:border-cyan-400/50 rounded-lg px-2 py-1.5 text-[11px] font-mono-num text-slate-200 focus:outline-none">
                  <option value="desktop">Desktop</option>
                  <option value="tablet">Tablet</option>
                  <option value="ipad">iPad</option>
                  <option value="iphone">iPhone</option>
                  <option value="mobile">Mobile</option>
                </select>
                <button type="button" id="btn-gate-signin-top" class="px-3.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold tracking-wide transition-colors whitespace-nowrap cursor-pointer">
                  Sign In
                </button>
              </div>
            </header>

            <main class="flex-1 w-full px-4 sm:px-8 py-6 sm:py-8">
              <div class="w-full max-w-6xl mx-auto space-y-8">
                <!-- Hero Panel -->
                <div class="rounded-2xl bg-[#0A101B] border border-cyan-500/20 p-6 sm:p-8 space-y-5 relative overflow-hidden">
                  <div class="space-y-2.5 max-w-3xl">
                    <div class="font-mono-num text-[11px] text-cyan-300 tracking-wide">
                      Financial Operations &amp; Risk Control Center · 30-Page Interactive Deck Included
                    </div>
                    <h1 class="text-2xl sm:text-4xl font-bold tracking-tight text-white leading-tight text-balance">
                      AegisPay Payment Gateway &amp; Fraud Detection Suite
                    </h1>
                    <p class="text-sm text-slate-300 leading-relaxed">
                      Real-time payment routing, double-entry accounting ledger, interactive 2D/3D network topology, split-brain Raft quorum defense, ISO 8583 binary wire inspection, ZK-KYC proofs, and live AI risk engines—built for Desktop, Tablet, iPad, iPhone, and Mobile browsers.
                    </p>
                  </div>

                  <div class="flex flex-wrap items-center gap-3 pt-1">
                    <button type="button" id="btn-gate-signin-hero" class="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-sm font-bold tracking-wide shadow-lg shadow-cyan-500/20 transition-colors whitespace-nowrap cursor-pointer">
                      Sign In to Open Dashboards
                    </button>
                    <button type="button" id="btn-hero-watch-video" class="px-4 py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/45 text-emerald-200 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer">
                      ▶ Watch Demo Video
                    </button>
                    <button type="button" id="btn-hero-open-manual" class="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer">
                      Explore 30-Slide Manual ↓
                    </button>
                    <div class="font-mono-num text-xs text-slate-300 sm:ml-auto">
                      Demo Access: User ID <strong class="text-cyan-300">001</strong> · Password <strong class="text-cyan-300">001</strong>
                    </div>
                  </div>
                </div>

                <!-- 4 Core Pillar Summary Row -->
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div class="rounded-xl bg-[#080D17] border border-slate-800/90 p-4 space-y-1.5">
                    <div class="font-mono-num text-[11px] text-cyan-300 font-semibold">01. Payment Network</div>
                    <div class="text-sm font-semibold text-slate-100">2D Graph &amp; 3D Shards</div>
                    <p class="text-xs text-slate-400 leading-relaxed">Inspect live cardholders, merchants, fraud rings, and 6 Raft shards in 2D and 3D.</p>
                  </div>
                  <div class="rounded-xl bg-[#080D17] border border-slate-800/90 p-4 space-y-1.5">
                    <div class="font-mono-num text-[11px] text-emerald-300 font-semibold">02. Accounting Ledger</div>
                    <div class="text-sm font-semibold text-slate-100">ACID, ISO 8583 &amp; ZK-KYC</div>
                    <p class="text-xs text-slate-400 leading-relaxed">Verify balanced debits/credits, raw hex wire frames, SHA-256 hashes, and zero-PII proofs.</p>
                  </div>
                  <div class="rounded-xl bg-[#080D17] border border-slate-800/90 p-4 space-y-1.5">
                    <div class="font-mono-num text-[11px] text-violet-300 font-semibold">03. Risk &amp; Model Monitor</div>
                    <div class="text-sm font-semibold text-slate-100">Sequence, GraphSAGE &amp; RL</div>
                    <p class="text-xs text-slate-400 leading-relaxed">Explore 8-event DNA attention, cluster embeddings, risk appetite slider, and PSI drift.</p>
                  </div>
                  <div class="rounded-xl bg-[#080D17] border border-slate-800/90 p-4 space-y-1.5">
                    <div class="font-mono-num text-[11px] text-amber-300 font-semibold">04. Policy &amp; SRE Ops</div>
                    <div class="text-sm font-semibold text-slate-100">Rules, Bots &amp; Postmortems</div>
                    <p class="text-xs text-slate-400 leading-relaxed">Backtest rules across 5,000 events, detect bots, inspect receipts, and export SRE reports.</p>
                  </div>
                </div>

                <!-- Live Recorded HD Dashboard Walkthrough Video (Collapsed by default; opens on click) -->
                <section id="home-demo-video" class="scroll-mt-20 rounded-2xl bg-[#0A101B] border border-cyan-500/20 p-5 sm:p-6">
                  <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div class="space-y-1">
                      <div class="font-mono-num text-[11px] text-emerald-300 tracking-wide">
                        HD 720p Screen Recording · 55 Seconds · Ready for LinkedIn &amp; College Demo
                      </div>
                      <h2 class="text-lg sm:text-xl font-bold text-white tracking-tight">
                        Live Dashboard Walkthrough Video
                      </h2>
                      <p class="text-xs sm:text-sm text-slate-400">
                        Click <span class="text-emerald-300 font-semibold">Watch Video</span> to preview AegisPay signing in (<span class="font-mono-num text-slate-200">001 / 001</span>) and touring all dashboards, or download the MP4.
                      </p>
                    </div>
                    <div class="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        id="btn-toggle-demo-video"
                        aria-expanded="false"
                        aria-controls="demo-video-collapsible"
                        class="px-3.5 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 text-xs font-bold tracking-wide transition-colors whitespace-nowrap cursor-pointer"
                      >
                        ▶ Watch Video
                      </button>
                      <button
                        type="button"
                        id="btn-download-demo-mp4"
                        class="px-3.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold tracking-wide transition-colors whitespace-nowrap cursor-pointer"
                      >
                        ↓ Download Video (.mp4)
                      </button>
                    </div>
                  </div>

                  <div id="demo-video-collapsible" class="hidden mt-4 pt-4 border-t border-slate-800/80 space-y-4">
                    <div class="rounded-xl overflow-hidden bg-black border border-slate-800/90 aspect-video w-full">
                      <video
                        id="home-demo-video-player"
                        class="w-full h-full object-contain bg-black"
                        controls
                        preload="none"
                        playsinline
                        poster="/assets/aegispay-demo-poster.jpg"
                      >
                        <source src="/assets/aegispay-demo-walkthrough.mp4" type="video/mp4" />
                        Your browser does not support HTML5 video playback. Use the Download Video (.mp4) button above.
                      </video>
                    </div>

                    <div class="space-y-2">
                      <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num text-slate-400">
                        <span>Jump to Dashboard Feature</span>
                        <span id="demo-video-status" class="text-cyan-300">0:00 / 0:55 · HD MP4</span>
                      </div>
                      <div id="demo-video-chapters" class="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <button type="button" data-video-seek="0" class="demo-chapter-btn text-left px-3 py-2 rounded-lg bg-cyan-500/15 border border-cyan-400/50 text-cyan-200 text-xs transition-colors cursor-pointer">
                          <div class="font-mono-num text-[10px] text-cyan-300">0:00</div>
                          <div class="font-semibold truncate">Home &amp; 30-Slide Deck</div>
                        </button>
                        <button type="button" data-video-seek="4" class="demo-chapter-btn text-left px-3 py-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-slate-300 text-xs transition-colors cursor-pointer">
                          <div class="font-mono-num text-[10px] text-slate-400">0:04</div>
                          <div class="font-semibold truncate">Sign In (001 / 001)</div>
                        </button>
                        <button type="button" data-video-seek="9" class="demo-chapter-btn text-left px-3 py-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-slate-300 text-xs transition-colors cursor-pointer">
                          <div class="font-mono-num text-[10px] text-slate-400">0:09</div>
                          <div class="font-semibold truncate">2D Fraud Network</div>
                        </button>
                        <button type="button" data-video-seek="29" class="demo-chapter-btn text-left px-3 py-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-slate-300 text-xs transition-colors cursor-pointer">
                          <div class="font-mono-num text-[10px] text-slate-400">0:29</div>
                          <div class="font-semibold truncate">Ledger &amp; Split-Brain</div>
                        </button>
                        <button type="button" data-video-seek="33" class="demo-chapter-btn text-left px-3 py-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-slate-300 text-xs transition-colors cursor-pointer">
                          <div class="font-mono-num text-[10px] text-slate-400">0:33</div>
                          <div class="font-semibold truncate">ZK-KYC Proofs</div>
                        </button>
                        <button type="button" data-video-seek="36" class="demo-chapter-btn text-left px-3 py-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-slate-300 text-xs transition-colors cursor-pointer">
                          <div class="font-mono-num text-[10px] text-slate-400">0:36</div>
                          <div class="font-semibold truncate">ISO 8583 Wire Hex</div>
                        </button>
                        <button type="button" data-video-seek="41" class="demo-chapter-btn text-left px-3 py-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-slate-300 text-xs transition-colors cursor-pointer">
                          <div class="font-mono-num text-[10px] text-slate-400">0:41</div>
                          <div class="font-semibold truncate">Live Gauges &amp; CPU/GPU</div>
                        </button>
                        <button type="button" data-video-seek="49" class="demo-chapter-btn text-left px-3 py-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-slate-300 text-xs transition-colors cursor-pointer">
                          <div class="font-mono-num text-[10px] text-slate-400">0:49</div>
                          <div class="font-semibold truncate">AI Monitor &amp; Stress Lab</div>
                        </button>
                      </div>
                    </div>
                  </div>
                </section>

                <!-- 30-Page Interactive PPT Presentation & Downloadable User Manual (PPTX / PDF) -->
                <div id="home-presentation-root" class="scroll-mt-20"></div>

                <!-- Home Page Attribution Footer -->
                <footer class="border-t border-slate-800/90 pt-5 pb-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400">
                  <div class="font-mono-num text-slate-300">
                    AegisPay · Payment Gateway, Double-Entry Ledger &amp; Fraud Defense Suite
                  </div>
                  <div class="font-mono-num text-sm font-semibold text-cyan-300">
                    Made by Ankur Upadhyay
                  </div>
                </footer>
              </div>
            </main>
          </div>

          <!-- ===============================================================
               AUTHENTICATED DASHBOARD WORKSPACE (Unlocked Post Sign-In)
               =============================================================== -->
          <div id="workspace-shell" class="hidden h-full w-full flex flex-col bg-[#05070B] overflow-hidden">
            <!-- TOP KPI TICKER BAR -->
            <header class="h-14 shrink-0 border-b border-cyan-500/20 bg-[#080C14] px-2.5 sm:px-3 flex items-center justify-between gap-2 z-30">
              <div class="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
                <button type="button" id="btn-mobile-menu" aria-label="Open navigation menu" class="hidden items-center justify-center px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-300 text-xs font-mono-num font-bold shrink-0">
                  ☰
                </button>
                <div class="flex items-center gap-2 shrink-0">
                  <div class="w-7 h-7 rounded-lg bg-cyan-500/15 border border-cyan-400/50 flex items-center justify-center text-cyan-300 font-mono-num font-bold text-xs">AP</div>
                  <div id="brand-title-wrap">
                    <div class="text-xs font-bold tracking-wider text-slate-100 leading-none">AEGIS<span class="text-cyan-400">PAY</span></div>
                    <div id="brand-subtitle" class="text-[9.5px] font-mono-num text-slate-400 tracking-wide">PAYMENTS • LEDGER • RISK</div>
                  </div>
                </div>

                <div id="desktop-kpi-bar" class="hidden xl:flex items-center gap-1.5 ml-2 pl-2 border-l border-slate-800 font-mono-num text-[11px] whitespace-nowrap min-w-0">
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
                  <button type="button" id="kpi-sys-hw" title="Open System CPU &amp; GPU Telemetry Monitor" class="px-2 py-1 rounded-md bg-slate-900/90 hover:bg-slate-800 border border-cyan-500/35 whitespace-nowrap transition-colors">
                    <span class="text-slate-400 text-[10px]">CPU/GPU</span>
                    <span id="kpi-hw-val" class="ml-1 text-cyan-300 font-semibold">—</span>
                  </button>
                  <div class="hidden 2xl:block px-2 py-1 rounded-md bg-slate-900/90 border border-cyan-500/30 whitespace-nowrap" title="SHA-256 Ledger Audit Hash">
                    <span class="text-slate-400 text-[10px]">HASH</span>
                    <span id="kpi-merkle" class="ml-1 text-emerald-300 font-semibold">—</span>
                  </div>
                </div>
              </div>

              <div class="flex items-center gap-1.5 shrink-0">
                <select id="device-mode-select" aria-label="Switch Device View" title="Switch layout between Desktop, Tablet, iPad, iPhone, and Mobile" class="bg-slate-900 border border-slate-700 hover:border-cyan-400/50 rounded-lg px-1.5 sm:px-2 py-1.5 text-[11px] font-mono-num text-cyan-200 focus:outline-none">
                  <option value="desktop">Desktop</option>
                  <option value="tablet">Tablet</option>
                  <option value="ipad">iPad</option>
                  <option value="iphone">iPhone</option>
                  <option value="mobile">Mobile</option>
                </select>
                <button type="button" id="btn-cmd-k" class="px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-mono-num text-slate-300 flex items-center gap-1 whitespace-nowrap">
                  <span>Search</span>
                  <kbd id="btn-cmd-k-kbd" class="px-1 py-0.5 rounded bg-slate-800 text-[10px] text-cyan-300">⌘K</kbd>
                </button>
                <button type="button" id="btn-toggle-chaos" class="px-2 py-1.5 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-400/40 text-[11px] font-semibold text-violet-200 whitespace-nowrap">
                  Stress Tests
                </button>
                <button type="button" id="btn-mute-audio" aria-label="Toggle alert sound" class="hidden sm:inline-flex px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-mono-num text-slate-300 whitespace-nowrap">
                  Audio: Muted
                </button>
                <button type="button" id="btn-toggle-inspector" class="px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-slate-300 whitespace-nowrap">
                  Inspector
                </button>
                <button type="button" id="btn-google-auth" class="px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 text-[11px] font-semibold text-cyan-200 whitespace-nowrap">
                  Sign Out
                </button>
              </div>
            </header>

            <!-- COMPACT HORIZONTAL KPI STRIP (Visible on Tablet, iPad, iPhone, Mobile) -->
            <div id="compact-kpi-strip" class="hidden shrink-0 border-b border-slate-800/90 bg-[#070A12] px-2.5 py-1.5 items-center gap-1.5 overflow-x-auto no-scrollbar font-mono-num text-[10.5px] whitespace-nowrap">
              <button type="button" id="btn-mobile-quick-search" class="hidden px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200">Search</button>
              <button type="button" id="btn-mobile-quick-chaos" class="hidden px-2 py-0.5 rounded bg-violet-500/20 border border-violet-400/50 text-violet-200 font-semibold">Stress</button>
              <span class="px-2 py-0.5 rounded bg-slate-900 border border-slate-800">TPS <strong id="mkpi-tps" class="text-cyan-300">—</strong></span>
              <span class="px-2 py-0.5 rounded bg-slate-900 border border-slate-800">p99 <strong id="mkpi-p99" class="text-emerald-300">—</strong></span>
              <span class="px-2 py-0.5 rounded bg-slate-900 border border-slate-800">Saved <strong id="mkpi-prevented" class="text-amber-300">—</strong></span>
              <span class="px-2 py-0.5 rounded bg-slate-900 border border-slate-800">CPU/GPU <strong id="mkpi-hw" class="text-cyan-300">—</strong></span>
              <span class="px-2 py-0.5 rounded bg-slate-900 border border-slate-800">Rings <strong id="mkpi-scc" class="text-rose-400">—</strong></span>
            </div>

            <!-- MAIN WORKSPACE -->
            <div class="flex-1 min-h-0 flex overflow-hidden relative">
              <!-- MOBILE/TABLET DRAWER BACKDROP -->
              <div id="drawer-backdrop" class="hidden absolute inset-0 bg-black/65 z-40"></div>

              <!-- LEFT NAVIGATION RAIL -->
              <nav id="left-nav-rail" aria-label="Workspace Navigation" class="w-48 lg:w-52 shrink-0 border-r border-cyan-500/15 bg-[#070A11] p-2.5 flex flex-col justify-between overflow-y-auto">
                <div class="space-y-1">
                  <div class="flex items-center justify-between px-2 pb-1.5 mb-1 border-b border-slate-800/80 xl:hidden">
                    <span class="font-mono-num text-[10px] text-slate-400">NAVIGATION</span>
                    <button type="button" id="btn-close-mobile-menu" class="text-xs text-slate-400 hover:text-white px-1">✕</button>
                  </div>
                  ${this.navButton('topology', 'Payment Network', '2D Graph & 3D Shards')}
                  ${this.navButton('deepml', 'Risk & Model Monitor', 'Clusters, Policy & Drift')}
                  ${this.navButton('biometrics', 'Bot & Session Check', 'Human vs. Script Test')}
                  ${this.navButton('rulestudio', 'Rule Builder', 'Policy Rules & 5k Test')}
                  ${this.navButton('telemetry', 'System Telemetry', 'Latency, Shards & HW')}
                  ${this.navButton('ledger', 'Accounting Ledger', 'Double-Entry & Retries')}
                  ${this.navButton('warroom', 'Dispute Desk', 'Receipts & Case Review')}
                  ${this.navButton('spatialxr', '3D Shard Map', 'Interactive 3D Vault View')}
                  ${this.navButton('threatdefense', 'Hacker Defense', 'Live Threat & Wall Simulation')}
                  ${this.navButton('ailab', 'Research & Tools', 'Search, Maps & Docs')}
                </div>

                <div class="aegis-panel rounded-lg p-2.5 text-[11px] font-mono-num space-y-1 mt-2">
                  <div class="flex items-center justify-between">
                    <span class="text-slate-400">ANALYST</span>
                    <span id="rail-operator" class="text-cyan-200 truncate max-w-[105px]">Rohan (001)</span>
                  </div>
                  <div class="flex items-center justify-between">
                    <span class="text-slate-400">SCENARIO</span>
                    <span id="rail-scenario" class="text-cyan-300 truncate max-w-[100px]">NORMAL</span>
                  </div>
                  <div class="flex items-center justify-between">
                    <span class="text-slate-400">LEDGER</span>
                    <span id="rail-ledger" class="text-emerald-400">BALANCED</span>
                  </div>
                  <div class="flex items-center justify-between">
                    <span class="text-slate-400">FRAUD RINGS</span>
                    <span id="rail-scc" class="text-rose-400">1</span>
                  </div>
                  <button type="button" id="rail-blocked-jump" class="w-full pt-1 mt-1 border-t border-slate-800/80 flex items-center justify-between hover:text-white transition-colors cursor-pointer">
                    <span class="text-slate-400">BLOCKED CARDS</span>
                    <span id="rail-blocked-cards" class="text-rose-300 font-bold">0</span>
                  </button>
                  <button type="button" id="rail-flagged-jump" class="w-full flex items-center justify-between hover:text-white transition-colors cursor-pointer">
                    <span class="text-slate-400">FLAGGED TX</span>
                    <span id="rail-flagged-tx" class="text-amber-300 font-bold">0</span>
                  </button>
                </div>
              </nav>

              <!-- CENTRAL STAGE -->
              <main class="flex-1 min-w-0 min-h-0 relative bg-[#05070B]">
                <!-- Stage 1: Unified Dual-View Visualizer (2D Network Graph + 3D Shard Vault) -->
                <div id="stage-topology" class="h-full w-full relative bg-[#05070B]">
                  <!-- Layer 1: 2D Forensic Entity Graph -->
                  <div id="view-2d-layer" class="h-full w-full relative">
                    <div id="sigma-graph-container" class="h-full w-full"></div>
                  </div>

                  <!-- Layer 2: 3D Infrastructure & Vault Arena -->
                  <div id="view-3d-layer" class="h-full w-full relative hidden">
                    <canvas id="vault-3d-canvas" data-testid="vault-3d-canvas" class="h-full w-full block"></canvas>

                    <div id="hud-3d-partition-banner" class="hidden pointer-events-none absolute bottom-[68px] left-1/2 -translate-x-1/2 z-20 px-3.5 py-1.5 rounded-lg font-mono-num text-[11px] font-bold text-rose-100 whitespace-nowrap" style="background: rgba(127, 29, 29, 0.92); border: 1px solid rgba(248, 113, 113, 0.78);">
                      SPLIT-BRAIN PARTITION: 4/6 RAFT QUORUM ACTIVE · S4/S5 MINORITY WRITES HALTED
                    </div>

                    <div class="pointer-events-none absolute bottom-3 left-3 right-3 z-20 flex flex-wrap items-end justify-between gap-2">
                      <div id="hud-3d-telemetry" class="pointer-events-auto rounded-xl px-3 py-2 font-mono-num text-[11px] flex flex-wrap items-center gap-2 sm:gap-3" style="background: rgba(13, 18, 28, 0.88); border: 1px solid rgba(0, 240, 255, 0.35);">
                        <div>
                          <div class="text-[9px] text-slate-400">LIVE TPS</div>
                          <div id="hud3d-tps" class="text-cyan-300 font-bold text-xs">—</div>
                        </div>
                        <div class="h-6 w-px bg-slate-700/70"></div>
                        <div>
                          <div class="text-[9px] text-slate-400">p99 LAT</div>
                          <div id="hud3d-p99" class="text-emerald-300 font-bold text-xs">—</div>
                        </div>
                        <div class="h-6 w-px bg-slate-700/70"></div>
                        <div>
                          <div class="text-[9px] text-slate-400">SHARDS</div>
                          <div id="hud3d-shards" class="text-cyan-200 font-bold text-xs">6 / 6</div>
                        </div>
                        <div class="h-6 w-px bg-slate-700/70"></div>
                        <div>
                          <div class="text-[9px] text-slate-400">RINGS</div>
                          <div id="hud3d-scc" class="text-rose-400 font-bold text-xs">1</div>
                        </div>
                        <div class="flex flex-wrap items-center gap-1">
                          <button type="button" data-inspect-3d="VAULT" class="hud3d-pick-btn px-2 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-[10px]">Vault</button>
                          <button type="button" data-inspect-3d="0" class="hud3d-pick-btn px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10px]">S0</button>
                          <button type="button" data-inspect-3d="1" class="hud3d-pick-btn px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10px]">S1</button>
                          <button type="button" data-inspect-3d="2" class="hud3d-pick-btn px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10px]">S2</button>
                          <button type="button" data-inspect-3d="3" class="hud3d-pick-btn px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10px]">S3</button>
                          <button type="button" data-inspect-3d="4" class="hud3d-pick-btn px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10px]">S4</button>
                          <button type="button" data-inspect-3d="5" class="hud3d-pick-btn px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10px]">S5</button>
                        </div>
                      </div>

                      <div class="hidden sm:block rounded-lg px-2.5 py-1.5 font-mono-num text-[10px] text-slate-300 whitespace-nowrap" style="background: rgba(13, 18, 28, 0.85); border: 1px solid rgba(255, 255, 255, 0.14);">
                        Drag: Orbit • Scroll: Zoom • Click Shard/Vault
                      </div>
                    </div>
                  </div>

                  <!-- Unified Top Overlay Bar -->
                  <div class="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none z-20">
                    <div class="flex flex-wrap items-center gap-2 pointer-events-auto">
                      <div id="canvas-mode-switcher" role="tablist" aria-label="Visualization Mode" class="rounded-xl p-1 flex items-center gap-1" style="background: rgba(13, 18, 28, 0.88); border: 1px solid rgba(0, 240, 255, 0.35);">
                        <button type="button" id="btn-mode-2d" role="tab" aria-selected="true" class="px-2.5 py-1 rounded-lg bg-cyan-500/25 border border-cyan-400/60 text-cyan-200 text-[11px] font-semibold whitespace-nowrap transition-colors">
                          2D Payment Graph
                        </button>
                        <button type="button" id="btn-mode-3d" role="tab" aria-selected="false" class="px-2.5 py-1 rounded-lg bg-transparent border border-transparent hover:bg-slate-800/80 text-slate-300 text-[11px] font-semibold whitespace-nowrap transition-colors">
                          3D Shard Vault
                        </button>
                      </div>

                      <div id="toolbar-2d-controls" class="rounded-xl px-2 py-1 flex items-center gap-1.5" style="background: rgba(13, 18, 28, 0.86); border: 1px solid rgba(255, 255, 255, 0.12);">
                        <button type="button" id="btn-graph-all" class="px-2 py-1 rounded-md bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 text-[11px] font-medium whitespace-nowrap">All Entities</button>
                        <button type="button" id="btn-graph-rings" class="px-2 py-1 rounded-md bg-slate-900/90 hover:bg-rose-500/20 border border-slate-700 text-slate-300 text-[11px] font-medium whitespace-nowrap">Fraud Rings</button>
                        <button type="button" id="btn-graph-reset" class="px-2 py-1 rounded-md bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-medium whitespace-nowrap">Reset</button>
                        <span id="graph-summary-pill" class="font-mono-num text-[10.5px] text-slate-400 ml-1 whitespace-nowrap">110N • 1 Ring</span>
                      </div>
                    </div>

                    <div class="pointer-events-auto flex items-center gap-2">
                      <div id="legend-2d-bar" class="hidden md:flex rounded-xl px-2.5 py-1.5 items-center gap-2.5 text-[10.5px] font-mono-num whitespace-nowrap" style="background: rgba(13, 18, 28, 0.86); border: 1px solid rgba(255, 255, 255, 0.12);">
                        <span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-[#00F0FF] inline-block"></span>Cardholder</span>
                        <span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-[#10B981] inline-block"></span>Merchant</span>
                        <span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-[#8B5CF6] inline-block"></span>Device</span>
                        <span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-[#F59E0B] inline-block"></span>IP Subnet</span>
                        <span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-[#EF4444] inline-block"></span>Fraud Ring</span>
                      </div>

                      <div id="toolbar-3d-controls" class="hidden flex flex-wrap items-center gap-1.5">
                        <button type="button" id="btn-3d-partition" class="px-2 py-1 rounded-lg bg-slate-950/90 hover:bg-rose-950/80 border border-rose-400/50 text-rose-200 text-[10.5px] font-semibold whitespace-nowrap">
                          Simulate Network Partition
                        </button>
                        <button type="button" id="btn-xr-ring" class="px-2 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/60 text-rose-200 text-[10.5px] font-semibold whitespace-nowrap">
                          Simulate Fraud Ring
                        </button>
                        <button type="button" id="btn-3d-reset-cam" class="px-2 py-1 rounded-lg bg-slate-950/90 hover:bg-slate-900 border border-slate-700 text-slate-300 text-[10.5px] font-medium whitespace-nowrap">
                          Reset Camera
                        </button>
                        <button type="button" id="btn-xr-sim" class="px-2 py-1 rounded-lg bg-slate-950/90 hover:bg-slate-900 border border-cyan-400/45 text-cyan-300 text-[10.5px] font-medium whitespace-nowrap">
                          WebXR View
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Sub-Stages -->
                <div id="stage-deepml" class="stage-view-panel h-full w-full hidden"></div>
                <div id="stage-biometrics" class="stage-view-panel h-full w-full hidden"></div>
                <div id="stage-rulestudio" class="stage-view-panel h-full w-full hidden"></div>
                <div id="stage-telemetry" class="stage-view-panel h-full w-full hidden"></div>
                <div id="stage-ledger" class="stage-view-panel h-full w-full hidden"></div>
                <div id="stage-warroom" class="stage-view-panel h-full w-full hidden"></div>
                <div id="stage-spatialxr" class="stage-view-panel h-full w-full relative hidden">
                  <canvas id="xb-canvas" class="h-full w-full block"></canvas>
                  <div class="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none z-20">
                    <div class="rounded-xl px-3.5 py-2 pointer-events-auto" style="background: rgba(13, 18, 28, 0.88); border: 1px solid rgba(0, 240, 255, 0.35);">
                      <div class="text-xs font-semibold text-cyan-300">WEBXR HEADSET PREVIEW</div>
                      <div class="text-[11px] text-slate-400">Interactive WebXR Passthrough Simulator</div>
                    </div>
                    <button type="button" id="btn-close-xr-sim" class="pointer-events-auto px-3 py-1.5 rounded-lg bg-slate-950/90 hover:bg-slate-900 border border-cyan-400/60 text-cyan-200 text-xs font-semibold">
                      Return to 3D Vault
                    </button>
                  </div>
                </div>
                <div id="stage-threatdefense" class="stage-view-panel h-full w-full hidden"></div>
                <div id="stage-ailab" class="stage-view-panel h-full w-full hidden"></div>

                <!-- STRESS TEST DRAWER -->
                <aside id="chaos-drawer" class="hidden absolute top-3 right-3 w-80 aegis-panel-violet rounded-xl p-3.5 z-40 shadow-2xl space-y-2.5 max-h-[85%] overflow-y-auto">
                  <div class="flex items-center justify-between border-b border-slate-800 pb-2">
                    <h3 class="text-xs font-semibold tracking-wide text-violet-300">STRESS &amp; CHAOS LAB</h3>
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

                  <div class="border-t border-slate-800 pt-2.5 space-y-2">
                    <div class="font-mono-num text-[10px] text-cyan-300 tracking-wider uppercase">
                      Split-Brain Consensus &amp; SRE Operations
                    </div>
                    <button type="button" id="btn-toggle-partition" class="w-full text-left p-2.5 rounded-lg bg-rose-950/40 hover:bg-rose-950/70 border border-rose-500/45 transition-colors">
                      <div class="flex items-center justify-between gap-2">
                        <span class="text-xs font-semibold text-rose-200">Simulate Network Partition</span>
                        <span id="partition-toggle-badge" class="px-1.5 py-0.5 rounded font-mono-num text-[9.5px] bg-slate-900 border border-slate-700 text-slate-300">OFF</span>
                      </div>
                      <div class="text-[10.5px] text-slate-400 mt-0.5">Severs S4 &amp; S5 with red firewall barriers; halts minority writes while 4/6 Raft quorum stays live.</div>
                    </button>
                    <div id="chaos-quorum-status" class="font-mono-num text-[10.5px] rounded-lg bg-slate-950/85 border border-slate-800 px-2.5 py-1.5 text-emerald-300">
                      Raft Quorum: 6/6 Healthy Mesh · Leader shard-pg-01
                    </div>
                    <button type="button" id="btn-export-postmortem" class="w-full py-2 px-3 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 text-cyan-200 text-xs font-semibold font-mono-num transition-colors">
                      Export Incident Postmortem (.md)
                    </button>
                    <div id="postmortem-export-status" class="hidden font-mono-num text-[10.5px] rounded-lg bg-emerald-950/45 border border-emerald-500/40 px-2.5 py-1.5 text-emerald-200"></div>
                  </div>
                </aside>

                <!-- COLLAPSIBLE BOTTOM ISO 8583 BINARY WIRE INSPECTOR DRAWER -->
                <section id="iso-wire-drawer" aria-label="ISO 8583 Binary Wire Inspector" class="hidden absolute bottom-0 left-0 right-0 z-30 border-t border-cyan-400/45 bg-[#070B13] shadow-2xl flex flex-col" style="height: min(48%, 350px);">
                  <div class="px-3 py-2 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-[#0A101C]">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="font-mono-num text-[11px] font-bold tracking-wider text-cyan-300">ISO 8583 BINARY WIRE INSPECTOR</span>
                      <div class="flex items-center gap-1 bg-slate-950 p-0.5 rounded-md border border-slate-800">
                        <button type="button" id="btn-iso-mti-0200" class="px-2 py-0.5 rounded font-mono-num text-[10.5px] text-slate-300 hover:text-white">MTI 0200 Req</button>
                        <button type="button" id="btn-iso-mti-0210" class="px-2 py-0.5 rounded font-mono-num text-[10.5px] bg-cyan-500/25 border border-cyan-400/50 text-cyan-200 font-semibold">MTI 0210 Resp</button>
                      </div>
                      <select id="iso-tx-select" aria-label="Select ISO 8583 Transaction Frame" class="bg-slate-950 border border-slate-700 rounded px-2 py-0.5 font-mono-num text-[10.5px] text-slate-200 max-w-[230px]"></select>
                    </div>
                    <button type="button" id="btn-close-iso-wire" class="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 font-mono-num text-[10.5px] text-slate-300">Collapse ✕</button>
                  </div>
                  <div id="iso-wire-body" class="flex-1 min-h-0 overflow-y-auto p-3 grid grid-cols-1 lg:grid-cols-12 gap-3 font-mono-num text-[11px]"></div>
                </section>
              </main>

              <!-- RIGHT INSPECTOR & COMMAND ASSISTANT DRAWER -->
              <aside id="inspector-drawer" class="w-80 lg:w-96 shrink-0 border-l border-cyan-500/15 bg-[#070A11] flex flex-col overflow-hidden">
                <div class="px-2.5 py-2 border-b border-slate-800 flex items-center gap-1.5">
                  <button type="button" id="btn-tab-forensics" class="flex-1 px-2 py-1.5 rounded-md bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 text-[11px] font-semibold whitespace-nowrap">
                    Forensics &amp; What-If
                  </button>
                  <button type="button" id="btn-tab-copilot" class="flex-1 px-2 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-semibold whitespace-nowrap">
                    Command Assistant
                  </button>
                  <button type="button" id="btn-close-inspector" aria-label="Close Inspector" class="px-1.5 py-1 rounded bg-slate-900 border border-slate-700 text-slate-400 hover:text-white text-[11px]">✕</button>
                </div>
                <div id="inspector-content" class="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs"></div>
                <div id="copilot-panel" class="hidden flex-1 flex flex-col overflow-hidden p-3 space-y-2.5 text-xs">
                  <div class="text-[11px] text-slate-400">
                    Quick Analyst Operations: <span class="font-mono-num text-cyan-300">isolateGraphNode</span>, <span class="font-mono-num text-cyan-300">runCycleDetection</span>, <span class="font-mono-num text-cyan-300">simulateAttackScenario</span>, <span class="font-mono-num text-cyan-300">compileAndBacktestRule</span>, <span class="font-mono-num text-cyan-300">executeEscrowHold</span>.
                  </div>
                  <div class="flex flex-wrap gap-1.5">
                    <button type="button" data-copilot-cmd="Isolate node CH-0001 on the graph" class="cp-chip px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-cyan-200">Isolate Rohan (CH-0001)</button>
                    <button type="button" data-copilot-cmd="Run Tarjan SCC cycle detection and filter rings only" class="cp-chip px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-rose-200">Scan Fraud Rings</button>
                    <button type="button" data-copilot-cmd="Simulate synthetic identity bust-out collusion ring attack" class="cp-chip px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-violet-200">Simulate Fraud Ring</button>
                    <button type="button" data-copilot-cmd="Compile and backtest rule: Escrow hold >= ₹2,000 on high-risk crypto MCC" class="cp-chip px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-emerald-200">Backtest FX Rule</button>
                    <button type="button" data-copilot-cmd="Execute escrow hold of ₹2400 on CH-0002 at M-VORTEX-FX" class="cp-chip px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-amber-200">Hold ₹2,400 Priya</button>
                  </div>
                  <div id="copilot-log" class="flex-1 overflow-y-auto space-y-2 bg-slate-950/85 border border-slate-800 rounded-lg p-2.5 font-mono-num text-[11px]">
                    <div class="text-slate-400">Command Assistant ready. Type an action or click a shortcut above.</div>
                  </div>
                  <div class="space-y-1.5 pt-1">
                    <div class="flex gap-1.5">
                      <input id="copilot-input" type="text" placeholder="Type a graph, policy, or hold command..." class="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono-num text-slate-100 focus:outline-none focus:border-cyan-400/70" />
                      <button type="button" id="btn-copilot-voice" title="Voice command (Web Speech API)" class="px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs">Mic</button>
                    </div>
                    <div class="flex gap-1.5">
                      <button type="button" id="btn-copilot-gemini" class="flex-1 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 text-xs font-semibold">Run Smart Command</button>
                      <button type="button" id="btn-copilot-local" class="flex-1 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/50 text-violet-200 text-xs font-semibold">Run Instant Tool</button>
                    </div>
                  </div>
                </div>
              </aside>
            </div>

            <!-- BOTTOM TIME-TRAVEL SCRUB BAR -->
            <footer class="h-11 shrink-0 border-t border-cyan-500/20 bg-[#080C14] px-2.5 sm:px-3 flex items-center gap-2 sm:gap-3 z-30 font-mono-num text-[11px]">
              <button type="button" id="btn-tt-play" class="px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-200 text-[11px] font-semibold shrink-0">
                Pause Live
              </button>
              <span id="tt-mode-badge" class="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/45 text-emerald-300 text-[10px] font-bold shrink-0">LIVE</span>
              <div id="tt-slider-wrap" class="flex items-center gap-2 flex-1 sm:flex-none sm:w-44 lg:w-56 min-w-0">
                <span class="hidden sm:inline text-[10px] text-slate-500">REPLAY</span>
                <input id="tt-slider" type="range" min="0" max="0" value="0" aria-label="Time-travel historical telemetry scrubber" class="flex-1 min-w-0 w-full accent-cyan-400 cursor-pointer" />
              </div>
              <div id="tt-summary-wrap" class="flex-1 min-w-0">
                <div id="tt-summary" class="truncate text-slate-300">
                  Streaming live payment telemetry &amp; SHA-256 ledger snapshots...
                </div>
              </div>
              <button type="button" id="btn-toggle-iso-wire" class="px-2.5 py-1 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 text-cyan-200 text-[11px] font-semibold shrink-0 whitespace-nowrap">
                ISO 8583 Wire
              </button>
            </footer>

            <!-- CMD+K SEARCH MODAL -->
            <div id="cmdk-modal" class="hidden fixed inset-0 z-50 bg-black/75 flex items-start justify-center pt-16 sm:pt-20 px-4">
              <div class="w-full max-w-xl aegis-panel rounded-xl overflow-hidden shadow-2xl">
                <div class="p-3 border-b border-slate-800 flex items-center gap-2">
                  <input id="cmdk-input" type="text" placeholder="Search Transaction ID, Cardholder (Rohan Mehta / CH-0001), Merchant, or Device..." class="flex-1 bg-transparent text-sm font-mono-num text-slate-100 focus:outline-none" />
                  <button type="button" id="btn-close-cmdk" class="px-2 py-1 rounded bg-slate-900 text-xs text-slate-400 hover:text-slate-200">ESC</button>
                </div>
                <div id="cmdk-results" class="max-h-80 overflow-y-auto divide-y divide-slate-800/70"></div>
              </div>
            </div>

            <!-- ZK-KYC ZERO-KNOWLEDGE PROOF VERIFICATION MODAL -->
            <div id="zkp-modal" role="dialog" aria-modal="true" aria-labelledby="zkp-modal-title" class="hidden fixed inset-0 z-[65] bg-black/80 flex items-center justify-center p-4">
              <div class="w-full max-w-2xl aegis-panel rounded-2xl border border-emerald-400/45 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
                <div class="px-4 py-3 border-b border-slate-800 bg-[#0A101C] flex items-center justify-between gap-2">
                  <div>
                    <div class="font-mono-num text-[10px] text-emerald-300 tracking-widest uppercase">Zero-Knowledge Compliance Attestation</div>
                    <h2 id="zkp-modal-title" class="text-sm font-bold text-white">ZK-KYC Groth16 Proof Verifier (Zero PII Exposure)</h2>
                  </div>
                  <button type="button" id="btn-close-zkp" class="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300">✕</button>
                </div>
                <div id="zkp-modal-body" class="p-4 overflow-y-auto space-y-3 font-mono-num text-xs"></div>
              </div>
            </div>
          </div>

          <!-- ===============================================================
               POP-UP SIGN-IN MODAL PANEL (User ID: 001 / Password: 001)
               =============================================================== -->
          <div id="signin-modal" role="dialog" aria-modal="true" aria-labelledby="signin-modal-title" class="hidden fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div class="w-full max-w-md aegis-panel-blur rounded-2xl p-6 shadow-2xl border border-cyan-400/40 space-y-5">
              <div class="flex items-start justify-between gap-3">
                <div>
                  <div class="font-mono-num text-[10.5px] text-cyan-300 uppercase tracking-widest">AegisPay Access</div>
                  <h2 id="signin-modal-title" class="text-lg font-bold text-white mt-0.5">Analyst Sign In</h2>
                  <p class="text-xs text-slate-400 mt-1">Sign in to unlock all payment, ledger, fraud, and telemetry dashboards.</p>
                </div>
                <button type="button" id="btn-close-signin" aria-label="Close sign in panel" class="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300">✕</button>
              </div>

              <form id="signin-form" class="space-y-3.5" novalidate>
                <div class="space-y-1">
                  <label for="signin-userid" class="block text-xs font-medium text-slate-200">User ID</label>
                  <input id="signin-userid" name="userId" type="text" autocomplete="username" placeholder="Enter User ID (001)" required class="w-full rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 px-3.5 py-2.5 text-sm font-mono-num text-white focus:outline-none" />
                </div>

                <div class="space-y-1">
                  <label for="signin-password" class="block text-xs font-medium text-slate-200">Password</label>
                  <input id="signin-password" name="password" type="password" autocomplete="current-password" placeholder="Enter Password (001)" required class="w-full rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 px-3.5 py-2.5 text-sm font-mono-num text-white focus:outline-none" />
                </div>

                <div id="signin-error" class="hidden rounded-lg px-3 py-2 bg-rose-500/15 border border-rose-400/50 text-rose-200 text-xs font-mono-num"></div>

                <div class="flex items-center justify-between gap-2 rounded-xl bg-slate-950/90 border border-slate-800 px-3 py-2 text-[11px] font-mono-num text-slate-300">
                  <span>Demo: ID <strong class="text-cyan-300">001</strong> · Pass <strong class="text-cyan-300">001</strong></span>
                  <button type="button" id="btn-fill-demo-creds" class="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-cyan-200 text-[10.5px] font-semibold">Fill 001 / 001</button>
                </div>

                <button type="submit" id="btn-submit-signin" class="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-sm font-bold tracking-wide transition-colors">
                  Sign In to Dashboard
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    `;

    this.outerStageEl = this.rootEl.querySelector('#device-stage-outer')!;
    this.authGateEl = this.rootEl.querySelector('#auth-gate-screen')!;
    this.workspaceShellEl = this.rootEl.querySelector('#workspace-shell')!;
    this.signInModalEl = this.rootEl.querySelector('#signin-modal')!;
    this.signInFormEl = this.rootEl.querySelector('#signin-form') as HTMLFormElement;
    this.signInUserInputEl = this.rootEl.querySelector('#signin-userid') as HTMLInputElement;
    this.signInPassInputEl = this.rootEl.querySelector('#signin-password') as HTMLInputElement;
    this.signInErrorEl = this.rootEl.querySelector('#signin-error')!;
    this.leftNavRailEl = this.rootEl.querySelector('#left-nav-rail')!;
    this.drawerBackdropEl = this.rootEl.querySelector('#drawer-backdrop')!;

    this.stageTopologyEl = this.rootEl.querySelector('#stage-topology')!;
    this.view2dLayerEl = this.rootEl.querySelector('#view-2d-layer')!;
    this.view3dLayerEl = this.rootEl.querySelector('#view-3d-layer')!;
    this.toolbar2dEl = this.rootEl.querySelector('#toolbar-2d-controls')!;
    this.toolbar3dEl = this.rootEl.querySelector('#toolbar-3d-controls')!;
    this.stageDeepMlEl = this.rootEl.querySelector('#stage-deepml')!;
    this.stageBiometricsEl = this.rootEl.querySelector('#stage-biometrics')!;
    this.stageRuleStudioEl = this.rootEl.querySelector('#stage-rulestudio')!;
    this.stageTelemetryEl = this.rootEl.querySelector('#stage-telemetry')!;
    this.stageLedgerEl = this.rootEl.querySelector('#stage-ledger')!;
    this.stageWarRoomEl = this.rootEl.querySelector('#stage-warroom')!;
    this.stageSpatialXrEl = this.rootEl.querySelector('#stage-spatialxr')!;
    this.stageThreatDefenseEl = this.rootEl.querySelector('#stage-threatdefense')!;
    this.stageAiLabEl = this.rootEl.querySelector('#stage-ailab')!;

    this.inspectorDrawerEl = this.rootEl.querySelector('#inspector-drawer')!;
    this.inspectorContentEl = this.rootEl.querySelector('#inspector-content')!;
    this.copilotPanelEl = this.rootEl.querySelector('#copilot-panel')!;
    this.copilotLogEl = this.rootEl.querySelector('#copilot-log')!;
    this.copilotInputEl = this.rootEl.querySelector('#copilot-input') as HTMLInputElement;
    this.chaosDrawerEl = this.rootEl.querySelector('#chaos-drawer')!;
    this.isoDrawerEl = this.rootEl.querySelector('#iso-wire-drawer')!;
    this.isoDrawerBodyEl = this.rootEl.querySelector('#iso-wire-body')!;
    this.zkpModalEl = this.rootEl.querySelector('#zkp-modal')!;
    this.zkpModalBodyEl = this.rootEl.querySelector('#zkp-modal-body')!;
    this.searchModalEl = this.rootEl.querySelector('#cmdk-modal')!;
    this.searchResultsEl = this.rootEl.querySelector('#cmdk-results')!;
    this.searchInputEl = this.rootEl.querySelector('#cmdk-input') as HTMLInputElement;
    this.authBtnEl = this.rootEl.querySelector('#btn-google-auth') as HTMLButtonElement;
    this.muteBtnEl = this.rootEl.querySelector('#btn-mute-audio') as HTMLButtonElement;

    this.timeTravelSliderEl = this.rootEl.querySelector('#tt-slider') as HTMLInputElement;
    this.timeTravelPlayBtn = this.rootEl.querySelector('#btn-tt-play') as HTMLButtonElement;
    this.timeTravelBadgeEl = this.rootEl.querySelector('#tt-mode-badge')!;
    this.timeTravelSummaryEl = this.rootEl.querySelector('#tt-summary')!;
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
    const homePresContainer = this.rootEl.querySelector('#home-presentation-root') as HTMLElement | null;
    if (homePresContainer) {
      this.homePresentation = new HomePresentationController(homePresContainer);
    }
    this.rootEl.querySelector('#btn-hero-open-manual')?.addEventListener('click', () => {
      this.homePresentation?.setOpen(true, true);
    });

    const demoVideoSectionEl = this.rootEl.querySelector('#home-demo-video') as HTMLElement | null;
    const demoCollapsibleEl = this.rootEl.querySelector('#demo-video-collapsible') as HTMLElement | null;
    const toggleVideoBtn = this.rootEl.querySelector('#btn-toggle-demo-video') as HTMLButtonElement | null;
    const heroWatchBtn = this.rootEl.querySelector('#btn-hero-watch-video') as HTMLButtonElement | null;
    const demoVideoEl = this.rootEl.querySelector('#home-demo-video-player') as HTMLVideoElement | null;
    const demoStatusEl = this.rootEl.querySelector('#demo-video-status') as HTMLElement | null;
    const chapterBtns = Array.from(
      this.rootEl.querySelectorAll<HTMLButtonElement>('.demo-chapter-btn'),
    );

    const setDemoVideoOpen = (open: boolean, autoPlay = false, scrollToSection = false): void => {
      if (!demoCollapsibleEl || !toggleVideoBtn) return;
      demoCollapsibleEl.classList.toggle('hidden', !open);
      toggleVideoBtn.setAttribute('aria-expanded', String(open));
      toggleVideoBtn.textContent = open ? 'Hide Video ✕' : '▶ Watch Video';
      if (open) {
        if (scrollToSection && demoVideoSectionEl) {
          demoVideoSectionEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        if (autoPlay && demoVideoEl) {
          void demoVideoEl.play().catch(() => {});
        }
      } else if (demoVideoEl && !demoVideoEl.paused) {
        demoVideoEl.pause();
      }
    };

    toggleVideoBtn?.addEventListener('click', () => {
      const isCurrentlyOpen = Boolean(demoCollapsibleEl && !demoCollapsibleEl.classList.contains('hidden'));
      setDemoVideoOpen(!isCurrentlyOpen, !isCurrentlyOpen, false);
    });

    heroWatchBtn?.addEventListener('click', () => {
      setDemoVideoOpen(true, true, true);
    });

    if (demoVideoEl && chapterBtns.length > 0) {
      const formatClock = (sec: number): string => {
        const s = Math.max(0, Math.floor(sec));
        return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      };
      const highlightChapter = (currentSec: number): void => {
        let activeIdx = 0;
        chapterBtns.forEach((btn, idx) => {
          const start = Number(btn.dataset['videoSeek'] ?? '0');
          if (currentSec + 0.35 >= start) activeIdx = idx;
        });
        chapterBtns.forEach((btn, idx) => {
          const isActive = idx === activeIdx;
          btn.classList.toggle('bg-cyan-500/15', isActive);
          btn.classList.toggle('border-cyan-400/50', isActive);
          btn.classList.toggle('text-cyan-200', isActive);
          btn.classList.toggle('bg-slate-900/90', !isActive);
          btn.classList.toggle('border-slate-800', !isActive);
          btn.classList.toggle('text-slate-300', !isActive);
        });
        if (demoStatusEl) {
          const dur = Number.isFinite(demoVideoEl.duration) && demoVideoEl.duration > 0 ? demoVideoEl.duration : 55;
          demoStatusEl.textContent = `${formatClock(currentSec)} / ${formatClock(dur)} · HD MP4`;
        }
      };

      chapterBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          const targetSec = Number(btn.dataset['videoSeek'] ?? '0');
          if (Number.isFinite(targetSec)) {
            demoVideoEl.currentTime = targetSec;
            highlightChapter(targetSec);
            void demoVideoEl.play().catch(() => {});
          }
        });
      });

      demoVideoEl.addEventListener('timeupdate', () => {
        highlightChapter(demoVideoEl.currentTime);
      });
      demoVideoEl.addEventListener('loadedmetadata', () => {
        highlightChapter(demoVideoEl.currentTime);
      });
    }

    const downloadMp4Btn = this.rootEl.querySelector('#btn-download-demo-mp4') as HTMLButtonElement | null;
    if (downloadMp4Btn) {
      downloadMp4Btn.addEventListener('click', async () => {
        if (downloadMp4Btn.disabled) return;
        const originalLabel = '↓ Download Video (.mp4)';
        downloadMp4Btn.disabled = true;
        downloadMp4Btn.textContent = 'Preparing MP4…';
        try {
          const response = await fetch('/api/demo-video/download', {
            credentials: 'same-origin',
            cache: 'no-store',
          });
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
          }
          const buffer = await response.arrayBuffer();
          const bytes = new Uint8Array(buffer);
          const hasFtypMagic =
            bytes.length > 100_000 &&
            bytes[4] === 0x66 &&
            bytes[5] === 0x74 &&
            bytes[6] === 0x79 &&
            bytes[7] === 0x70;
          if (!hasFtypMagic) {
            throw new Error('Invalid MP4 binary stream');
          }
          const blob = new Blob([buffer], { type: 'video/mp4' });
          const blobUrl = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = blobUrl;
          link.download = 'AegisPay_Dashboard_Demo_Ankur_Upadhyay.mp4';
          document.body.appendChild(link);
          link.click();
          link.remove();
          window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
          const mb = (buffer.byteLength / (1024 * 1024)).toFixed(1);
          downloadMp4Btn.textContent = `✓ Saved MP4 (${mb} MB)`;
          window.setTimeout(() => {
            downloadMp4Btn.textContent = originalLabel;
            downloadMp4Btn.disabled = false;
          }, 2600);
        } catch {
          downloadMp4Btn.textContent = 'Retry Download (.mp4)';
          downloadMp4Btn.disabled = false;
        }
      });
    }

    const sigmaContainer = this.rootEl.querySelector('#sigma-graph-container') as HTMLElement;
    this.topologyGraph = new TransactionTopologyGraph(sigmaContainer, (sel) => {
      this.selectedGraphNode = sel;
      if (sel) this.selected3DEntity = null;
      if (sel && sel.node.kind === 'CARDHOLDER') {
        void this.loadCardholderDna(sel.node.id);
      } else {
        this.selectedDnaOverride = null;
      }
      this.renderInspector();
    });

    const vault3dCanvas = this.rootEl.querySelector('#vault-3d-canvas') as HTMLCanvasElement;
    this.vaultArena3D = new VaultArena3D(vault3dCanvas, (selection) => {
      this.selected3DEntity = selection;
      if (selection) this.selectedGraphNode = null;
      this.renderInspector();
    });

    this.deepMlOpsView = new DeepMlOpsView({
      onFocusGraphNode: (nodeId) => {
        this.switchTab('topology');
        requestAnimationFrame(() => {
          this.topologyGraph?.selectNode(nodeId);
        });
      },
      onTriggerScenario: async (scenario) => {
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
      },
      onBanditAppetiteChange: async (appetite) => {
        const res = await fetch('/api/ml/bandit/appetite', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ appetite }),
        });
        const data = await res.json();
        if (data.dashboard) {
          this.applyDashboard(data.dashboard as DashboardState);
        }
      },
      onPromoteModel: async () => {
        const res = await fetch('/api/ml/models/promote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            actor: this.operatorSession
              ? `${this.operatorSession.fullName} (ID: ${this.operatorSession.userId})`
              : 'Rohan Mehta (ID: 001)',
          }),
        });
        const data = await res.json();
        if (data.dashboard) {
          this.applyDashboard(data.dashboard as DashboardState);
        }
      },
    });
    this.stageDeepMlEl.appendChild(this.deepMlOpsView.root);

    this.biometricsLabView = new BiometricsLabView(async () => {
      await this.refreshDashboard();
    });
    this.stageBiometricsEl.appendChild(this.biometricsLabView.root);

    this.ruleStudioView = new RuleStudioView(async () => {
      await this.refreshDashboard();
    });
    this.stageRuleStudioEl.appendChild(this.ruleStudioView.root);

    this.telemetryView = new TelemetryView(async (nodeId) => {
      await fetch('/api/hash-ring/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nodeId }),
      });
      await this.refreshDashboard();
    });
    this.stageTelemetryEl.appendChild(this.telemetryView.root);

    this.ledgerView = new LedgerView(
      async () => {
        await this.refreshDashboard();
        await this.refreshGraph();
      },
      (snowflakeId) => {
        this.openZkpModal(snowflakeId);
      },
    );
    this.stageLedgerEl.appendChild(this.ledgerView.root);

    this.warRoomView = new WarRoomView(async () => {
      await this.refreshDashboard();
    });
    this.stageWarRoomEl.appendChild(this.warRoomView.root);

    this.threatDefenseView = new ThreatDefenseView();
    this.stageThreatDefenseEl.appendChild(this.threatDefenseView.root);

    this.aiLabView = new AiLabView();
    this.stageAiLabEl.appendChild(this.aiLabView.root);
  }

  private async loadCardholderDna(cardholderId: string): Promise<void> {
    try {
      const res = await fetch(`/api/ml/dna/${encodeURIComponent(cardholderId)}`);
      if (!res.ok) return;
      const payload = (await res.json()) as { dna?: TransactionDnaAnalysis } | TransactionDnaAnalysis;
      const dna = 'dna' in payload && payload.dna ? payload.dna : (payload as TransactionDnaAnalysis);
      if (dna && Array.isArray(dna.events)) {
        this.selectedDnaOverride = dna;
        this.renderInspector();
      }
    } catch {
      // keep default DNA
    }
  }

  private bindGlobalControls(): void {
    this.rootEl.querySelectorAll('.nav-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.getAttribute('data-nav-tab') as ActiveTab | null;
        if (tab) this.switchTab(tab);
      });
    });

    this.rootEl.querySelector('#rail-blocked-jump')?.addEventListener('click', () => this.switchTab('ledger'));
    this.rootEl.querySelector('#rail-flagged-jump')?.addEventListener('click', () => this.switchTab('ledger'));

    const setGraphFilterBtnState = (ringsOnly: boolean) => {
      const allBtn = this.rootEl.querySelector('#btn-graph-all');
      const ringsBtn = this.rootEl.querySelector('#btn-graph-rings');
      if (allBtn) {
        allBtn.className = ringsOnly
          ? 'px-2 py-1 rounded-md bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-medium whitespace-nowrap'
          : 'px-2 py-1 rounded-md bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 text-[11px] font-medium whitespace-nowrap';
      }
      if (ringsBtn) {
        ringsBtn.className = ringsOnly
          ? 'px-2 py-1 rounded-md bg-rose-500/25 border border-rose-400/60 text-rose-200 text-[11px] font-medium whitespace-nowrap'
          : 'px-2 py-1 rounded-md bg-slate-900/90 hover:bg-rose-500/20 border border-slate-700 text-slate-300 text-[11px] font-medium whitespace-nowrap';
      }
    };

    this.rootEl.querySelector('#btn-graph-all')?.addEventListener('click', () => {
      this.topologyGraph?.setRingOnlyFilter(false);
      setGraphFilterBtnState(false);
    });
    this.rootEl.querySelector('#btn-graph-rings')?.addEventListener('click', () => {
      this.topologyGraph?.setRingOnlyFilter(true);
      setGraphFilterBtnState(true);
    });
    this.rootEl.querySelector('#btn-graph-reset')?.addEventListener('click', () => {
      this.topologyGraph?.resetCamera();
      setGraphFilterBtnState(false);
      this.selectedGraphNode = null;
      this.renderInspector();
    });

    this.rootEl.querySelector('#btn-mode-2d')?.addEventListener('click', () => {
      this.setCanvasMode('2d');
    });
    this.rootEl.querySelector('#btn-mode-3d')?.addEventListener('click', () => {
      this.setCanvasMode('3d');
    });
    this.rootEl.querySelector('#kpi-sys-hw')?.addEventListener('click', () => {
      this.switchTab('telemetry');
    });
    this.rootEl.querySelector('#btn-3d-reset-cam')?.addEventListener('click', () => {
      this.vaultArena3D?.resetCamera();
    });
    this.rootEl.querySelectorAll('.hud3d-pick-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-inspect-3d');
        if (target === 'VAULT') {
          this.vaultArena3D?.selectVault();
        } else if (target !== null) {
          this.vaultArena3D?.selectShardByIndex(Number(target));
        }
      });
    });

    // Multi-device View Switcher (available on both Sign-In Gate and Unlocked Workspace)
    const deviceSelects = [
      this.rootEl.querySelector('#device-mode-select') as HTMLSelectElement | null,
      this.rootEl.querySelector('#gate-device-select') as HTMLSelectElement | null,
    ];
    for (const sel of deviceSelects) {
      sel?.addEventListener('change', () => {
        const val = sel.value as DeviceViewMode;
        this.setDeviceViewMode(val);
      });
    }

    // Mobile / Tablet Slide-Over Left Nav Drawer
    this.rootEl.querySelector('#btn-mobile-menu')?.addEventListener('click', () => {
      this.setMobileNavOpen(!this.mobileNavOpen);
    });
    this.rootEl.querySelector('#btn-close-mobile-menu')?.addEventListener('click', () => {
      this.setMobileNavOpen(false);
    });
    this.drawerBackdropEl.addEventListener('click', () => {
      this.setMobileNavOpen(false);
      if (this.isCompactLayout() && !this.inspectorCollapsed) {
        this.inspectorCollapsed = true;
        this.inspectorDrawerEl.classList.add('hidden');
      }
      this.updateBackdropVisibility();
    });

    this.rootEl.querySelector('#btn-toggle-inspector')?.addEventListener('click', () => {
      this.inspectorCollapsed = !this.inspectorCollapsed;
      if (!this.inspectorCollapsed && this.isCompactLayout()) {
        this.setMobileNavOpen(false);
      }
      this.inspectorDrawerEl.classList.toggle('hidden', this.inspectorCollapsed);
      this.updateBackdropVisibility();
      this.resizeAllVisualizers();
    });
    this.rootEl.querySelector('#btn-close-inspector')?.addEventListener('click', () => {
      this.inspectorCollapsed = true;
      this.inspectorDrawerEl.classList.add('hidden');
      this.updateBackdropVisibility();
      this.resizeAllVisualizers();
    });

    this.rootEl.querySelector('#btn-toggle-chaos')?.addEventListener('click', () => {
      this.chaosDrawerOpen = !this.chaosDrawerOpen;
      this.chaosDrawerEl.classList.toggle('hidden', !this.chaosDrawerOpen);
    });
    this.rootEl.querySelector('#btn-mobile-quick-chaos')?.addEventListener('click', () => {
      this.chaosDrawerOpen = !this.chaosDrawerOpen;
      this.chaosDrawerEl.classList.toggle('hidden', !this.chaosDrawerOpen);
    });
    this.rootEl.querySelector('#btn-mobile-quick-search')?.addEventListener('click', () => {
      this.toggleSearch(true);
    });
    this.rootEl.querySelector('#btn-close-chaos')?.addEventListener('click', () => {
      this.chaosDrawerOpen = false;
      this.chaosDrawerEl.classList.add('hidden');
    });

    const togglePartition = async () => {
      const res = await fetch('/api/chaos/partition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (data.dashboard) {
        this.applyDashboard(data.dashboard as DashboardState);
      }
      await this.refreshGraph();
    };
    this.rootEl.querySelector('#btn-toggle-partition')?.addEventListener('click', () => {
      void togglePartition();
    });
    this.rootEl.querySelector('#btn-3d-partition')?.addEventListener('click', () => {
      void togglePartition();
    });

    this.rootEl.querySelector('#btn-export-postmortem')?.addEventListener('click', async () => {
      const statusEl = this.rootEl.querySelector('#postmortem-export-status');
      try {
        const res = await fetch('/api/sre/postmortem');
        const data = (await res.json()) as {
          filename: string;
          markdown: string;
          generatedAt: string;
        };
        const blob = new Blob([data.markdown], { type: 'text/markdown;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = data.filename || 'aegispay-sre-postmortem.md';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        if (statusEl) {
          statusEl.classList.remove('hidden');
          statusEl.textContent = `Exported ${data.filename} (${data.markdown.length.toLocaleString()} bytes)`;
        }
      } catch (err) {
        if (statusEl) {
          statusEl.classList.remove('hidden');
          statusEl.textContent = `Export error: ${err instanceof Error ? err.message : String(err)}`;
        }
      }
    });

    // ISO 8583 Collapsible Binary Wire Inspector Controls
    this.rootEl.querySelector('#btn-toggle-iso-wire')?.addEventListener('click', () => {
      this.isoDrawerOpen = !this.isoDrawerOpen;
      this.isoDrawerEl.classList.toggle('hidden', !this.isoDrawerOpen);
      if (this.isoDrawerOpen) {
        this.renderIsoWireDrawer();
      }
      setTimeout(() => this.resizeAllVisualizers(), 80);
    });
    this.rootEl.querySelector('#btn-close-iso-wire')?.addEventListener('click', () => {
      this.isoDrawerOpen = false;
      this.isoDrawerEl.classList.add('hidden');
      setTimeout(() => this.resizeAllVisualizers(), 80);
    });
    this.rootEl.querySelector('#btn-iso-mti-0200')?.addEventListener('click', () => {
      this.isoActiveMti = '0200';
      this.renderIsoWireDrawer();
    });
    this.rootEl.querySelector('#btn-iso-mti-0210')?.addEventListener('click', () => {
      this.isoActiveMti = '0210';
      this.renderIsoWireDrawer();
    });
    this.rootEl.querySelector('#iso-tx-select')?.addEventListener('change', (ev) => {
      this.isoSelectedTxId = (ev.target as HTMLSelectElement).value || null;
      this.renderIsoWireDrawer();
    });

    // ZKP Verification Modal close bindings
    this.rootEl.querySelector('#btn-close-zkp')?.addEventListener('click', () => {
      this.zkpModalEl.classList.add('hidden');
    });
    this.zkpModalEl.addEventListener('click', (ev) => {
      if (ev.target === this.zkpModalEl) this.zkpModalEl.classList.add('hidden');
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

    acousticAlerts.onMuteChange((muted) => {
      this.muteBtnEl.textContent = muted ? 'Audio: Muted' : 'Audio: Live';
    });
    this.muteBtnEl.addEventListener('click', () => {
      acousticAlerts.setMuted(!acousticAlerts.muted);
      if (!acousticAlerts.muted) acousticAlerts.playAlertPing('info');
    });

    this.rootEl.querySelector('#btn-cmd-k')?.addEventListener('click', () => this.toggleSearch(true));
    this.rootEl.querySelector('#btn-close-cmdk')?.addEventListener('click', () => this.toggleSearch(false));
    this.searchInputEl.addEventListener('input', () => this.renderSearchResults());

    window.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        this.toggleSearch(!this.searchOpen);
      } else if (e.key === 'Escape') {
        if (this.searchOpen) this.toggleSearch(false);
        this.zkpModalEl.classList.add('hidden');
      }
    });

    this.rootEl.querySelector('#btn-xr-sim')?.addEventListener('click', () => {
      this.openXrSimulatorOverlay();
    });

    this.rootEl.querySelector('#btn-close-xr-sim')?.addEventListener('click', () => {
      this.stageSpatialXrEl.classList.add('hidden');
      this.xrScene?.setActiveInViewport(false);
      this.stageTopologyEl.classList.remove('hidden');
      this.setCanvasMode('3d');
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
      this.syncResponsiveLayout();
      this.resizeAllVisualizers();
      if (this.xrInitialized && !this.stageSpatialXrEl.classList.contains('hidden')) {
        const rect = this.stageSpatialXrEl.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          xb.core?.renderer?.setSize(rect.width, rect.height, false);
        }
      }
    });

    // Right Inspector Tabs (Forensics & What-If | Gemini Co-Pilot)
    this.rootEl.querySelector('#btn-tab-forensics')?.addEventListener('click', () => {
      this.switchInspectorTab('forensics');
    });
    this.rootEl.querySelector('#btn-tab-copilot')?.addEventListener('click', () => {
      this.switchInspectorTab('copilot');
    });

    // Co-Pilot quick command chips & buttons
    this.rootEl.querySelectorAll('.cp-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const cmd = chip.getAttribute('data-copilot-cmd') ?? '';
        if (!cmd) return;
        this.copilotInputEl.value = cmd;
        void this.sendCopilotCommand('/api/copilot/local-command', cmd);
      });
    });

    this.rootEl.querySelector('#btn-copilot-gemini')?.addEventListener('click', () => {
      const cmd = this.copilotInputEl.value.trim();
      if (cmd) void this.sendCopilotCommand('/api/ai/copilot', cmd);
    });
    this.rootEl.querySelector('#btn-copilot-local')?.addEventListener('click', () => {
      const cmd = this.copilotInputEl.value.trim();
      if (cmd) void this.sendCopilotCommand('/api/copilot/local-command', cmd);
    });
    this.copilotInputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const cmd = this.copilotInputEl.value.trim();
        if (cmd) void this.sendCopilotCommand('/api/copilot/local-command', cmd);
      }
    });

    this.rootEl.querySelector('#btn-copilot-voice')?.addEventListener('click', () => {
      const SpeechRec =
        (window as unknown as { SpeechRecognition?: new () => SpeechRecognition; webkitSpeechRecognition?: new () => SpeechRecognition })
          .SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognition }).webkitSpeechRecognition;
      if (!SpeechRec) {
        this.appendCopilotLog('system', 'Web Speech API unavailable in this browser context. Type a command or use quick chips.');
        return;
      }
      const rec = new SpeechRec();
      rec.lang = 'en-US';
      rec.interimResults = false;
      this.appendCopilotLog('system', 'Listening for voice command...');
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript ?? '';
        if (transcript) {
          this.copilotInputEl.value = transcript;
          void this.sendCopilotCommand('/api/ai/copilot', transcript);
        }
      };
      rec.onerror = () => {
        this.appendCopilotLog('system', 'Voice capture cancelled or microphone permission unavailable.');
      };
      rec.start();
    });

    // Bottom Time-Travel Scrub Bar
    this.timeTravelPlayBtn.addEventListener('click', () => {
      if (this.streamPaused || this.scrubIndex !== null) {
        this.streamPaused = false;
        this.scrubIndex = null;
        this.renderTimeTravelBar();
        if (this.dashboard) this.applyDashboard(this.dashboard);
      } else {
        this.streamPaused = true;
        this.scrubIndex = Math.max(0, this.timeTravelFrames.length - 1);
        this.renderTimeTravelBar();
      }
    });

    this.timeTravelSliderEl.addEventListener('input', () => {
      const idx = Number(this.timeTravelSliderEl.value);
      this.streamPaused = true;
      this.scrubIndex = idx;
      this.renderTimeTravelBar();
      const frame = this.timeTravelFrames[idx];
      if (frame) {
        this.applyTimeTravelFrameToHeader(frame);
      }
    });
  }

  private switchInspectorTab(tab: 'forensics' | 'copilot'): void {
    this.inspectorTab = tab;
    const forBtn = this.rootEl.querySelector('#btn-tab-forensics');
    const copBtn = this.rootEl.querySelector('#btn-tab-copilot');
    this.inspectorContentEl.classList.toggle('hidden', tab !== 'forensics');
    this.copilotPanelEl.classList.toggle('hidden', tab !== 'copilot');
    if (forBtn) {
      forBtn.className =
        tab === 'forensics'
          ? 'flex-1 px-2 py-1.5 rounded-md bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 text-[11px] font-semibold whitespace-nowrap'
          : 'flex-1 px-2 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-semibold whitespace-nowrap';
    }
    if (copBtn) {
      copBtn.className =
        tab === 'copilot'
          ? 'flex-1 px-2 py-1.5 rounded-md bg-violet-500/25 border border-violet-400/55 text-violet-200 text-[11px] font-semibold whitespace-nowrap'
          : 'flex-1 px-2 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-semibold whitespace-nowrap';
    }
  }

  private appendCopilotLog(role: 'user' | 'assistant' | 'tool' | 'error' | 'system', message: string): void {
    const color =
      role === 'user'
        ? 'text-cyan-300'
        : role === 'tool'
          ? 'text-emerald-300'
          : role === 'error'
            ? 'text-rose-400'
            : role === 'system'
              ? 'text-amber-300'
              : 'text-slate-200';
    const prefix =
      role === 'user'
        ? 'ANALYST >'
        : role === 'tool'
          ? 'TOOL EXEC >'
          : role === 'error'
            ? 'ERROR >'
            : role === 'system'
              ? 'SYS >'
              : 'CO-PILOT >';
    const div = document.createElement('div');
    div.className = `border-b border-slate-800/70 pb-1.5 ${color}`;
    div.innerHTML = `<span class="text-[10px] opacity-75 mr-1">${prefix}</span>${escapeHtml(message)}`;
    this.copilotLogEl.appendChild(div);
    this.copilotLogEl.scrollTop = this.copilotLogEl.scrollHeight;
  }

  private async sendCopilotCommand(endpoint: string, prompt: string): Promise<void> {
    this.appendCopilotLog('user', prompt);
    this.copilotInputEl.value = '';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      });
      const data = await res.json();
      if (!res.ok) {
        this.appendCopilotLog('error', data.error || 'Co-Pilot execution failed');
        return;
      }
      if (data.text) {
        this.appendCopilotLog('assistant', `[${data.engine}] ${data.text}`);
      }
      const executed = (data.executedResults ?? []) as Array<{
        name: string;
        summary: string;
        uiAction?: Record<string, unknown>;
      }>;
      for (const item of executed) {
        this.appendCopilotLog('tool', `${item.name}: ${item.summary}`);
        const act = item.uiAction;
        if (act?.type === 'isolateGraphNode' && typeof act.nodeId === 'string') {
          this.switchTab('topology');
          this.topologyGraph?.selectNode(act.nodeId);
        } else if (act?.type === 'runCycleDetection') {
          this.switchTab('topology');
          await this.refreshGraph();
          this.topologyGraph?.setRingOnlyFilter(Boolean(act.filterRingsOnly));
        } else if (act?.type === 'simulateAttackScenario') {
          await this.refreshGraph();
        } else if (act?.type === 'compileAndBacktestRule') {
          this.switchTab('rulestudio');
        }
      }
      if (data.dashboard) {
        this.applyDashboard(data.dashboard as DashboardState);
      }
    } catch (error) {
      this.appendCopilotLog('error', error instanceof Error ? error.message : String(error));
    }
  }

  private isCompactLayout(): boolean {
    const mode = this.outerStageEl.getAttribute('data-layout-compact');
    return mode === 'mobile' || mode === 'tablet';
  }

  private setDeviceViewMode(mode: DeviceViewMode): void {
    this.deviceMode = mode;
    this.outerStageEl.setAttribute('data-device-mode', mode);
    const selects = [
      this.rootEl.querySelector('#device-mode-select') as HTMLSelectElement | null,
      this.rootEl.querySelector('#gate-device-select') as HTMLSelectElement | null,
    ];
    for (const sel of selects) {
      if (sel && sel.value !== mode) sel.value = mode;
    }
    this.syncResponsiveLayout();
    setTimeout(() => this.resizeAllVisualizers(), 240);
  }

  private syncResponsiveLayout(): void {
    const effectiveWidth =
      this.deviceMode === 'mobile'
        ? 375
        : this.deviceMode === 'iphone'
          ? 390
          : this.deviceMode === 'ipad'
            ? 820
            : this.deviceMode === 'tablet'
              ? 1024
              : window.innerWidth;

    const compact: 'mobile' | 'tablet' | 'desktop' =
      effectiveWidth <= 640 ? 'mobile' : effectiveWidth <= 1180 ? 'tablet' : 'desktop';

    const prevCompact = this.outerStageEl.getAttribute('data-layout-compact');
    this.outerStageEl.setAttribute('data-layout-compact', compact);

    if (compact !== prevCompact) {
      if (compact === 'mobile' || compact === 'tablet') {
        this.inspectorCollapsed = true;
        this.inspectorDrawerEl.classList.add('hidden');
        this.setMobileNavOpen(false);
      } else {
        this.inspectorCollapsed = false;
        this.inspectorDrawerEl.classList.remove('hidden');
        this.setMobileNavOpen(false);
      }
    }
    this.updateBackdropVisibility();
  }

  private setMobileNavOpen(open: boolean): void {
    this.mobileNavOpen = open;
    this.leftNavRailEl.classList.toggle('drawer-open', open);
    if (open && this.isCompactLayout()) {
      this.inspectorCollapsed = true;
      this.inspectorDrawerEl.classList.add('hidden');
    }
    this.updateBackdropVisibility();
  }

  private updateBackdropVisibility(): void {
    const show =
      this.isCompactLayout() && (this.mobileNavOpen || !this.inspectorCollapsed);
    this.drawerBackdropEl.classList.toggle('hidden', !show);
  }

  private resizeAllVisualizers(): void {
    this.topologyGraph?.resize();
    this.vaultArena3D?.resize();
    this.deepMlOpsView.resize();
    this.telemetryView.resize();
  }

  private openSignInModal(): void {
    this.signInErrorEl.classList.add('hidden');
    this.signInErrorEl.textContent = '';
    this.signInModalEl.classList.remove('hidden');
    requestAnimationFrame(() => {
      this.signInUserInputEl.focus();
    });
  }

  private closeSignInModal(): void {
    this.signInModalEl.classList.add('hidden');
  }

  private unlockWorkspace(session: OperatorSession, token: string): void {
    this.operatorToken = token;
    this.operatorSession = session;
    this.closeSignInModal();
    const demoVideo = this.rootEl.querySelector('#home-demo-video-player') as HTMLVideoElement | null;
    if (demoVideo && !demoVideo.paused) demoVideo.pause();
    this.authGateEl.classList.add('hidden');
    this.workspaceShellEl.classList.remove('hidden');

    this.authBtnEl.textContent = `Sign Out (${session.userId})`;
    const railOp = this.rootEl.querySelector('#rail-operator');
    if (railOp) railOp.textContent = `${session.fullName.split(' ')[0]} (${session.userId})`;

    this.ledgerView.setAuthenticated(true);
    this.warRoomView.setAuthenticated(true);
    this.syncResponsiveLayout();

    void this.initialLoad().then(() => {
      requestAnimationFrame(() => this.resizeAllVisualizers());
    });
    this.connectTelemetrySocket();
  }

  private async lockWorkspace(): Promise<void> {
    const token = this.operatorToken;
    this.operatorToken = null;
    this.operatorSession = null;

    if (this.ws) {
      const activeWs = this.ws;
      this.ws = null;
      try {
        activeWs.close();
      } catch {
        // ignore close error
      }
    }

    if (token) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }

    this.ledgerView.setAuthenticated(false);
    this.warRoomView.setAuthenticated(false);
    this.workspaceShellEl.classList.add('hidden');
    this.authGateEl.classList.remove('hidden');
    this.signInPassInputEl.value = '';
  }

  private bindAuth(): void {
    this.rootEl.querySelector('#btn-gate-signin-top')?.addEventListener('click', () => {
      this.openSignInModal();
    });
    this.rootEl.querySelector('#btn-gate-signin-hero')?.addEventListener('click', () => {
      this.openSignInModal();
    });
    this.rootEl.querySelector('#btn-close-signin')?.addEventListener('click', () => {
      this.closeSignInModal();
    });
    this.signInModalEl.addEventListener('click', (ev) => {
      if (ev.target === this.signInModalEl) this.closeSignInModal();
    });

    this.rootEl.querySelector('#btn-fill-demo-creds')?.addEventListener('click', () => {
      this.signInUserInputEl.value = '001';
      this.signInPassInputEl.value = '001';
      this.signInErrorEl.classList.add('hidden');
      this.signInUserInputEl.focus();
    });

    this.signInFormEl.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const userId = this.signInUserInputEl.value.trim();
      const password = this.signInPassInputEl.value.trim();
      this.signInErrorEl.classList.add('hidden');

      if (!userId || !password) {
        this.signInErrorEl.textContent = 'Please enter both User ID (001) and Password (001).';
        this.signInErrorEl.classList.remove('hidden');
        return;
      }

      const submitBtn = this.rootEl.querySelector('#btn-submit-signin') as HTMLButtonElement | null;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Signing In...';
      }

      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId, password }),
        });
        const data = (await res.json()) as {
          authenticated?: boolean;
          token?: string;
          operator?: OperatorSession;
          error?: string;
        };
        if (!res.ok || !data.authenticated || !data.token || !data.operator) {
          this.signInErrorEl.textContent = data.error || 'Invalid User ID or Password. Try 001 / 001.';
          this.signInErrorEl.classList.remove('hidden');
          return;
        }
        this.unlockWorkspace(data.operator, data.token);
      } catch {
        this.signInErrorEl.textContent = 'Unable to reach sign-in server. Please try again.';
        this.signInErrorEl.classList.remove('hidden');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Sign In to Dashboard';
        }
      }
    });

    this.authBtnEl.addEventListener('click', () => {
      if (this.operatorToken) {
        void this.lockWorkspace();
      } else {
        this.openSignInModal();
      }
    });
  }

  private setCanvasMode(mode: CanvasVizMode): void {
    this.canvasVizMode = mode;
    const is3d = mode === '3d';
    this.view2dLayerEl.classList.toggle('hidden', is3d);
    this.view3dLayerEl.classList.toggle('hidden', !is3d);
    this.toolbar2dEl.classList.toggle('hidden', is3d);
    const legend2dEl = this.rootEl.querySelector('#legend-2d-bar') as HTMLElement | null;
    if (legend2dEl) {
      legend2dEl.classList.toggle('hidden', is3d);
      legend2dEl.classList.toggle('md:flex', !is3d);
      legend2dEl.style.display = is3d ? 'none' : '';
    }
    this.toolbar3dEl.classList.toggle('hidden', !is3d);

    const btn2d = this.rootEl.querySelector('#btn-mode-2d');
    const btn3d = this.rootEl.querySelector('#btn-mode-3d');
    if (btn2d) {
      btn2d.setAttribute('aria-selected', is3d ? 'false' : 'true');
      btn2d.className = !is3d
        ? 'px-2.5 py-1 rounded-lg bg-cyan-500/25 border border-cyan-400/60 text-cyan-200 text-[11px] font-semibold whitespace-nowrap transition-colors'
        : 'px-2.5 py-1 rounded-lg bg-transparent border border-transparent hover:bg-slate-800/80 text-slate-300 text-[11px] font-semibold whitespace-nowrap transition-colors';
    }
    if (btn3d) {
      btn3d.setAttribute('aria-selected', is3d ? 'true' : 'false');
      btn3d.className = is3d
        ? 'px-2.5 py-1 rounded-lg bg-cyan-500/25 border border-cyan-400/60 text-cyan-200 text-[11px] font-semibold whitespace-nowrap transition-colors'
        : 'px-2.5 py-1 rounded-lg bg-transparent border border-transparent hover:bg-slate-800/80 text-slate-300 text-[11px] font-semibold whitespace-nowrap transition-colors';
    }

    // Keep Left Rail active highlight in lockstep with unified 2D / 3D mode
    if (this.activeTab === 'topology' || this.activeTab === 'spatialxr') {
      this.activeTab = is3d ? 'spatialxr' : 'topology';
      this.updateLeftRailHighlight();
    }

    const stageVisible = !this.stageTopologyEl.classList.contains('hidden');
    if (is3d && stageVisible) {
      this.sync3DArena();
      requestAnimationFrame(() => {
        this.vaultArena3D?.setVisible(true);
      });
    } else {
      this.vaultArena3D?.setVisible(false);
      if (stageVisible) {
        requestAnimationFrame(() => this.topologyGraph?.resize());
      }
    }
  }

  private updateLeftRailHighlight(): void {
    this.rootEl.querySelectorAll('.nav-tab-btn').forEach((btn) => {
      const active = btn.getAttribute('data-nav-tab') === this.activeTab;
      btn.className = `nav-tab-btn w-full text-left px-3 py-2 rounded-lg border transition-colors ${
        active
          ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200'
          : 'bg-transparent border-transparent hover:bg-slate-900/80 text-slate-300'
      }`;
    });
  }

  private switchTab(tab: ActiveTab): void {
    this.activeTab = tab;
    if (this.isCompactLayout()) {
      this.setMobileNavOpen(false);
    }
    const isUnifiedCanvas = tab === 'topology' || tab === 'spatialxr';
    this.stageTopologyEl.classList.toggle('hidden', !isUnifiedCanvas);
    this.stageDeepMlEl.classList.toggle('hidden', tab !== 'deepml');
    this.stageBiometricsEl.classList.toggle('hidden', tab !== 'biometrics');
    this.stageRuleStudioEl.classList.toggle('hidden', tab !== 'rulestudio');
    this.stageTelemetryEl.classList.toggle('hidden', tab !== 'telemetry');
    this.stageLedgerEl.classList.toggle('hidden', tab !== 'ledger');
    this.stageWarRoomEl.classList.toggle('hidden', tab !== 'warroom');
    this.stageSpatialXrEl.classList.add('hidden');
    this.stageThreatDefenseEl.classList.toggle('hidden', tab !== 'threatdefense');
    this.stageAiLabEl.classList.toggle('hidden', tab !== 'ailab');
    this.xrScene?.setActiveInViewport(false);

    this.updateLeftRailHighlight();
    this.threatDefenseView.setActive(tab === 'threatdefense');

    if (tab === 'topology') {
      this.setCanvasMode('2d');
    } else if (tab === 'spatialxr') {
      this.setCanvasMode('3d');
    } else {
      this.vaultArena3D?.setVisible(false);
      if (tab === 'telemetry') {
        requestAnimationFrame(() => this.telemetryView.onShow());
      } else if (tab === 'deepml') {
        requestAnimationFrame(() => this.deepMlOpsView.resize());
      }
    }
  }

  private openXrSimulatorOverlay(): void {
    this.vaultArena3D?.setVisible(false);
    this.threatDefenseView.setActive(false);
    this.stageTopologyEl.classList.add('hidden');
    this.stageSpatialXrEl.classList.remove('hidden');
    this.ensureXrInitialized();
    this.xrScene?.setActiveInViewport(true);
    void xb.core?.startSimulator?.();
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
    options.setAppTitle('AegisPay');
    options.setAppDescription('Spatial Payment Topology & Shard Vault Map');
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
      pill.textContent = `${data.nodes.length}N • ${data.edges.length}E • ${data.sccs.length} SCC`;
    }
  }

  private applyTimeTravelFrameToHeader(frame: TimeTravelFrame): void {
    const setText = (id: string, val: string) => {
      const el = this.rootEl.querySelector(id);
      if (el) el.textContent = val;
    };
    setText('#kpi-tps', `${frame.liveTps}`);
    setText('#kpi-p99', `${frame.p99LatencyMs.toFixed(1)}ms`);
    setText('#kpi-cache', `${frame.cacheHitRatePct.toFixed(1)}%`);
    setText('#kpi-prevented', `$${frame.preventedFraudUsd.toLocaleString()}`);
    setText('#kpi-merkle', `${frame.merkleRootHash.slice(0, 10)}…`);
    setText('#rail-scenario', frame.scenario.replace(/_/g, ' '));
    setText('#rail-scc', String(frame.sccRingCount));
  }

  private renderTimeTravelBar(): void {
    const count = this.timeTravelFrames.length;
    const maxIdx = Math.max(0, count - 1);
    this.timeTravelSliderEl.max = String(maxIdx);
    const activeIdx = this.scrubIndex !== null ? Math.min(this.scrubIndex, maxIdx) : maxIdx;
    this.timeTravelSliderEl.value = String(activeIdx);

    const isReplay = this.streamPaused || this.scrubIndex !== null;
    this.timeTravelPlayBtn.textContent = isReplay ? 'Resume Live' : 'Pause Live';
    this.timeTravelBadgeEl.textContent = isReplay ? 'REPLAY' : 'LIVE';
    this.timeTravelBadgeEl.className = isReplay
      ? 'px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/45 text-amber-300 text-[10px] font-bold shrink-0'
      : 'px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/45 text-emerald-300 text-[10px] font-bold shrink-0';

    const frame = this.timeTravelFrames[activeIdx];
    if (frame) {
      const tStr = new Date(frame.timestamp).toLocaleTimeString();
      this.timeTravelSummaryEl.innerHTML = `
        <span class="text-cyan-300">Offset #${frame.kafkaOffset}</span>
        • <span class="text-slate-400">${tStr}</span>
        • Merkle <span class="text-emerald-300">${escapeHtml(frame.merkleRootHash.slice(0, 10))}…</span>
        • TPS <span class="text-slate-100">${frame.liveTps}</span>
        • Ledger <span class="text-cyan-200">$${(frame.totalDebitsCents / 100).toLocaleString()}</span>
        • <span class="text-violet-300">${escapeHtml(frame.topTxSummary)}</span>
      `;
    }
  }

  private applyDashboard(data: DashboardState): void {
    this.dashboard = data;
    if (Array.isArray(data.timeTravelFrames) && data.timeTravelFrames.length > 0) {
      this.timeTravelFrames = data.timeTravelFrames;
    }

    const t = data.telemetry;

    if (t.sccRingCount > this.lastSccCount && this.lastSccCount > 0) {
      acousticAlerts.playAlertPing('critical');
    }
    this.lastSccCount = t.sccRingCount;

    if (!this.streamPaused && this.scrubIndex === null) {
      const setText = (id: string, val: string) => {
        const el = this.rootEl.querySelector(id);
        if (el) el.textContent = val;
      };
      setText('#kpi-tps', `${t.liveTps}`);
      setText('#kpi-p99', `${t.p99LatencyMs.toFixed(1)}ms`);
      setText('#kpi-cache', `${t.cacheHitRatePct.toFixed(1)}%`);
      setText('#kpi-prevented', `$${t.preventedFraudUsd.toLocaleString()}`);
      setText('#kpi-hw-val', `${Math.round(t.cpuUsagePct ?? 0)}%/${Math.round(t.gpuUsagePct ?? 0)}%`);
      setText('#kpi-merkle', `${(t.merkleRootHash ?? '').slice(0, 10)}…`);
      setText('#mkpi-tps', `${t.liveTps}`);
      setText('#mkpi-p99', `${t.p99LatencyMs.toFixed(1)}ms`);
      setText('#mkpi-prevented', `$${t.preventedFraudUsd.toLocaleString()}`);
      setText('#mkpi-hw', `${Math.round(t.cpuUsagePct ?? 0)}%/${Math.round(t.gpuUsagePct ?? 0)}%`);
      setText('#mkpi-scc', String(t.sccRingCount));
      setText('#rail-scenario', t.scenario.replace(/_/g, ' '));
      setText('#rail-ledger', t.ledgerBalanced ? 'BALANCED' : 'ALERT');
      setText('#rail-scc', String(t.sccRingCount));
      setText('#rail-blocked-cards', String(t.blockedCardsCount ?? data.blockedCards?.length ?? 0));
      setText('#rail-flagged-tx', String(t.flaggedTransactionsCount ?? data.flaggedTransactions?.length ?? 0));

      // Sync crisp 3D Spatial HUD overlay values
      const healthyShards = data.hashRing.filter((s) => s.healthy).length;
      setText('#hud3d-tps', `${t.liveTps.toLocaleString()}`);
      setText('#hud3d-p99', `${t.p99LatencyMs.toFixed(1)} ms`);
      setText('#hud3d-shards', `${healthyShards} / ${data.hashRing.length}`);
      setText('#hud3d-scc', String(t.sccRingCount));
    }

    this.renderTimeTravelBar();

    if (Array.isArray(data.rules)) {
      this.ruleStudioView.update(data.rules);
    }

    this.telemetryView.update({
      telemetry: t,
      history: data.history,
      hashRing: data.hashRing,
      rateLimiter: data.rateLimiter,
      kafkaEvents: data.kafkaEvents,
      recentSnowflakeIds: data.transactions.map((tx) => tx.snowflakeId),
    });

    if (data.deepMl) {
      this.deepMlOpsView.update({
        transactionDna: data.deepMl.transactionDna,
        graphSageEmbeddings: data.deepMl.graphSageEmbeddings,
        bandit: data.deepMl.bandit,
        mlops: data.deepMl.mlops,
        scenario: t.scenario,
      });
    }

    this.ledgerView.update(
      data.ledger,
      data.raftQuorum,
      data.transactions,
      data.blockedCards,
      data.flaggedTransactions,
    );
    this.warRoomView.update(data.dossiers, data.transactions);
    this.syncPartitionControls(data.raftQuorum);
    if (this.isoDrawerOpen) {
      this.renderIsoWireDrawer();
    }
    this.sync3DArena();
    this.syncXrScene();
    this.renderInspector();
  }

  private syncPartitionControls(raft?: RaftQuorumState): void {
    const active = Boolean(raft?.partitionActive);
    const badge = this.rootEl.querySelector('#partition-toggle-badge');
    if (badge) {
      badge.textContent = active ? 'ACTIVE' : 'OFF';
      badge.className = active
        ? 'px-1.5 py-0.5 rounded font-mono-num text-[9.5px] bg-rose-500/30 border border-rose-400/70 text-rose-100 font-bold'
        : 'px-1.5 py-0.5 rounded font-mono-num text-[9.5px] bg-slate-900 border border-slate-700 text-slate-300';
    }
    const statusEl = this.rootEl.querySelector('#chaos-quorum-status');
    if (statusEl && raft) {
      statusEl.className = active
        ? 'font-mono-num text-[10.5px] rounded-lg bg-rose-950/50 border border-rose-500/50 px-2.5 py-1.5 text-rose-200'
        : 'font-mono-num text-[10.5px] rounded-lg bg-slate-950/85 border border-slate-800 px-2.5 py-1.5 text-emerald-300';
      statusEl.textContent = active
        ? `Term #${raft.term}: ${raft.majorityCount}/${raft.totalNodes} Majority Committing · S4/S5 Halted (${raft.minorityWritesHaltedCount} fenced)`
        : `Raft Quorum: ${raft.majorityCount}/${raft.totalNodes} Healthy Mesh · Leader ${raft.leaderShard}`;
    }
    const hudBanner = this.rootEl.querySelector('#hud-3d-partition-banner');
    if (hudBanner) {
      hudBanner.classList.toggle('hidden', !active);
      if (active && raft) {
        hudBanner.textContent = `SPLIT-BRAIN PARTITION: ${raft.majorityCount}/${raft.totalNodes} RAFT QUORUM ACTIVE · S4/S5 MINORITY WRITES HALTED (${raft.minorityWritesHaltedCount} FENCED)`;
      }
    }
    const btn3d = this.rootEl.querySelector('#btn-3d-partition');
    if (btn3d) {
      btn3d.textContent = active ? 'Heal Network Partition' : 'Simulate Network Partition';
      btn3d.className = active
        ? 'px-2.5 py-1.5 rounded-lg bg-rose-600/80 hover:bg-rose-500 border border-rose-300 text-white text-[11px] font-bold whitespace-nowrap'
        : 'px-2.5 py-1.5 rounded-lg bg-slate-950/90 hover:bg-rose-950/80 border border-rose-400/50 text-rose-200 text-[11px] font-semibold whitespace-nowrap';
    }
  }

  private renderIsoWireDrawer(): void {
    const frames = this.dashboard?.iso8583Frames ?? [];
    const btn0200 = this.rootEl.querySelector('#btn-iso-mti-0200');
    const btn0210 = this.rootEl.querySelector('#btn-iso-mti-0210');
    if (btn0200 && btn0210) {
      btn0200.className =
        this.isoActiveMti === '0200'
          ? 'px-2 py-0.5 rounded font-mono-num text-[10.5px] bg-cyan-500/25 border border-cyan-400/50 text-cyan-200 font-semibold'
          : 'px-2 py-0.5 rounded font-mono-num text-[10.5px] text-slate-300 hover:text-white';
      btn0210.className =
        this.isoActiveMti === '0210'
          ? 'px-2 py-0.5 rounded font-mono-num text-[10.5px] bg-cyan-500/25 border border-cyan-400/50 text-cyan-200 font-semibold'
          : 'px-2 py-0.5 rounded font-mono-num text-[10.5px] text-slate-300 hover:text-white';
    }

    const selectEl = this.rootEl.querySelector('#iso-tx-select') as HTMLSelectElement | null;
    if (selectEl) {
      const prevVal = this.isoSelectedTxId;
      selectEl.innerHTML = frames
        .map(
          (f) =>
            `<option value="${escapeHtml(f.snowflakeId)}">${escapeHtml(f.cardholderId)} → ${escapeHtml(f.merchantId)} [${escapeHtml(f.status)}]</option>`,
        )
        .join('');
      if (prevVal && frames.some((f) => f.snowflakeId === prevVal)) {
        selectEl.value = prevVal;
      } else if (frames[0]) {
        selectEl.value = frames[0].snowflakeId;
      }
    }

    const pair =
      (this.isoSelectedTxId
        ? frames.find((f) => f.snowflakeId === this.isoSelectedTxId)
        : undefined) ?? frames[0];
    if (!pair) {
      this.isoDrawerBodyEl.innerHTML = `<div class="col-span-12 text-slate-400">Waiting for live ISO 8583 authorization frames...</div>`;
      return;
    }

    const frame = this.isoActiveMti === '0200' ? pair.request0200 : pair.response0210;
    const matchedTx = this.dashboard?.transactions.find((t) => t.snowflakeId === pair.snowflakeId);
    const zkp = matchedTx?.zkpAttestation;

    const hexRowsHtml = frame.hexDump
      .map(
        (row) => `
        <div class="flex gap-2 leading-relaxed">
          <span class="text-slate-500 shrink-0">${escapeHtml(row.offset)}:</span>
          <span class="text-cyan-200 flex-1 break-all">${escapeHtml(row.hex)}</span>
          <span class="text-violet-300 shrink-0 hidden sm:inline">${escapeHtml(row.ascii)}</span>
        </div>
      `,
      )
      .join('');

    const fieldsRowsHtml = frame.fields
      .map(
        (f) => `
        <tr class="border-b border-slate-800/70 hover:bg-slate-900/50">
          <td class="py-1 pr-2 text-cyan-300 font-bold whitespace-nowrap">DE-${f.de}</td>
          <td class="py-1 pr-2 text-slate-300 whitespace-nowrap">${escapeHtml(f.name)}</td>
          <td class="py-1 pr-2 text-amber-200 break-all">${escapeHtml(f.rawValue)}</td>
          <td class="py-1 text-slate-200">${escapeHtml(f.decoded)}</td>
        </tr>
      `,
      )
      .join('');

    this.isoDrawerBodyEl.innerHTML = `
      <div class="lg:col-span-4 bg-slate-950/90 border border-slate-800 rounded-lg p-2.5 space-y-2 overflow-y-auto">
        <div class="flex flex-wrap items-center justify-between gap-1 border-b border-slate-800 pb-1.5">
          <span class="text-[10.5px] font-bold text-cyan-300">RAW HEX WIRE (${frame.byteLength} BYTES)</span>
          <span class="px-1.5 py-0.5 rounded bg-violet-500/20 border border-violet-400/40 text-violet-200 text-[9.5px]">MTI ${frame.mti}</span>
        </div>
        <div class="grid grid-cols-1 gap-1 text-[10px]">
          <div class="bg-slate-900/90 rounded px-2 py-1 border border-cyan-500/25">
            <span class="text-slate-400">Primary Bitmap (64b):</span>
            <span class="text-emerald-300 ml-1 font-semibold">${escapeHtml(frame.primaryBitmapHex)}</span>
          </div>
          <div class="bg-slate-900/90 rounded px-2 py-1 border border-violet-500/25">
            <span class="text-slate-400">Secondary Bitmap (64b):</span>
            <span class="text-violet-300 ml-1 font-semibold">${escapeHtml(frame.secondaryBitmapHex)}</span>
          </div>
        </div>
        <div class="bg-[#05070B] border border-slate-800/90 rounded p-2 text-[10px] space-y-0.5">
          ${hexRowsHtml}
        </div>
      </div>

      <div class="lg:col-span-5 bg-slate-950/90 border border-slate-800 rounded-lg p-2.5 space-y-2 overflow-y-auto">
        <div class="flex flex-wrap items-center justify-between gap-1 border-b border-slate-800 pb-1.5">
          <span class="text-[10.5px] font-bold text-emerald-300">DECODED FINANCIAL ELEMENTS (BITS: ${frame.activeBits.join(', ')})</span>
          ${
            zkp
              ? `<button type="button" id="btn-iso-inspect-zkp" data-zkp-tx="${escapeHtml(pair.snowflakeId)}" class="px-1.5 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-200 text-[9.5px] font-semibold">ZK-KYC ${escapeHtml(zkp.proofHash.slice(0, 8))}…</button>`
              : ''
          }
        </div>
        <table class="w-full text-left border-collapse text-[10px]">
          <thead class="text-slate-500 border-b border-slate-800">
            <tr>
              <th class="pb-1 pr-2">Field</th>
              <th class="pb-1 pr-2">Element</th>
              <th class="pb-1 pr-2">Wire Val</th>
              <th class="pb-1">Decoded Meaning</th>
            </tr>
          </thead>
          <tbody>${fieldsRowsHtml}</tbody>
        </table>
      </div>

      <div class="lg:col-span-3 bg-slate-950/90 border border-slate-800 rounded-lg p-2.5 space-y-1.5 overflow-y-auto">
        <div class="flex items-center justify-between border-b border-slate-800 pb-1.5">
          <span class="text-[10.5px] font-bold text-amber-300">JSON REST PAYLOAD</span>
          <span class="text-[9.5px] text-slate-400">Dual-Protocol</span>
        </div>
        <pre class="text-[10px] leading-relaxed text-slate-200 whitespace-pre-wrap break-all">${escapeHtml(JSON.stringify(pair.jsonPayload, null, 2))}</pre>
      </div>
    `;

    this.isoDrawerBodyEl.querySelector('#btn-iso-inspect-zkp')?.addEventListener('click', () => {
      this.openZkpModal(pair.snowflakeId);
    });
  }

  private openZkpModal(snowflakeId?: string): void {
    const tx =
      (snowflakeId
        ? this.dashboard?.transactions.find((t) => t.snowflakeId === snowflakeId)
        : undefined) ??
      this.dashboard?.transactions.find((t) => Boolean(t.zkpAttestation));
    if (!tx || !tx.zkpAttestation) return;

    this.zkpModalTxId = tx.snowflakeId;
    const z = tx.zkpAttestation;
    this.zkpModalEl.classList.remove('hidden');

    this.zkpModalBodyEl.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 bg-slate-950/90 border border-slate-800 rounded-xl p-3">
        <div>
          <div class="text-[10px] text-slate-400">CROSS-BORDER TRANSACTION CORRIDOR</div>
          <div class="text-sm font-bold text-cyan-300 mt-0.5">
            ${escapeHtml(tx.cardholderId)} (${escapeHtml(z.publicSignals.originCountry)}) → ${escapeHtml(tx.merchantId)} (${escapeHtml(z.publicSignals.destinationCountry)})
          </div>
          <div class="text-[10.5px] text-slate-400 mt-0.5">Snowflake ${escapeHtml(tx.snowflakeId)} · $${(tx.amountCents / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })}</div>
        </div>
        <span class="px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
          z.verified
            ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
            : 'bg-amber-500/20 border-amber-400/60 text-amber-200'
        }">${z.verified ? 'ZK-KYC VERIFIED' : 'SANCTIONS HOLD'}</span>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div class="bg-slate-950/90 border border-slate-800 rounded-lg p-2.5 space-y-1">
          <div class="text-[10px] text-slate-500">PROOF SCHEME &amp; CIRCUIT</div>
          <div class="text-cyan-200 font-semibold">${escapeHtml(z.scheme)}</div>
          <div class="text-[10.5px] text-slate-400">${escapeHtml(z.circuitId)} · VK ${escapeHtml(z.verifierKeyId)}</div>
        </div>
        <div class="bg-slate-950/90 border border-slate-800 rounded-lg p-2.5 space-y-1">
          <div class="text-[10px] text-slate-500">REGULATORY FRAMEWORK</div>
          <div class="text-emerald-300 font-semibold">${escapeHtml(z.publicSignals.regulatoryFramework)}</div>
          <div class="text-[10.5px] text-slate-400">Verify Latency: ${z.verificationTimeMs} ms · Raw PII Exposed: 0 bytes</div>
        </div>
      </div>

      <div class="bg-slate-950/90 border border-cyan-500/30 rounded-lg p-3 space-y-1.5 text-[10.5px]">
        <div class="text-[10px] text-cyan-300 font-semibold">CRYPTOGRAPHIC ZK-SNARK COMMITMENT &amp; PROOF DIGEST</div>
        <div class="break-all"><span class="text-slate-500">Proof Hash:</span> <span class="text-emerald-300">${escapeHtml(z.proofHash)}</span></div>
        <div class="break-all"><span class="text-slate-500">Commitment:</span> <span class="text-cyan-200">${escapeHtml(z.commitment)}</span></div>
        <div class="break-all"><span class="text-slate-500">Nullifier:</span> <span class="text-violet-300">${escapeHtml(z.nullifierHash)}</span></div>
        <div class="grid grid-cols-1 gap-1 pt-1 text-[10px] text-slate-400">
          <div class="truncate">π_A (G1): ${escapeHtml(z.proofPoints.pi_a)}</div>
          <div class="truncate">π_B (G2): ${escapeHtml(z.proofPoints.pi_b)}</div>
          <div class="truncate">π_C (G1): ${escapeHtml(z.proofPoints.pi_c)}</div>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div class="bg-slate-950/90 border border-slate-800 rounded-lg p-2.5 space-y-1">
          <div class="text-[10px] text-emerald-300 font-semibold">PUBLIC COMPLIANCE SIGNALS</div>
          <div class="text-[10.5px] text-slate-200">• Jurisdiction Cleared: <span class="text-emerald-300">${String(z.publicSignals.jurisdictionPassed)}</span></div>
          <div class="text-[10.5px] text-slate-200">• OFAC / Sanctions Check: <span class="${z.publicSignals.sanctionsCleared ? 'text-emerald-300' : 'text-rose-300'}">${String(z.publicSignals.sanctionsCleared)}</span></div>
          <div class="text-[10.5px] text-slate-200">• Statutory Tier Valid: <span class="text-emerald-300">${String(z.publicSignals.amountTierValid)}</span></div>
        </div>
        <div class="bg-slate-950/90 border border-slate-800 rounded-lg p-2.5 space-y-1">
          <div class="text-[10px] text-violet-300 font-semibold">SHIELDED PRIVATE WITNESS (NEVER EXPOSED)</div>
          ${z.redactedPiiFields
            .map(
              (field) =>
                `<div class="text-[10.5px] text-slate-400">• ${escapeHtml(field)}: <span class="text-rose-300">[REDACTED]</span></div>`,
            )
            .join('')}
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button type="button" id="btn-run-zkp-verify" class="px-4 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/60 text-emerald-200 text-xs font-bold">
          Verify Proof Mathematically
        </button>
        <span class="text-[10.5px] text-slate-400">Runs server-side Groth16 commitment &amp; pairing check</span>
      </div>
      <div id="zkp-verify-output" class="hidden rounded-lg bg-slate-950 border border-emerald-500/40 p-3 space-y-1.5 text-[10.5px]"></div>
    `;

    this.zkpModalBodyEl.querySelector('#btn-run-zkp-verify')?.addEventListener('click', async () => {
      const outEl = this.zkpModalBodyEl.querySelector('#zkp-verify-output');
      if (!outEl) return;
      outEl.classList.remove('hidden');
      outEl.innerHTML = `<span class="text-cyan-300">Verifying BN254 Groth16 commitment &amp; pairing constraints...</span>`;
      try {
        const res = await fetch('/api/zkp/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ snowflakeId: this.zkpModalTxId }),
        });
        const data = (await res.json()) as { verification?: ZkpVerificationResult; error?: string };
        if (!res.ok || !data.verification) {
          outEl.innerHTML = `<span class="text-rose-400">${escapeHtml(data.error || 'Verification failed')}</span>`;
          return;
        }
        const v = data.verification;
        outEl.innerHTML = `
          <div class="font-bold ${v.valid ? 'text-emerald-300' : 'text-amber-300'}">
            ${v.valid ? 'MATHEMATICAL PROOF VALID' : 'PROOF CONSTRAINT FLAGGED'} · ${v.elapsedMs} ms · PII Exposed: ${String(v.piiExposed)}
          </div>
          ${v.checks
            .map(
              (c) => `
              <div class="flex items-start gap-1.5 text-slate-200">
                <span class="${c.passed ? 'text-emerald-400' : 'text-rose-400'} font-bold">${c.passed ? '✓' : '✕'}</span>
                <span><strong class="text-slate-100">${escapeHtml(c.label)}:</strong> ${escapeHtml(c.detail)}</span>
              </div>
            `,
            )
            .join('')}
        `;
      } catch (err) {
        outEl.innerHTML = `<span class="text-rose-400">${escapeHtml(err instanceof Error ? err.message : String(err))}</span>`;
      }
    });
  }

  private sync3DArena(): void {
    if (!this.vaultArena3D || !this.dashboard) return;
    const t = this.dashboard.telemetry;
    this.vaultArena3D.updateFromTelemetry({
      tps: t.liveTps,
      p99Ms: t.p99LatencyMs,
      sccRings: t.sccRingCount,
      balanced: t.ledgerBalanced,
      scenario: t.scenario,
      merkleRootHash: t.merkleRootHash,
      totalDebitsCents: t.totalDebitsCents,
      totalCreditsCents: t.totalCreditsCents,
      kafkaLag: t.kafkaLag,
      activePublishedRules: t.activePublishedRules,
      shards: this.dashboard.hashRing,
      networkPartitionActive: Boolean(this.dashboard.raftQuorum?.partitionActive || t.networkPartitionActive),
      partitionedShardIds: this.dashboard.raftQuorum?.partitionedShardIds ?? t.partitionedShardIds ?? [],
    });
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
          blockedCards?: BlockedCardRecord[];
          flaggedTransactions?: TransactionEvent[];
          latestIso8583?: Iso8583WirePair;
          raftQuorum?: RaftQuorumState;
          latestKafka?: KafkaEventRecord;
          latestDossier?: ChargebackDossier;
          latestTimeTravelFrame?: TimeTravelFrame | null;
          rules?: CompiledPolicyRule[];
          hashRing?: HashRingNode[];
          rateLimiter?: DashboardState['rateLimiter'];
          deepMl?: DeepMlSnapshotPayload;
        };
        if (msg.type === 'snapshot' && msg.payload) {
          this.applyDashboard(msg.payload);
        } else if (msg.type === 'tick' && this.dashboard && msg.telemetry) {
          this.dashboard.telemetry = msg.telemetry;
          this.dashboard.history = [...this.dashboard.history.slice(-59), msg.telemetry];
          if (msg.latestTimeTravelFrame) {
            this.timeTravelFrames = [...this.timeTravelFrames.slice(-39), msg.latestTimeTravelFrame];
            this.dashboard.timeTravelFrames = this.timeTravelFrames;
          }
          if (Array.isArray(msg.rules)) {
            this.dashboard.rules = msg.rules;
          }
          if (Array.isArray(msg.blockedCards)) {
            this.dashboard.blockedCards = msg.blockedCards;
          }
          if (Array.isArray(msg.flaggedTransactions)) {
            this.dashboard.flaggedTransactions = msg.flaggedTransactions;
          }
          if (msg.latestTransaction) {
            this.dashboard.transactions = [
              msg.latestTransaction,
              ...this.dashboard.transactions.slice(0, 29),
            ];
          }
          if (msg.latestIso8583) {
            this.dashboard.iso8583Frames = [
              msg.latestIso8583,
              ...(this.dashboard.iso8583Frames ?? []).slice(0, 14),
            ];
          }
          if (msg.raftQuorum) {
            this.dashboard.raftQuorum = msg.raftQuorum;
          }
          if (msg.latestKafka) {
            this.dashboard.kafkaEvents = [
              msg.latestKafka,
              ...this.dashboard.kafkaEvents.slice(0, 24),
            ];
          }
          if (msg.hashRing) this.dashboard.hashRing = msg.hashRing;
          if (msg.rateLimiter) this.dashboard.rateLimiter = msg.rateLimiter;
          if (msg.deepMl) this.dashboard.deepMl = msg.deepMl;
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
      <div id="inspector-dna-slot"></div>
      <div class="bg-slate-950/85 border border-violet-500/30 rounded-lg p-3 space-y-2.5">
        <div class="flex items-center justify-between">
          <span class="text-[11px] font-mono-num text-violet-300 font-semibold">COUNTERFACTUAL "WHAT-IF" SLIDERS</span>
          <span id="cf-score-pill" class="px-1.5 py-0.5 rounded font-mono-num text-[10.5px] bg-amber-500/20 text-amber-300 border border-amber-500/40">—</span>
        </div>
        <div class="space-y-2 font-mono-num text-[10.5px]">
          <label class="block">
            <div class="flex justify-between text-slate-300 mb-0.5">
              <span>Device Velocity (1h)</span>
              <span id="cf-vel-val" class="text-cyan-300">7 tx/hr</span>
            </div>
            <input id="cf-vel" type="range" min="0" max="20" step="1" value="7" class="w-full accent-cyan-400" />
          </label>
          <label class="block">
            <div class="flex justify-between text-slate-300 mb-0.5">
              <span>Geo-Travel Distance</span>
              <span id="cf-geo-val" class="text-cyan-300">1,800 km</span>
            </div>
            <input id="cf-geo" type="range" min="0" max="10000" step="100" value="1800" class="w-full accent-cyan-400" />
          </label>
          <label class="block">
            <div class="flex justify-between text-slate-300 mb-0.5">
              <span>Merchant MCC Risk Prior</span>
              <span id="cf-mcc-val" class="text-cyan-300">62%</span>
            </div>
            <input id="cf-mcc" type="range" min="5" max="95" step="1" value="62" class="w-full accent-violet-400" />
          </label>
          <label class="block">
            <div class="flex justify-between text-slate-300 mb-0.5">
              <span>Transaction Amount</span>
              <span id="cf-amt-val" class="text-cyan-300">$2,200</span>
            </div>
            <input id="cf-amt" type="range" min="50" max="10000" step="50" value="2200" class="w-full accent-violet-400" />
          </label>
        </div>
        <div id="cf-boundary-out" class="p-2 rounded bg-slate-900/90 border border-slate-800 text-[11px] font-mono-num text-slate-200 leading-snug"></div>
      </div>
    `;

    const recomputeWhatIf = () => {
      const vel = Number((this.inspectorContentEl.querySelector('#cf-vel') as HTMLInputElement).value);
      const geo = Number((this.inspectorContentEl.querySelector('#cf-geo') as HTMLInputElement).value);
      const mcc = Number((this.inspectorContentEl.querySelector('#cf-mcc') as HTMLInputElement).value) / 100;
      const amt = Number((this.inspectorContentEl.querySelector('#cf-amt') as HTMLInputElement).value);

      const setLbl = (sel: string, txt: string) => {
        const el = this.inspectorContentEl.querySelector(sel);
        if (el) el.textContent = txt;
      };
      setLbl('#cf-vel-val', `${vel} tx/hr`);
      setLbl('#cf-geo-val', `${geo.toLocaleString()} km`);
      setLbl('#cf-mcc-val', `${Math.round(mcc * 100)}%`);
      setLbl('#cf-amt-val', `$${amt.toLocaleString()}`);

      const features = {
        amountUsd: amt,
        deviceVelocity1h: vel,
        geoDistanceKm: geo,
        timeDeltaHours: 1,
        sharedDevicesCount: vel >= 10 ? 3 : 1,
        mccRiskPrior: mcc,
        cardTestingBurstScore: amt < 100 && vel >= 12 ? 0.85 : 0.1,
        inFraudRing: false,
      };
      const scored = scoreTransactionRisk(features);
      const cf = computeCounterfactualBoundary(features);
      const pill = this.inspectorContentEl.querySelector('#cf-score-pill')!;
      pill.textContent = `${(scored.ensembleRiskScore * 100).toFixed(1)}% • ${cf.currentDecision.replace('DETERMINISTIC_', '').replace('TRIGGER_', '')}`;
      pill.className =
        cf.currentDecision === 'DETERMINISTIC_ESCROW_HOLD'
          ? 'px-1.5 py-0.5 rounded font-mono-num text-[10px] bg-rose-500/20 text-rose-300 border border-rose-500/45'
          : cf.currentDecision === 'TRIGGER_3DS_CHALLENGE'
            ? 'px-1.5 py-0.5 rounded font-mono-num text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/45'
            : 'px-1.5 py-0.5 rounded font-mono-num text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/45';

      const out = this.inspectorContentEl.querySelector('#cf-boundary-out')!;
      out.innerHTML = `
        <div class="text-slate-400 text-[10px] mb-0.5">IF=${scored.isolationForestScore.toFixed(2)} • XGB=${scored.xgboostScore.toFixed(2)} • ΔBoundary=${cf.distanceToBoundary.toFixed(3)}</div>
        <div class="text-cyan-200">${escapeHtml(cf.flipSummary)}</div>
      `;
    };

    for (const id of ['#cf-vel', '#cf-geo', '#cf-mcc', '#cf-amt']) {
      this.inspectorContentEl.querySelector(id)?.addEventListener('input', recomputeWhatIf);
    }
    recomputeWhatIf();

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
    const sel3d = this.selected3DEntity;

    if (sel3d && sel3d.kind === 'SHARD') {
      const statusBadge = sel3d.partitionedMinority
        ? '<span class="px-1.5 py-0.5 rounded text-[10px] font-mono-num bg-rose-500/25 text-rose-200 border border-rose-400/70">MINORITY HALTED</span>'
        : !sel3d.shard.healthy
          ? '<span class="px-1.5 py-0.5 rounded text-[10px] font-mono-num bg-rose-500/20 text-rose-300 border border-rose-500/45">FAILOVER DOWN</span>'
          : sel3d.compromised
            ? '<span class="px-1.5 py-0.5 rounded text-[10px] font-mono-num bg-rose-500/20 text-rose-300 border border-rose-500/45">SCC RING TRAFFIC</span>'
            : '<span class="px-1.5 py-0.5 rounded text-[10px] font-mono-num bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">HEALTHY</span>';

      nodeSlot.innerHTML = `
        <div class="text-[11px] font-mono-num text-slate-400 mb-1.5">3D SHARD TOWER METRICS</div>
        <div class="bg-slate-950/90 border border-cyan-500/40 rounded-lg p-3 space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <span class="font-mono-num font-bold text-cyan-300">${escapeHtml(sel3d.shard.id)} (S${sel3d.shard.shardIndex})</span>
            ${statusBadge}
          </div>
          <div class="bg-slate-900/90 border border-slate-800 rounded p-2 font-mono-num text-[10.5px]">
            <div class="text-[9.5px] text-slate-500">FNV-1A CONSISTENT HASH RANGE</div>
            <div class="text-violet-300 font-semibold mt-0.5">${escapeHtml(sel3d.hashRangeHex)}</div>
          </div>
          <div class="grid grid-cols-2 gap-1.5 font-mono-num text-[11px]">
            <div class="bg-slate-900 p-1.5 rounded">Active Conn: <span class="text-cyan-300">${sel3d.activeConnections}</span></div>
            <div class="bg-slate-900 p-1.5 rounded">Kafka Lag: <span class="${sel3d.kafkaLag > 20 ? 'text-amber-300' : 'text-emerald-300'}">${sel3d.kafkaLag} msg</span></div>
            <div class="bg-slate-900 p-1.5 rounded">Shard p99: <span class="${sel3d.p99Ms > 60 ? 'text-rose-300' : 'text-cyan-200'}">${sel3d.p99Ms.toFixed(1)} ms</span></div>
            <div class="bg-slate-900 p-1.5 rounded">Routed TX: <span class="text-slate-100">${sel3d.shard.routedCount.toLocaleString()}</span></div>
          </div>
          <button type="button" id="btn-3d-toggle-shard" data-shard-id="${escapeHtml(sel3d.shard.id)}" class="w-full py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 text-cyan-200 font-mono-num text-[11px] font-semibold">
            ${sel3d.shard.healthy ? 'Simulate Shard Failover (Mark Down)' : 'Restore Shard to Hash Ring'}
          </button>
        </div>
      `;
      nodeSlot.querySelector('#btn-3d-toggle-shard')?.addEventListener('click', async () => {
        await fetch('/api/hash-ring/toggle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nodeId: sel3d.shard.id }),
        });
        await this.refreshDashboard();
      });
    } else if (sel3d && sel3d.kind === 'VAULT') {
      nodeSlot.innerHTML = `
        <div class="text-[11px] font-mono-num text-slate-400 mb-1.5">3D ACID VAULT CORE INSPECTOR</div>
        <div class="bg-slate-950/90 border border-cyan-500/40 rounded-lg p-3 space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <span class="font-mono-num font-bold text-cyan-300">CENTRAL ACID VAULT</span>
            <span class="px-1.5 py-0.5 rounded text-[10px] font-mono-num ${
              sel3d.balanced
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40'
                : 'bg-rose-500/20 text-rose-300 border border-rose-500/45'
            }">${sel3d.balanced ? 'SUM(DR) = SUM(CR)' : 'DRIFT ALERT'}</span>
          </div>
          <div class="bg-slate-900/90 border border-slate-800 rounded p-2 font-mono-num text-[10.5px]">
            <div class="text-[9.5px] text-slate-500">SHA-256 MERKLE COMMIT ROOT</div>
            <div class="text-emerald-300 font-semibold mt-0.5 truncate">${escapeHtml(sel3d.merkleRootHash)}</div>
          </div>
          <div class="grid grid-cols-2 gap-1.5 font-mono-num text-[11px]">
            <div class="bg-slate-900 p-1.5 rounded">Total Debits: <span class="text-cyan-200">$${(sel3d.totalDebitsCents / 100).toLocaleString()}</span></div>
            <div class="bg-slate-900 p-1.5 rounded">Total Credits: <span class="text-cyan-200">$${(sel3d.totalCreditsCents / 100).toLocaleString()}</span></div>
            <div class="bg-slate-900 p-1.5 rounded">Live TPS: <span class="text-cyan-300">${sel3d.tps}</span></div>
            <div class="bg-slate-900 p-1.5 rounded">Active Rules: <span class="text-violet-300">${sel3d.activePublishedRules}</span></div>
          </div>
        </div>
      `;
    } else {
      const blockedCard =
        sel && sel.node.kind === 'CARDHOLDER'
          ? (this.dashboard?.blockedCards ?? []).find((c) => c.cardholderId === sel.node.id) ?? null
          : null;
      const cardControlHtml =
        sel && sel.node.kind === 'CARDHOLDER'
          ? blockedCard
            ? `
              <div class="rounded-lg bg-rose-950/45 border border-rose-500/50 p-2 space-y-1.5 font-mono-num text-[10.5px]">
                <div class="flex items-center justify-between gap-1">
                  <span class="text-rose-200 font-bold">CARD AUTO-BLOCKED</span>
                  <span class="text-rose-300">${escapeHtml(blockedCard.maskedCardNumber)}</span>
                </div>
                <div class="text-slate-300 text-[10px]">${escapeHtml(blockedCard.reason)}</div>
                <button type="button" id="btn-inspector-unblock-card" data-card-id="${escapeHtml(sel.node.id)}" class="w-full py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-200 font-semibold cursor-pointer">
                  Unblock Card
                </button>
              </div>
            `
            : `
              <div class="flex items-center justify-between gap-2 pt-1 font-mono-num text-[10.5px]">
                <span class="text-emerald-300">CARD STATUS: ACTIVE</span>
                <button type="button" id="btn-inspector-block-card" data-card-id="${escapeHtml(sel.node.id)}" class="px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/45 text-rose-200 font-semibold cursor-pointer">
                  Block Card
                </button>
              </div>
            `
          : '';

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
            ${cardControlHtml}
          </div>
        `
            : `
          <div class="bg-slate-950/75 border border-slate-800 rounded-lg p-3 text-slate-400">
            ${
              this.canvasVizMode === '3d'
                ? 'Click any Shard Tower or the Central ACID Vault Core in the 3D Arena to inspect live Consistent Hash range, Kafka lag, and connections.'
                : 'Click any node in the 2D Topology Graph to isolate its neighborhood and inspect Tarjan SCC & PageRank risk.'
            }
          </div>
        `
        }
      `;

      nodeSlot.querySelector('#btn-inspector-block-card')?.addEventListener('click', async () => {
        if (!sel) return;
        await fetch(`/api/cards/${encodeURIComponent(sel.node.id)}/block`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason: 'Blocked manually by analyst from Forensics Inspector' }),
        });
        await this.refreshDashboard();
      });
      nodeSlot.querySelector('#btn-inspector-unblock-card')?.addEventListener('click', async () => {
        if (!sel) return;
        await fetch(`/api/cards/${encodeURIComponent(sel.node.id)}/unblock`, {
          method: 'POST',
        });
        await this.refreshDashboard();
      });
    }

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

    const flaggedAlertHtml = latestTx.flagged
      ? `
        <div class="px-2.5 py-1.5 rounded-lg font-mono-num text-[10.5px] border ${
          latestTx.cardAutoBlocked || latestTx.status === 'CARD_BLOCKED'
            ? 'bg-rose-950/55 border-rose-500/60 text-rose-200'
            : 'bg-amber-950/45 border-amber-500/50 text-amber-200'
        }">
          <div class="font-bold">
            ${latestTx.cardAutoBlocked || latestTx.status === 'CARD_BLOCKED' ? 'CARD AUTO-BLOCKED &amp; TX FLAGGED (DE-39: 59)' : 'SUSPICIOUS TRANSACTION FLAGGED'}
          </div>
          <div class="text-[10px] text-slate-300 mt-0.5">${escapeHtml(latestTx.flagReason ?? 'Flagged by real-time fraud engine')}</div>
        </div>
      `
      : '';

    const crossBorderTx =
      latestTx.zkpAttestation
        ? latestTx
        : this.dashboard?.transactions.find((t) => Boolean(t.zkpAttestation));
    const zkpBadgeHtml = crossBorderTx?.zkpAttestation
      ? `
        <button type="button" id="btn-inspector-zkp" data-zkp-tx="${escapeHtml(crossBorderTx.snowflakeId)}" class="w-full text-left px-2.5 py-1.5 rounded-lg bg-emerald-950/45 hover:bg-emerald-950/75 border border-emerald-400/50 transition-colors font-mono-num">
          <div class="flex items-center justify-between gap-1.5 text-[10.5px]">
            <span class="text-emerald-300 font-bold">ZK-KYC Verified</span>
            <span class="text-cyan-300">${escapeHtml(crossBorderTx.zkpAttestation.publicSignals.originCountry)} → ${escapeHtml(crossBorderTx.zkpAttestation.publicSignals.destinationCountry)}</span>
          </div>
          <div class="text-[9.5px] text-slate-400 truncate mt-0.5">
            zk-SNARK ${escapeHtml(crossBorderTx.zkpAttestation.proofHash.slice(0, 22))}… · Inspect Proof (0 PII)
          </div>
        </button>
      `
      : '';

    mlSlot.innerHTML = `
      <div class="bg-slate-950/80 border border-slate-800 rounded-lg p-3 space-y-2">
        <div class="flex items-center justify-between">
          <span class="text-[11px] font-mono-num text-slate-400">LATEST ML &amp; SHAP ENSEMBLE</span>
          <span class="font-mono-num text-[11px] text-cyan-300">${(latestTx.risk.ensembleRiskScore * 100).toFixed(1)}%</span>
        </div>
        <div class="font-mono-num text-[11px] text-slate-300">
          ${escapeHtml(latestTx.cardholderId)} → ${escapeHtml(latestTx.merchantId)} ($${(latestTx.amountCents / 100).toFixed(2)})
        </div>
        ${flaggedAlertHtml}
        ${zkpBadgeHtml}
        <div class="grid grid-cols-2 gap-1.5 font-mono-num text-[10px] text-slate-400">
          <div>IsoForest: <span class="text-slate-200">${latestTx.risk.isolationForestScore.toFixed(2)}</span></div>
          <div>XGBoost: <span class="text-slate-200">${latestTx.risk.xgboostScore.toFixed(2)}</span></div>
        </div>
        <div class="space-y-1.5 pt-1">${shapHtml}</div>
        <div class="flex gap-1.5 pt-1">
          <button type="button" id="btn-inspector-triage" class="flex-1 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/45 text-violet-200 text-xs font-semibold">
            Dispute Desk
          </button>
          <button type="button" id="btn-inspector-iso" class="px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 text-cyan-200 font-mono-num text-[11px] font-semibold">
            ISO 8583
          </button>
        </div>
      </div>
    `;

    mlSlot.querySelector('#btn-inspector-zkp')?.addEventListener('click', () => {
      if (crossBorderTx) this.openZkpModal(crossBorderTx.snowflakeId);
    });
    mlSlot.querySelector('#btn-inspector-iso')?.addEventListener('click', () => {
      this.isoSelectedTxId = latestTx.snowflakeId;
      this.isoDrawerOpen = true;
      this.isoDrawerEl.classList.remove('hidden');
      this.renderIsoWireDrawer();
    });
    mlSlot.querySelector('#btn-inspector-triage')?.addEventListener('click', async () => {
      this.switchTab('warroom');
      await this.warRoomView.runTriage(latestTx.snowflakeId);
    });

    const dnaSlot = this.inspectorContentEl.querySelector('#inspector-dna-slot');
    const rawDna = this.selectedDnaOverride ?? this.dashboard?.deepMl?.transactionDna ?? null;
    const dna = rawDna && Array.isArray(rawDna.events) ? rawDna : null;
    if (dnaSlot && dna) {
      const riskPct = (dna.sequenceRiskScore * 100).toFixed(1);
      const dnaFlagLabel = dna.smurfingSplitDetected
        ? 'SMURFING SPLIT'
        : dna.probeToBurstDetected
          ? 'PROBE-TO-BURST'
          : dna.sequenceRiskScore >= 0.65
            ? 'SEQ ANOMALY'
            : 'NOMINAL SEQ';
      const dnaFlagClass =
        dna.smurfingSplitDetected || dna.probeToBurstDetected || dna.sequenceRiskScore >= 0.7
          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/45'
          : dna.sequenceRiskScore >= 0.5
            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/45'
            : 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40';

      const maxWeight = Math.max(0.18, ...dna.events.map((e) => e.attentionWeight));
      const heatmapCells = dna.events
        .map((ev) => {
          const intensity = Math.min(1, ev.attentionWeight / maxWeight);
          const isHot = ev.tag === 'SMURF_SPLIT' || ev.tag === 'PROBE_PING' || ev.tag === 'BURST_SPIKE';
          const bg = isHot
            ? `rgba(239, 68, 68, ${(0.18 + intensity * 0.62).toFixed(2)})`
            : ev.tag === 'DEVICE_SWITCH'
              ? `rgba(245, 158, 11, ${(0.18 + intensity * 0.56).toFixed(2)})`
              : `rgba(0, 240, 255, ${(0.10 + intensity * 0.45).toFixed(2)})`;
          const borderColor = isHot
            ? 'rgba(248, 113, 113, 0.7)'
            : ev.tag === 'DEVICE_SWITCH'
              ? 'rgba(251, 191, 36, 0.6)'
              : 'rgba(34, 211, 238, 0.45)';
          const shortTag =
            ev.tag === 'PROBE_PING'
              ? 'PRB'
              : ev.tag === 'SMURF_SPLIT'
                ? 'SMF'
                : ev.tag === 'BURST_SPIKE'
                  ? 'BST'
                  : ev.tag === 'DEVICE_SWITCH'
                    ? 'DEV'
                    : 'OK';
          return `
            <div title="#${ev.index} ${escapeHtml(ev.merchantId)} ($${ev.amountUsd.toFixed(2)}) • Attn ${(ev.attentionWeight * 100).toFixed(1)}% • ${ev.tag}" class="rounded px-1 py-1.5 text-center font-mono-num" style="background:${bg};border:1px solid ${borderColor}">
              <div class="text-[8.5px] text-slate-200/90 leading-none">#${ev.index}</div>
              <div class="text-[10px] font-bold text-white leading-tight mt-0.5">${Math.round(ev.attentionWeight * 100)}%</div>
              <div class="text-[8px] text-slate-200/80 leading-none mt-0.5">${shortTag}</div>
            </div>
          `;
        })
        .join('');

      const timelineRows = dna.events
        .map((ev) => {
          const tLabel = new Date(ev.timestamp).toLocaleTimeString([], {
            hour12: false,
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          });
          const tagClass =
            ev.tag === 'SMURF_SPLIT' || ev.tag === 'PROBE_PING' || ev.tag === 'BURST_SPIKE'
              ? 'text-rose-300'
              : ev.tag === 'DEVICE_SWITCH'
                ? 'text-amber-300'
                : 'text-slate-400';
          return `
            <div class="grid grid-cols-12 items-center gap-1 py-1 border-b border-slate-800/60 last:border-0 font-mono-num text-[10px]">
              <span class="col-span-2 text-slate-500">#${ev.index} ${ev.index === 1 ? 'base' : `+${ev.deltaSecFromPrev}s`}</span>
              <span class="col-span-3 text-slate-100 font-semibold text-right">$${ev.amountUsd.toFixed(2)}</span>
              <span class="col-span-2 text-cyan-300 text-center">${escapeHtml(ev.mcc)}</span>
              <span class="col-span-3 text-slate-400 truncate" title="${escapeHtml(ev.deviceId)} @ ${tLabel}">${escapeHtml(ev.deviceId)}</span>
              <span class="col-span-2 text-right font-semibold ${tagClass}">${Math.round(ev.attentionWeight * 100)}%</span>
            </div>
          `;
        })
        .join('');

      dnaSlot.innerHTML = `
        <div class="bg-slate-950/90 border border-cyan-500/35 rounded-lg p-3 space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[10.5px] font-mono-num text-cyan-300 font-semibold">TRANSACTION DNA TRANSFORMER</span>
            <span class="px-1.5 py-0.5 rounded font-mono-num text-[9.5px] font-semibold ${dnaFlagClass}">${dnaFlagLabel} • ${riskPct}%</span>
          </div>

          <div class="grid grid-cols-3 gap-1.5 font-mono-num text-[10px]">
            <div class="bg-slate-900/90 border border-slate-800 rounded p-1.5">
              <div class="text-[9px] text-slate-500">CARDHOLDER</div>
              <div class="text-cyan-200 font-semibold truncate">${escapeHtml(dna.cardholderId)}</div>
            </div>
            <div class="bg-slate-900/90 border border-slate-800 rounded p-1.5">
              <div class="text-[9px] text-slate-500">TIME ENTROPY</div>
              <div class="${dna.interArrivalEntropy < 0.45 ? 'text-rose-300' : 'text-emerald-300'} font-semibold">${dna.interArrivalEntropy.toFixed(2)} H</div>
            </div>
            <div class="bg-slate-900/90 border border-slate-800 rounded p-1.5">
              <div class="text-[9px] text-slate-500">AMT ACCEL</div>
              <div class="${dna.amountAcceleration > 2.2 ? 'text-amber-300' : 'text-slate-100'} font-semibold">${dna.amountAcceleration.toFixed(1)}×</div>
            </div>
          </div>

          <div class="space-y-1">
            <div class="flex items-center justify-between font-mono-num text-[9.5px] text-slate-400">
              <span>SELF-ATTENTION WEIGHT HEATMAP (8-EVENT SEQ)</span>
              <span class="text-cyan-300">Peak #${dna.peakAttentionIndex + 1}</span>
            </div>
            <div class="grid grid-cols-4 gap-1">${heatmapCells}</div>
          </div>

          <div class="bg-slate-900/75 border border-slate-800 rounded p-2">
            <div class="grid grid-cols-12 gap-1 pb-1 mb-1 border-b border-slate-800 font-mono-num text-[9px] text-slate-500">
              <span class="col-span-2">STEP</span>
              <span class="col-span-3 text-right">AMT</span>
              <span class="col-span-2 text-center">MCC</span>
              <span class="col-span-3">DEVICE</span>
              <span class="col-span-2 text-right">ATTN</span>
            </div>
            ${timelineRows}
          </div>

          <div class="p-2 rounded bg-slate-900/90 border border-cyan-500/20 text-[10.5px] text-slate-200 leading-snug">
            ${escapeHtml(dna.explanation)}
          </div>
        </div>
      `;
    }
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
