import { acousticAlerts } from '../acousticAlerts.ts';
import {
  getPhaseLabel,
  type ThreatSimState,
} from '../../engine/threatSimLogic.ts';
import { ThreatDefenseArena3D } from '../../xr/ThreatDefenseArena3D.ts';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface ThreatSimulationEvent {
  id: string;
  timestamp: string;
  attackerName: string;
  ipAddress: string;
  attackType: string;
  amountAtRisk: number;
  status: 'BLOCKED' | 'ESCROW_LOCKED' | 'MITIGATED' | 'AUTONOMOUS_DEFLECTED';
}

interface ExternalThreatFeedItem {
  id: string;
  source: string;
  indicator: string;
  title: string;
  targetVector: string;
  severity: 'CRITICAL' | 'HIGH' | 'ELEVATED';
  publishedAt: string;
  summary: string;
  riskScore: number;
  simulatedAmountRs: number;
  referenceUrl: string;
}

interface ExternalThreatFeedResponse {
  fetchedAt: number;
  sourceMode: 'live-external' | 'cached-baseline';
  items: ExternalThreatFeedItem[];
  sourcesOnline: string[];
  cached?: boolean;
}

export class ThreatDefenseView {
  readonly root: HTMLElement;

  private arena3D: ThreatDefenseArena3D | null = null;
  private isTabActive = false;

  private blockedCount = 1482;
  private moneySavedRs = 51480200;
  private threatVelocityHistory: number[] = [42, 58, 66, 79, 94, 88, 112, 126, 119, 138, 152, 146];
  private savedRsHistory: number[] = [38, 52, 64, 71, 86, 92, 108, 114, 129, 134, 148, 162];

  private threatLogs: ThreatSimulationEvent[] = [
    {
      id: 'THR-9501',
      timestamp: new Date().toLocaleTimeString(),
      attackerName: 'DarkSyndicate APT-40',
      ipAddress: '185.220.101.14',
      attackType: 'MITM Payment Rail Hijack',
      amountAtRisk: 215000,
      status: 'BLOCKED',
    },
    {
      id: 'THR-9500',
      timestamp: new Date(Date.now() - 18000).toLocaleTimeString(),
      attackerName: 'Botnet Cluster #19',
      ipAddress: '45.154.255.102',
      attackType: 'Card-Testing Micro-Burst',
      amountAtRisk: 34000,
      status: 'AUTONOMOUS_DEFLECTED',
    },
  ];

  private terminalLogs: string[] = [
    'root@aegis-volt:~# aegis-3d-sim --watch-rails --volt-wall --currency=INR',
    '[+] 3D Diorama online: Human POS ➔ AI Volt Wall ➔ Bank Vault ➔ Merchant.',
    '[+] 5-second cyber-fraud alert synthesizer armed.',
    '[AI-WALL] Monitoring for hacker workstation hijack attempts...',
  ];

  private externalFeedItems: ExternalThreatFeedItem[] = [];
  private externalFeedMode: 'live-external' | 'cached-baseline' = 'cached-baseline';
  private externalSourcesOnline: string[] = [];
  private externalFeedLoading = false;

  private chartCanvasCtx: CanvasRenderingContext2D | null = null;
  private chartResizeObserver: ResizeObserver | null = null;
  private unsubMute: (() => void) | null = null;

  constructor() {
    this.root = document.createElement('div');
    this.root.className = 'h-full w-full overflow-y-auto p-3 sm:p-4 lg:p-5 space-y-4';
    this.buildLayout();
    this.initArena3D();
    this.initChartCanvas();
    this.unsubMute = acousticAlerts.onMuteChange(() => this.syncSoundButton());
    this.syncSoundButton();
    void this.loadExternalThreatFeed(false);
  }

