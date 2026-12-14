import { acousticAlerts } from '../acousticAlerts.ts';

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
  rationale: string;
}

export class ThreatDefenseView {
  readonly root: HTMLElement;
  private threatLogs: ThreatSimulationEvent[] = [
    {
      id: 'THR-8841',
      timestamp: new Date().toLocaleTimeString(),
      attackerName: 'DarkSyndicate Botnet #4',
      ipAddress: '185.220.101.8 (Tor Exit)',
      attackType: 'Credential Stuffing / Brute Force',
      amountAtRisk: 142500,
      status: 'BLOCKED',
      rationale: 'AI Threat Shield detected 42 failed auth probes from residential proxy cluster. Card auto-blocked.',
    },
    {
      id: 'THR-8840',
      timestamp: new Date(Date.now() - 15000).toLocaleTimeString(),
      attackerName: 'Malicious Scraper Node (Alpha)',
      ipAddress: '45.154.255.88 (Offshore DC)',
      attackType: 'Card-Testing Micro-Burst',
      amountAtRisk: 16800,
      status: 'AUTONOMOUS_DEFLECTED',
      rationale: 'Token bucket rate limiter throttled requests. Zero fraudulent settlement.',
    },
  ];

  private blockedCount = 1428;
  private moneySavedRs = 48250100;
  private isSimulating = false;
  private canvasCtx: CanvasRenderingContext2D | null = null;
  private animFrameId: number | null = null;
  private particles: Array<{ x: number; y: number; vx: number; vy: number; color: string; size: number }> = [];

  constructor() {
    this.root = document.createElement('div');
    this.root.className = 'h-full w-full overflow-y-auto p-4 lg:p-5 space-y-4';
    this.buildLayout();
    this.initParticleCanvas();
  }