  private buildLayout(): void {
    this.root.innerHTML = `
      <!-- TOP CONTROL BAR -->
      <div class="aegis-panel rounded-xl p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-sm font-bold tracking-wide text-slate-100">
            3D HACKER DEFENSE &amp; VOLT WALL SIMULATION THEATER
          </h2>
          <p class="text-xs text-slate-400">
            Full 3D video simulation: human card routing in Rupees (₹), seated hacker intercept attempt, dynamic Volt Wall shield, 5s alert siren &amp; live external threat feed.
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button type="button" id="td-play-pause-btn" class="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold cursor-pointer">
            ⏸ Pause 3D Video
          </button>
          <button type="button" id="td-sound-btn" class="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-cyan-500/40 text-cyan-200 text-xs font-mono-num font-semibold cursor-pointer">
            🔇 5s Alert Sound: Muted
          </button>
          <button type="button" id="td-trigger-legit-btn" class="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 text-xs font-semibold cursor-pointer">
            ✓ Simulate Legit ₹ Payment
          </button>
          <button type="button" id="td-trigger-attack-btn" data-testid="td-trigger-attack-btn" class="px-3.5 py-1.5 rounded-lg bg-rose-500/25 hover:bg-rose-500/35 border border-rose-400/70 text-rose-100 text-xs font-bold shadow cursor-pointer">
            🚨 Simulate Fraud Attack + 5s Sound
          </button>
        </div>
      </div>

      <!-- FULL 3D VIDEO SIMULATION ARENA -->
      <section class="aegis-panel rounded-xl p-3.5 sm:p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2.5 flex-wrap">
            <span id="td-phase-badge" data-testid="td-phase-badge" data-sim-phase="ROUTING_START" class="px-3 py-1 rounded-lg bg-cyan-950/90 border border-cyan-400/60 text-xs font-mono-num font-bold text-cyan-200">
              USER INITIATING CARD PAYMENT (₹48,500)
            </span>
            <span id="td-alert-timer-badge" class="hidden px-2.5 py-1 rounded-lg bg-rose-950 border border-rose-400 text-xs font-mono-num font-bold text-rose-200">
              🚨 5S ALERT: 5.0s
            </span>
          </div>

          <div class="flex items-center gap-2">
            <span id="td-wave-meta" class="font-mono-num text-[11px] text-slate-300">
              Vector: MITM Card Hijack Attempt • ₹48,500
            </span>
            <button type="button" id="td-reset-cam-btn" class="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300 cursor-pointer">
              Reset 3D View
            </button>
          </div>
        </div>

        <!-- THREE.JS 3D CANVAS CONTAINER (NO backdrop-blur OVER WEBGL CANVAS) -->
        <div class="relative w-full h-[380px] sm:h-[430px] lg:h-[460px] rounded-xl overflow-hidden bg-[#04070d] border border-cyan-500/30">
          <canvas id="td-3d-canvas" data-testid="td-3d-canvas" class="w-full h-full block"></canvas>

          <!-- SOLID NON-BLURRED HUD LEGEND OVERLAY -->
          <div class="pointer-events-none absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2">
            <div class="px-2.5 py-1 rounded-lg bg-[#080d17]/90 border border-slate-700/90 font-mono-num text-[10.5px] text-slate-200 flex flex-wrap items-center gap-3">
              <span class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-sky-400 inline-block"></span>Human + Card</span>
              <span class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-rose-500 inline-block"></span>Hacker @ PC</span>
              <span class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-emerald-400 inline-block"></span>Volt Wall Shield</span>
              <span class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-violet-400 inline-block"></span>Bank Vault</span>
              <span class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-amber-400 inline-block"></span>Merchant</span>
            </div>
            <div class="px-2.5 py-1 rounded-lg bg-[#080d17]/90 border border-slate-700/90 font-mono-num text-[10px] text-slate-300">
              Drag: Orbit 3D • Scroll: Zoom
            </div>
          </div>

          <!-- PROGRESS TIMELINE BAR AT BOTTOM OF 3D THEATER -->
          <div class="pointer-events-none absolute bottom-3 left-3 right-3 flex items-center gap-3 px-3 py-2 rounded-lg bg-[#080d17]/90 border border-slate-700/90">
            <span class="font-mono-num text-[10.5px] text-cyan-300 font-semibold shrink-0">3D TIMELINE</span>
            <div class="flex-1 h-2 rounded-full bg-slate-900 border border-slate-800 overflow-hidden">
              <div id="td-3d-progress-bar" class="h-full bg-gradient-to-r from-cyan-400 via-rose-500 to-emerald-400" style="width: 0%"></div>
            </div>
            <span id="td-3d-outcome-pill" class="font-mono-num text-[10.5px] font-bold text-emerald-300 shrink-0">
              VAULT GUARD ARMED
            </span>
          </div>
        </div>

        <!-- ATTACK SCENARIO PRESETS -->
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-2">
          <button type="button" data-attack="Credential Stuffing Attack" data-amt="64500" class="td-attack-btn px-3 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 text-xs font-semibold cursor-pointer">
            Credential Stuffing (₹64,500)
          </button>
          <button type="button" data-attack="Card-Testing Micro-Burst" data-amt="32800" class="td-attack-btn px-3 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-xs font-semibold cursor-pointer">
            Card-Testing Burst (₹32,800)
          </button>
          <button type="button" data-attack="Man-in-the-Middle Hijack" data-amt="118000" class="td-attack-btn px-3 py-2 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/40 text-violet-200 text-xs font-semibold cursor-pointer">
            MITM Intercept (₹1,18,000)
          </button>
          <button type="button" data-attack="Distributed Botnet Attack" data-amt="87400" class="td-attack-btn px-3 py-2 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-xs font-semibold cursor-pointer">
            Botnet Rail Flood (₹87,400)
          </button>
        </div>
      </section>

      <!-- LOWER GRID: LIVE EXTERNAL THREAT INTELLIGENCE FEED + METRICS / GRAPHS / LOGS -->
      <div class="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <!-- LIVE EXTERNAL THREAT INTELLIGENCE FEED WIDGET -->
        <section class="aegis-panel rounded-xl p-4 xl:col-span-6 space-y-3 flex flex-col">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="text-xs font-bold tracking-wide text-cyan-300 uppercase">
                Live External Threat Intelligence Feed
              </h3>
              <p class="text-[11px] text-slate-400">
                Real-time CISA KEV vulnerabilities &amp; Abuse.ch Feodo botnet indicators mapped to AegisPay defenses.
              </p>
            </div>
            <div class="flex items-center gap-2">
              <span id="td-feed-source-badge" class="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono-num text-[10px] text-cyan-300">
                Loading feed...
              </span>
              <button type="button" id="td-feed-refresh-btn" class="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 text-cyan-200 text-[11px] font-semibold cursor-pointer">
                ↻ Refresh
              </button>
            </div>
          </div>

          <div id="td-threat-feed-list" data-testid="td-threat-feed" class="bg-slate-950/90 border border-slate-800 rounded-xl p-3 h-[370px] overflow-y-auto space-y-2.5">
            <div class="text-xs font-mono-num text-slate-400 py-8 text-center">
              Fetching live external threat intelligence...
            </div>
          </div>
        </section>

        <!-- DEFENSE METRICS, WORKING CHART, TERMINAL & INTERCEPTION LOG -->
        <section class="aegis-panel rounded-xl p-4 xl:col-span-6 space-y-3.5 flex flex-col justify-between">
          <div class="grid grid-cols-2 gap-3">
            <div class="bg-slate-950/90 border border-slate-800 rounded-xl p-3">
              <div class="text-[11px] text-slate-400">Threats Neutralized</div>
              <div id="td-stat-blocked" class="text-xl font-mono-num font-bold text-cyan-300 mt-0.5">${this.blockedCount.toLocaleString('en-IN')}</div>
            </div>
            <div class="bg-slate-950/90 border border-slate-800 rounded-xl p-3">
              <div class="text-[11px] text-slate-400">Total User Money Saved (₹)</div>
              <div id="td-stat-saved" class="text-xl font-mono-num font-bold text-emerald-400 mt-0.5 truncate">₹${this.moneySavedRs.toLocaleString('en-IN')}</div>
            </div>
          </div>

          <div class="space-y-1.5">
            <div class="flex items-center justify-between text-xs text-slate-300">
              <span class="font-semibold">Live Threat Velocity &amp; Blocked Rupees (₹k)</span>
              <span class="font-mono-num text-[10px] text-emerald-400">● LIVE STREAMING</span>
            </div>
            <div class="bg-slate-950 border border-slate-800 rounded-xl p-2.5 h-36 relative">
              <canvas id="td-chart-canvas" class="w-full h-full block"></canvas>
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div class="space-y-1">
              <div class="text-[11px] font-semibold text-slate-300">Live Sentinel Terminal</div>
              <div id="td-terminal-box" class="bg-black border border-slate-800 rounded-xl p-2.5 h-36 overflow-y-auto font-mono-num text-[10.5px] text-emerald-400 space-y-1">
                ${this.terminalLogs.map((l) => `<div>${escapeHtml(l)}</div>`).join('')}
              </div>
            </div>
            <div class="space-y-1">
              <div class="text-[11px] font-semibold text-slate-300">Vault Interception Log</div>
              <div id="td-log-container" class="bg-slate-950 border border-slate-800 rounded-xl p-2.5 h-36 overflow-y-auto space-y-2 font-mono-num text-[10.5px]">
                ${this.renderLogsHtml()}
              </div>
            </div>
          </div>
        </section>
      </div>
    `;

    this.root.querySelector('#td-play-pause-btn')?.addEventListener('click', () => {
      if (!this.arena3D) return;
      const playing = this.arena3D.togglePlayPause();
      const btn = this.root.querySelector('#td-play-pause-btn');
      if (btn) btn.textContent = playing ? '⏸ Pause 3D Video' : '▶ Resume 3D Video';
    });

    this.root.querySelector('#td-sound-btn')?.addEventListener('click', () => {
      acousticAlerts.setMuted(!acousticAlerts.muted);
      if (!acousticAlerts.muted) {
        acousticAlerts.playAlertPing('info');
      }
      this.syncSoundButton();
    });

    this.root.querySelector('#td-trigger-attack-btn')?.addEventListener('click', () => {
      this.launchAttackWave('Cyber Hijack & Card Intercept', 94500, true);
    });

    this.root.querySelector('#td-trigger-legit-btn')?.addEventListener('click', () => {
      this.arena3D?.triggerWave('legit', 'Verified Retail Card Routing', 24800);
      this.pushTerminalLog('[ROUTE] User initiating verified card payment ₹24,800...');
    });

    this.root.querySelector('#td-reset-cam-btn')?.addEventListener('click', () => {
      this.arena3D?.resetCamera();
    });

    this.root.querySelector('#td-feed-refresh-btn')?.addEventListener('click', () => {
      void this.loadExternalThreatFeed(true);
    });

    this.root.querySelectorAll('.td-attack-btn').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        const el = ev.currentTarget as HTMLElement;
        const name = el.getAttribute('data-attack') || 'Cyber Attack';
        const amt = Number(el.getAttribute('data-amt') || 48500);
        this.launchAttackWave(name, amt, true);
      });
    });
  }

  private launchAttackWave(attackName: string, amountRs: number, fromUserGesture: boolean): void {
    this.arena3D?.triggerWave('attack', attackName, amountRs, fromUserGesture);
    this.pushTerminalLog(
      `[ATTACK] ${attackName} attempting hijack on ₹${amountRs.toLocaleString('en-IN')} transaction!`,
    );
    const played = acousticAlerts.playCyberAlert5s(fromUserGesture);
    this.syncSoundButton();
    if (played) {
      this.pushTerminalLog('[ALARM] 5-second cyber-fraud alert siren triggered; Volt Wall deploying.');
    }
  }

  private syncSoundButton(): void {
    const btn = this.root.querySelector('#td-sound-btn');
    if (!btn) return;
    if (acousticAlerts.muted) {
      btn.textContent = '🔇 5s Alert Sound: Muted';
      btn.classList.remove('border-emerald-400/60', 'text-emerald-200');
      btn.classList.add('border-cyan-500/40', 'text-cyan-200');
    } else {
      btn.textContent = '🔊 5s Alert Sound: Armed';
      btn.classList.remove('border-cyan-500/40', 'text-cyan-200');
      btn.classList.add('border-emerald-400/60', 'text-emerald-200');
    }
  }

  private initArena3D(): void {
    const canvas = this.root.querySelector('#td-3d-canvas') as HTMLCanvasElement | null;
    if (!canvas) return;
    this.arena3D = new ThreatDefenseArena3D(canvas, {
      onStateTick: (state) => this.updateSimulationHud(state),
      onAlertTriggered: (state) => {
        this.pushTerminalLog(
          `[AI-WALL] Hijack attempt detected on ${state.attackName}! Deploying Volt Wall (5s Alert).`,
        );
        if (!acousticAlerts.muted && !acousticAlerts.isSirenPlaying()) {
          acousticAlerts.playCyberAlert5s(false);
        }
      },
      onAttackBlockedSaved: (state) => {
        this.recordBlockedThreat(state.attackName, state.amountRs);
      },
      onLegitSettled: (state) => {
        this.pushTerminalLog(
          `[SETTLED] Verified payment ₹${state.amountRs.toLocaleString('en-IN')} cleared to Merchant.`,
        );
      },
      onWaveFinished: () => {},
    });
  }

  public setActive(active: boolean): void {
    this.isTabActive = active;
    this.arena3D?.setVisible(active);
    if (active) {
      requestAnimationFrame(() => {
        this.arena3D?.resize();
        this.drawChart();
      });
    }
  }

  private updateSimulationHud(state: ThreatSimState): void {
    const badge = this.root.querySelector('#td-phase-badge') as HTMLElement | null;
    const timerBadge = this.root.querySelector('#td-alert-timer-badge') as HTMLElement | null;
    const metaEl = this.root.querySelector('#td-wave-meta') as HTMLElement | null;
    const barEl = this.root.querySelector('#td-3d-progress-bar') as HTMLElement | null;
    const outcomeEl = this.root.querySelector('#td-3d-outcome-pill') as HTMLElement | null;

    if (badge) {
      badge.setAttribute('data-sim-phase', state.phase);
      badge.textContent = getPhaseLabel(state.phase, state.mode, state.amountRs);
      badge.className = 'px-3 py-1 rounded-lg border text-xs font-mono-num font-bold';
      if (state.phase === 'FRAUD_DETECTED_ALERT' || state.phase === 'HACKER_INTERCEPT_ATTEMPT') {
        badge.classList.add('bg-rose-950/90', 'border-rose-400', 'text-rose-200');
      } else if (state.phase === 'VOLT_WALL_DEPLOYING' || state.phase === 'ATTACK_BLOCKED_SAVED' || state.phase === 'LEGIT_SETTLED') {
        badge.classList.add('bg-emerald-950/90', 'border-emerald-400', 'text-emerald-200');
      } else {
        badge.classList.add('bg-cyan-950/90', 'border-cyan-400/60', 'text-cyan-200');
      }
    }

    if (timerBadge) {
      if (state.mode === 'attack' && state.alertRemainingSec > 0.05) {
        timerBadge.classList.remove('hidden');
        timerBadge.textContent = `🚨 5S ALERT: ${state.alertRemainingSec.toFixed(1)}s`;
      } else {
        timerBadge.classList.add('hidden');
      }
    }

    if (metaEl) {
      metaEl.textContent = `Vector: ${state.attackName} • ₹${state.amountRs.toLocaleString('en-IN')}`;
    }

    if (barEl) {
      barEl.style.width = `${Math.round(state.progress * 100)}%`;
    }

    if (outcomeEl) {
      if (state.phase === 'ATTACK_BLOCKED_SAVED') {
        outcomeEl.textContent = `HIJACK FAILED • ₹${state.amountRs.toLocaleString('en-IN')} SAVED`;
        outcomeEl.className = 'font-mono-num text-[10.5px] font-bold text-emerald-300 shrink-0';
      } else if (state.phase === 'VOLT_WALL_DEPLOYING') {
        outcomeEl.textContent = 'VOLT WALL 100% ERECTED';
        outcomeEl.className = 'font-mono-num text-[10.5px] font-bold text-cyan-300 shrink-0';
      } else if (state.phase === 'FRAUD_DETECTED_ALERT' || state.phase === 'HACKER_INTERCEPT_ATTEMPT') {
        outcomeEl.textContent = 'INTRUSION DETECTED';
        outcomeEl.className = 'font-mono-num text-[10.5px] font-bold text-rose-300 shrink-0';
      } else if (state.phase === 'LEGIT_SETTLED') {
        outcomeEl.textContent = `SETTLED ₹${state.amountRs.toLocaleString('en-IN')}`;
        outcomeEl.className = 'font-mono-num text-[10.5px] font-bold text-emerald-300 shrink-0';
      } else {
        outcomeEl.textContent = 'ROUTING ACTIVE';
        outcomeEl.className = 'font-mono-num text-[10.5px] font-bold text-cyan-300 shrink-0';
      }
    }
  }

  private recordBlockedThreat(attackName: string, amountRs: number): void {
    this.blockedCount += 1;
    this.moneySavedRs += amountRs;
    this.threatVelocityHistory.push(Math.floor(Math.random() * 45) + 105);
    if (this.threatVelocityHistory.length > 14) this.threatVelocityHistory.shift();

    this.savedRsHistory.push(Math.max(25, Math.round(amountRs / 1000)));
    if (this.savedRsHistory.length > 14) this.savedRsHistory.shift();

    const statBlocked = this.root.querySelector('#td-stat-blocked');
    const statSaved = this.root.querySelector('#td-stat-saved');
    if (statBlocked) statBlocked.textContent = this.blockedCount.toLocaleString('en-IN');
    if (statSaved) statSaved.textContent = `₹${this.moneySavedRs.toLocaleString('en-IN')}`;

    const newLog: ThreatSimulationEvent = {
      id: `THR-${Math.floor(1000 + Math.random() * 9000)}`,
      timestamp: new Date().toLocaleTimeString(),
      attackerName: 'Workstation Intruder',
      ipAddress: `185.220.${Math.floor(Math.random() * 200)}.${Math.floor(Math.random() * 250)}`,
      attackType: attackName,
      amountAtRisk: amountRs,
      status: 'AUTONOMOUS_DEFLECTED',
    };
    this.threatLogs.unshift(newLog);
    if (this.threatLogs.length > 20) this.threatLogs.pop();

    const logContainer = this.root.querySelector('#td-log-container');
    if (logContainer) {
      logContainer.innerHTML = this.renderLogsHtml();
    }

    this.pushTerminalLog(
      `[SAVED ₹${amountRs.toLocaleString('en-IN')}] Volt Wall blocked ${attackName}; hijack failed.`,
    );
    if (this.isTabActive) {
      this.drawChart();
    }
  }

  private renderLogsHtml(): string {
    return this.threatLogs
      .map(
        (log) => `
      <div class="p-2 rounded-lg bg-slate-900/80 border border-slate-800 space-y-1">
        <div class="flex items-center justify-between text-[10px]">
          <span class="text-rose-400 font-bold">${escapeHtml(log.id)} • ${escapeHtml(log.attackerName)}</span>
          <span class="text-slate-500">${escapeHtml(log.timestamp)}</span>
        </div>
        <div class="text-slate-200 truncate">Vector: <span class="text-amber-300">${escapeHtml(log.attackType)}</span></div>
        <div class="flex items-center justify-between text-[10px] pt-1 border-t border-slate-800">
          <span class="text-emerald-400 font-bold">SAVED ₹${log.amountAtRisk.toLocaleString('en-IN')}</span>
          <span class="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300">${escapeHtml(log.status)}</span>
        </div>
      </div>
    `,
      )
      .join('');
  }

  private async loadExternalThreatFeed(forceRefresh: boolean): Promise<void> {
    if (this.externalFeedLoading) return;
    this.externalFeedLoading = true;
    const badgeEl = this.root.querySelector('#td-feed-source-badge');
    if (badgeEl) badgeEl.textContent = 'Syncing feeds...';

    try {
      const resp = await fetch(`/api/threat-intel/feed${forceRefresh ? '?refresh=1' : ''}`);
      if (!resp.ok) throw new Error('Feed unavailable');
      const data = (await resp.json()) as ExternalThreatFeedResponse;
      this.externalFeedItems = Array.isArray(data.items) ? data.items : [];
      this.externalFeedMode = data.sourceMode;
      this.externalSourcesOnline = Array.isArray(data.sourcesOnline) ? data.sourcesOnline : [];
      this.renderExternalThreatFeed();
    } catch {
      if (badgeEl) badgeEl.textContent = 'Feed standby';
    } finally {
      this.externalFeedLoading = false;
    }
  }

  private renderExternalThreatFeed(): void {
    const badgeEl = this.root.querySelector('#td-feed-source-badge');
    const listEl = this.root.querySelector('#td-threat-feed-list');
    if (badgeEl) {
      const srcLabel = this.externalSourcesOnline.join(' + ') || 'ThreatGrid';
      badgeEl.textContent =
        this.externalFeedMode === 'live-external'
          ? `● LIVE: ${srcLabel}`
          : `● VERIFIED: ${srcLabel}`;
      badgeEl.className =
        this.externalFeedMode === 'live-external'
          ? 'px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/50 font-mono-num text-[10px] text-emerald-300'
          : 'px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/50 font-mono-num text-[10px] text-cyan-300';
    }

    if (!listEl) return;
    if (this.externalFeedItems.length === 0) {
      listEl.innerHTML = `<div class="text-xs text-slate-400 py-6 text-center">No threat advisories available.</div>`;
      return;
    }

    listEl.innerHTML = this.externalFeedItems
      .map((item, idx) => {
        const sevCls =
          item.severity === 'CRITICAL'
            ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
            : 'bg-amber-500/20 text-amber-300 border-amber-500/40';
        const srcCls =
          item.source === 'CISA KEV'
            ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
            : item.source === 'Abuse.ch Feodo'
              ? 'bg-violet-500/15 text-violet-300 border-violet-500/40'
              : 'bg-slate-800 text-slate-300 border-slate-700';

        return `
          <div class="p-3 rounded-lg bg-slate-900/90 border border-slate-800 hover:border-cyan-500/40 transition-colors space-y-1.5">
            <div class="flex flex-wrap items-center justify-between gap-1.5">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="px-1.5 py-0.5 rounded border text-[9.5px] font-mono-num font-bold ${srcCls}">${escapeHtml(item.source)}</span>
                <span class="px-1.5 py-0.5 rounded border text-[9.5px] font-mono-num font-bold ${sevCls}">${escapeHtml(item.severity)}</span>
                <span class="font-mono-num text-[11px] font-bold text-slate-100">${escapeHtml(item.indicator)}</span>
              </div>
              <span class="font-mono-num text-[10px] text-slate-400">${escapeHtml(item.publishedAt)}</span>
            </div>

            <div class="text-xs font-semibold text-slate-100">${escapeHtml(item.title)}</div>
            <div class="text-[11px] text-slate-400 leading-snug">${escapeHtml(item.summary)}</div>

            <div class="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80">
              <span class="font-mono-num text-[10px] text-slate-400 truncate max-w-[230px]">
                Target: <strong class="text-slate-200">${escapeHtml(item.targetVector)}</strong>
              </span>
              <div class="flex items-center gap-2">
                <span class="font-mono-num text-[10px] text-emerald-400 font-semibold">
                  Exposure ₹${item.simulatedAmountRs.toLocaleString('en-IN')}
                </span>
                <button
                  type="button"
                  data-feed-sim-idx="${idx}"
                  class="td-feed-sim-btn px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/60 text-rose-200 text-[10px] font-semibold cursor-pointer"
                >
                  Test vs Volt Wall
                </button>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    listEl.querySelectorAll('.td-feed-sim-btn').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        const idx = Number((ev.currentTarget as HTMLElement).getAttribute('data-feed-sim-idx'));
        const item = this.externalFeedItems[idx];
        if (!item) return;
        this.launchAttackWave(`${item.indicator}: ${item.title.slice(0, 34)}`, item.simulatedAmountRs, true);
      });
    });
  }

  private initChartCanvas(): void {
    const canvas = this.root.querySelector('#td-chart-canvas') as HTMLCanvasElement | null;
    if (!canvas) return;
    this.chartCanvasCtx = canvas.getContext('2d');
    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      this.chartResizeObserver = new ResizeObserver(() => this.drawChart());
      this.chartResizeObserver.observe(canvas.parentElement);
    }
    this.drawChart();
  }

  private drawChart(): void {
    const ctx = this.chartCanvasCtx;
    if (!ctx) return;
    const canvas = ctx.canvas;
    const parent = canvas.parentElement;
    if (parent) {
      const rect = parent.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        canvas.width = Math.floor(rect.width);
        canvas.height = Math.floor(rect.height);
      }
    }
    const w = canvas.width || 460;
    const h = canvas.height || 130;
    ctx.clearRect(0, 0, w, h);

    // Subtle grid lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
      const gy = (h / 4) * i;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    const len = this.threatVelocityHistory.length;
    if (len < 2) return;
    const maxVal = Math.max(...this.threatVelocityHistory, ...this.savedRsHistory, 180);
    const dx = w / (len - 1);

    // Emerald bars for Saved Rupees (₹k)
    const barW = Math.max(6, dx * 0.36);
    ctx.fillStyle = 'rgba(16, 185, 129, 0.28)';
    this.savedRsHistory.forEach((v, i) => {
      const bh = (v / maxVal) * (h - 24);
      const bx = i * dx - barW / 2;
      ctx.fillRect(Math.max(0, bx), h - bh - 6, barW, bh);
    });

    // Cyan area & curve for Threat Velocity
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(0, 240, 255, 0.32)');
    grad.addColorStop(1, 'rgba(0, 240, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, h - 6);
    this.threatVelocityHistory.forEach((v, i) => {
      const x = i * dx;
      const y = h - 10 - (v / maxVal) * (h - 26);
      ctx.lineTo(x, y);
    });
    ctx.lineTo(w, h - 6);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    this.threatVelocityHistory.forEach((v, i) => {
      const x = i * dx;
      const y = h - 10 - (v / maxVal) * (h - 26);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Points
    this.threatVelocityHistory.forEach((v, i) => {
      const x = i * dx;
      const y = h - 10 - (v / maxVal) * (h - 26);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  private pushTerminalLog(line: string): void {
    this.terminalLogs.push(line);
    if (this.terminalLogs.length > 35) this.terminalLogs.shift();
    const box = this.root.querySelector('#td-terminal-box');
    if (box) {
      box.innerHTML = this.terminalLogs.map((l) => `<div>${escapeHtml(l)}</div>`).join('');
      box.scrollTop = box.scrollHeight;
    }
  }

  dispose(): void {
    this.unsubMute?.();
    this.chartResizeObserver?.disconnect();
    this.arena3D?.dispose();
    acousticAlerts.stopCyberAlert();
  }
}