  private buildLayout(): void {
    this.root.innerHTML = `
      <div class="aegis-panel rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-sm font-semibold tracking-wide text-slate-100">HACKER THREAT DEFENSE &amp; REAL-TIME PAYMENT WALL SIMULATION</h2>
          <p class="text-xs text-slate-400">Visualizing real-time human/bot cyber threats, automated payment wall blocking, and escrow protection for user funds in Rupees (₹).</p>
        </div>
        <div class="flex items-center gap-2">
          <span class="inline-flex items-center px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-mono-num font-semibold">
            <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse mr-1.5"></span>
            AI SHIELD ACTIVE
          </span>
          <button type="button" id="td-sim-btn" class="px-3.5 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/50 text-rose-200 text-xs font-semibold">
            Simulate Hacker Attack
          </button>
        </div>
      </div>

      <div class="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <!-- TOP/LEFT: REAL-TIME SIMULATION GRAPHIC -->
        <section class="aegis-panel rounded-xl p-4 xl:col-span-7 space-y-3 relative overflow-hidden flex flex-col justify-between min-h-[420px]">
          <div class="flex items-center justify-between z-10 relative">
            <div>
              <h3 class="text-xs font-semibold tracking-wide text-rose-300">REAL-TIME THREAT INTERCEPTION MATRIX</h3>
              <p class="text-[11px] text-slate-400">Live visualization of malicious threat actor vs AegisPay AI Payment Wall</p>
            </div>
            <div id="td-threat-status" class="px-2 py-1 rounded bg-slate-950/80 border border-slate-800 text-[11px] font-mono-num text-slate-300">
              Status: MONITORING PERIMETER
            </div>
          </div>

          <!-- CANVAS / SIMULATION GRAPHIC AREA -->
          <div class="relative w-full h-72 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center overflow-hidden">
            <canvas id="td-canvas" class="absolute inset-0 w-full h-full pointer-events-none"></canvas>
            
            <div class="absolute inset-0 flex items-center justify-between px-8 z-10 pointer-events-none">
              <!-- HACKER NODE -->
              <div id="td-hacker-node" class="flex flex-col items-center p-3 rounded-xl bg-rose-950/40 border border-rose-500/50 backdrop-blur-md transition-all duration-300 shadow-lg shadow-rose-950/50">
                <div class="w-12 h-12 rounded-full bg-rose-500/20 border border-rose-400 flex items-center justify-center text-rose-300 text-xl font-bold">
                  🦹‍♂️
                </div>
                <div class="text-[11px] font-mono-num font-bold text-rose-300 mt-1">THREAT ACTOR</div>
                <div class="text-[9px] font-mono-num text-slate-400">IP: 185.220.101.8</div>
                <div class="text-[9px] font-mono-num text-rose-400 mt-0.5">Attempting Breach</div>
              </div>

              <!-- LASER / PACKET BEAM INTERACTION ZONE -->
              <div class="flex-1 flex flex-col items-center justify-center px-4">
                <div id="td-shield-beam" class="w-full h-1 bg-gradient-to-r from-rose-500 via-amber-400 to-cyan-400 rounded-full animate-pulse"></div>
                <div id="td-beam-label" class="text-[10px] font-mono-num text-cyan-300 bg-slate-900/90 px-2 py-0.5 rounded border border-cyan-500/30 mt-2">
                  AI Wall Firewall • 0.2ms Latency
                </div>
              </div>

              <!-- USER VAULT SHIELD NODE -->
              <div class="flex flex-col items-center p-3 rounded-xl bg-cyan-950/40 border border-cyan-500/50 backdrop-blur-md shadow-lg shadow-cyan-950/50">
                <div class="w-12 h-12 rounded-full bg-cyan-500/20 border border-cyan-400 flex items-center justify-center text-cyan-300 text-xl font-bold">
                  🛡️
                </div>
                <div class="text-[11px] font-mono-num font-bold text-cyan-300 mt-1">AEGISPAY VAULT</div>
                <div class="text-[9px] font-mono-num text-slate-400">ACID Shard #01</div>
                <div class="text-[9px] font-mono-num text-emerald-400 mt-0.5">Funds Secured</div>
              </div>
            </div>
          </div>

          <!-- MANUAL ATTACK SIMULATION TRIGGERS -->
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 z-10">
            <button type="button" data-attack="stuffing" class="td-attack-btn px-2 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 text-xs font-medium text-center">
              Credential Stuffing
            </button>
            <button type="button" data-attack="cardtest" class="td-attack-btn px-2 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-xs font-medium text-center">
              Card-Testing Burst
            </button>
            <button type="button" data-attack="mitm" class="td-attack-btn px-2 py-1.5 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/40 text-violet-200 text-xs font-medium text-center">
              Man-in-the-Middle
            </button>
            <button type="button" data-attack="botnet" class="td-attack-btn px-2 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-xs font-medium text-center">
              Distributed Botnet
            </button>
          </div>
        </section>

        <!-- RIGHT: METRICS & LIVE THREAT LOG -->
        <section class="aegis-panel rounded-xl p-4 xl:col-span-5 space-y-4 flex flex-col justify-between">
          <div class="space-y-3">
            <h3 class="text-xs font-semibold tracking-wide text-cyan-300">DEFENSE &amp; MONEY PROTECTION METRICS</h3>
            <div class="grid grid-cols-2 gap-3">
              <div class="bg-slate-950/80 border border-slate-800 rounded-xl p-3">
                <div class="text-[11px] text-slate-400">Threats Neutralized</div>
                <div id="td-stat-blocked" class="text-xl font-mono-num font-bold text-cyan-300 mt-1">${this.blockedCount.toLocaleString()}</div>
              </div>
              <div class="bg-slate-950/80 border border-slate-800 rounded-xl p-3">
                <div class="text-[11px] text-slate-400">Total User Money Saved</div>
                <div id="td-stat-saved" class="text-xl font-mono-num font-bold text-emerald-400 mt-1">₹${this.moneySavedRs.toLocaleString()}</div>
              </div>
            </div>
          </div>

          <!-- LIVE THREAT LOG TERMINAL -->
          <div class="space-y-2 flex-1">
            <div class="flex items-center justify-between">
              <span class="text-xs font-semibold text-slate-300">Live Threat Interception Log</span>
              <span class="text-[10px] font-mono-num text-slate-500">Auto-Escrow Lock</span>
            </div>
            <div id="td-log-container" class="bg-slate-950 border border-slate-800 rounded-xl p-3 h-52 overflow-y-auto space-y-2.5 font-mono-num text-[11px]">
              ${this.threatLogs.map((log) => `
                <div class="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 space-y-1">
                  <div class="flex items-center justify-between text-[10px]">
                    <span class="text-rose-400 font-bold">${escapeHtml(log.id)} • ${escapeHtml(log.attackerName)}</span>
                    <span class="text-slate-500">${escapeHtml(log.timestamp)}</span>
                  </div>
                  <div class="text-slate-200">Attack: <span class="text-amber-300">${escapeHtml(log.attackType)}</span> (IP: ${escapeHtml(log.ipAddress)})</div>
                  <div class="flex items-center justify-between text-[10px] pt-1 border-t border-slate-800">
                    <span class="text-emerald-400 font-bold">SAVED ₹${log.amountAtRisk.toLocaleString()}</span>
                    <span class="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300">${escapeHtml(log.status)}</span>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </section>
      </div>
    `;

    this.root.querySelector('#td-sim-btn')?.addEventListener('click', () => void this.triggerSimulation('Random Cyber Attack'));
    this.root.querySelectorAll('.td-attack-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const type = (e.currentTarget as HTMLElement).getAttribute('data-attack');
        const titles: Record<string, string> = {
          stuffing: 'Credential Stuffing Attack',
          cardtest: 'Card-Testing Micro-Burst',
          mitm: 'Man-in-the-Middle Exploit',
          botnet: 'Distributed Botnet Attack',
        };
        void this.triggerSimulation(titles[type || 'stuffing'] || 'Cyber Attack');
      });
    });
  }

  private initParticleCanvas(): void {
    const canvas = this.root.querySelector('#td-canvas') as HTMLCanvasElement;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    this.canvasCtx = ctx;

    const resize = () => {
      canvas.width = canvas.parentElement?.clientWidth || 600;
      canvas.height = canvas.parentElement?.clientHeight || 280;
    };
    resize();
    window.addEventListener('resize', resize);

    for (let i = 0; i < 35; i++) {
      this.particles.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        vx: (Math.random() - 0.5) * 1.5,
        vy: (Math.random() - 0.5) * 1.5,
        color: Math.random() > 0.5 ? 'rgba(0, 240, 255, 0.6)' : 'rgba(239, 68, 68, 0.6)',
        size: Math.random() * 2.5 + 1,
      });
    }

    const loop = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const p of this.particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0 || p.x > canvas.width) p.vx *= -1;
        if (p.y < 0 || p.y > canvas.height) p.vy *= -1;

        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }

      if (this.isSimulating) {
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.8)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(80, canvas.height / 2);
        ctx.lineTo(canvas.width - 80, canvas.height / 2);
        ctx.stroke();
      }

      this.animFrameId = requestAnimationFrame(loop);
    };
    loop();
  }

  private async triggerSimulation(attackName: string): Promise<void> {
    if (this.isSimulating) return;
    this.isSimulating = true;

    const statusEl = this.root.querySelector('#td-threat-status');
    const hackerNode = this.root.querySelector('#td-hacker-node');
    const beamLabel = this.root.querySelector('#td-beam-label');

    if (statusEl) statusEl.textContent = `ALERT: ${attackName} Detected!`;
    if (hackerNode) hackerNode.classList.add('scale-110', 'border-rose-400', 'bg-rose-900/60', 'animate-bounce');
    if (beamLabel) {
      beamLabel.textContent = `AI SHIELD INTERCEPTING ${attackName.toUpperCase()}...`;
      beamLabel.className = 'text-[10px] font-mono-num text-rose-300 bg-rose-950 px-2 py-0.5 rounded border border-rose-500/50 mt-2 animate-pulse';
    }

    acousticAlerts.playAlert('CRITICAL');

    await new Promise((r) => setTimeout(r, 1800));

    const riskAmt = Math.floor(Math.random() * 85000) + 12000;
    this.blockedCount++;
    this.moneySavedRs += riskAmt;

    const statBlocked = this.root.querySelector('#td-stat-blocked');
    const statSaved = this.root.querySelector('#td-stat-saved');
    if (statBlocked) statBlocked.textContent = this.blockedCount.toLocaleString();
    if (statSaved) statSaved.textContent = `₹${this.moneySavedRs.toLocaleString()}`;

    const newLog: ThreatSimulationEvent = {
      id: `THR-${Math.floor(1000 + Math.random() * 9000)}`,
      timestamp: new Date().toLocaleTimeString(),
      attackerName: attackName.includes('Botnet') ? 'Botnet Cluster #9' : 'Advanced Threat Actor',
      ipAddress: `198.51.${Math.floor(Math.random() * 200)}.${Math.floor(Math.random() * 250)}`,
      attackType: attackName,
      amountAtRisk: riskAmt,
      status: 'AUTONOMOUS_DEFLECTED',
      rationale: `AegisPay AI Payment Wall intercepted threat in 0.18ms. Card auto-locked and funds secured.`,
    };

    this.threatLogs.unshift(newLog);
    if (this.threatLogs.length > 20) this.threatLogs.pop();

    const logContainer = this.root.querySelector('#td-log-container');
    if (logContainer) {
      logContainer.innerHTML = this.threatLogs.map((log) => `
        <div class="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 space-y-1 animate-fadeIn">
          <div class="flex items-center justify-between text-[10px]">
            <span class="text-rose-400 font-bold">${escapeHtml(log.id)} • ${escapeHtml(log.attackerName)}</span>
            <span class="text-slate-500">${escapeHtml(log.timestamp)}</span>
          </div>
          <div class="text-slate-200">Attack: <span class="text-amber-300">${escapeHtml(log.attackType)}</span> (IP: ${escapeHtml(log.ipAddress)})</div>
          <div class="flex items-center justify-between text-[10px] pt-1 border-t border-slate-800">
            <span class="text-emerald-400 font-bold">SAVED ₹${log.amountAtRisk.toLocaleString()}</span>
            <span class="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300">${escapeHtml(log.status)}</span>
          </div>
        </div>
      `).join('');
    }

    if (statusEl) statusEl.textContent = 'Status: THREAT NEUTRALIZED (Funds Secured)';
    if (hackerNode) hackerNode.classList.remove('scale-110', 'border-rose-400', 'bg-rose-900/60', 'animate-bounce');
    if (beamLabel) {
      beamLabel.textContent = 'AI Wall Firewall • Threat Deflected Successfully';
      beamLabel.className = 'text-[10px] font-mono-num text-cyan-300 bg-slate-900/90 px-2 py-0.5 rounded border border-cyan-500/30 mt-2';
    }

    this.isSimulating = false;
  }

  dispose(): void {
    if (this.animFrameId) cancelLibraryAnim(this.animFrameId);
  }
}

function cancelLibraryAnim(id: number) {
  cancelAnimationFrame(id);
}
