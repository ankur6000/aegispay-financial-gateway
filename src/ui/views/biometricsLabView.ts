import {
  scoreBiometricsTelemetry,
  type BiometricEvaluationResult,
} from '../../engine/deepMlEngine.ts';

interface PointerSample {
  x: number;
  y: number;
  t: number;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class BiometricsLabView {
  readonly root: HTMLElement;
  private checkoutSurface!: HTMLElement;
  private nameInput!: HTMLInputElement;
  private cardInput!: HTMLInputElement;
  private trajectoryCanvas!: HTMLCanvasElement;
  private trajCtx!: CanvasRenderingContext2D;
  private sparkCanvas!: HTMLCanvasElement;
  private sparkCtx!: CanvasRenderingContext2D;
  private alertBannerEl!: HTMLElement;

  private points: PointerSample[] = [];
  private speeds: number[] = [];
  private dwellMs: number[] = [];
  private flightMs: number[] = [];
  private keyDownTimes = new Map<string, number>();
  private lastKeyDownTs = 0;
  private botSimRunning = false;
  private lastResult: BiometricEvaluationResult;

  private onBotAlertTriggered: () => Promise<void>;

  constructor(onBotAlertTriggered: () => Promise<void>) {
    this.onBotAlertTriggered = onBotAlertTriggered;
    this.lastResult = scoreBiometricsTelemetry({ points: [], dwellMs: [], flightMs: [] });
    this.root = document.createElement('div');
    this.root.className = 'h-full w-full overflow-y-auto p-4 lg:p-5 space-y-4 bg-[#05070B]';
    this.buildLayout();
    this.bindSensors();
    this.renderMetrics();
  }

  private buildLayout(): void {
    this.root.innerHTML = `
      <div class="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <!-- Left: Interactive Checkout Sandbox Card -->
        <section class="aegis-panel rounded-xl p-5 xl:col-span-5 flex flex-col justify-between gap-4">
          <div class="space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 class="text-sm font-semibold tracking-wide text-slate-100">Behavioral Biometrics Checkout Sandbox</h2>
                <p class="text-xs text-slate-400">Move your cursor over the card and type naturally to test real-time Human vs. Bot classification</p>
              </div>
            </div>

            <div id="bio-checkout-surface" class="rounded-xl p-4 space-y-3.5 border border-cyan-500/30 bg-[#080C15] relative overflow-hidden">
              <div class="flex items-center justify-between font-mono-num text-[11px] text-slate-400">
                <span>AEGISPAY CHECKOUT SENSOR</span>
                <span id="bio-sample-count" class="text-cyan-300">0 pts · 0 keys</span>
              </div>

              <div class="space-y-1">
                <label for="bio-cardholder-input" class="block text-[11px] text-slate-300 font-medium">Cardholder Name (Test Input)</label>
                <input id="bio-cardholder-input" type="text" autocomplete="off" placeholder="Type any name here to capture dwell &amp; flight timing..." class="w-full rounded-lg bg-slate-950 border border-slate-700 focus:border-cyan-400 px-3 py-2 text-xs font-mono-num text-slate-100 focus:outline-none" />
              </div>

              <div class="grid grid-cols-2 gap-2.5">
                <div class="space-y-1">
                  <label for="bio-card-ref" class="block text-[11px] text-slate-300 font-medium">Card Reference (Demo)</label>
                  <input id="bio-card-ref" type="text" autocomplete="off" value="4532 •••• •••• 8841" class="w-full rounded-lg bg-slate-950 border border-slate-700 focus:border-cyan-400 px-3 py-2 text-xs font-mono-num text-slate-200 focus:outline-none" />
                </div>
                <div class="space-y-1">
                  <span class="block text-[11px] text-slate-300 font-medium">Checkout Amount</span>
                  <div class="rounded-lg bg-slate-900/90 border border-slate-800 px-3 py-2 text-xs font-mono-num text-emerald-300 font-semibold">$915.00 USD</div>
                </div>
              </div>

              <div class="flex flex-wrap gap-2 pt-1">
                <button type="button" id="btn-sim-headless-bot" class="flex-1 py-2 px-3 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/60 text-rose-200 text-xs font-semibold whitespace-nowrap">
                  Simulate Headless Bot Script
                </button>
                <button type="button" id="btn-bio-reset" class="py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-medium whitespace-nowrap">
                  Reset Telemetry
                </button>
              </div>
            </div>

            <div id="bio-alert-banner" class="hidden rounded-lg p-3 border border-rose-500/50 bg-rose-950/35 text-xs font-mono-num text-rose-200"></div>
          </div>

          <div class="text-[11px] text-slate-400 leading-relaxed border-t border-slate-800 pt-3">
            The classifier extracts angular curvature entropy across DOM pointer vectors, cursor velocity variance, and keystroke dwell/flight standard deviation without storing raw PII.
          </div>
        </section>

        <!-- Right: Live Human vs Bot Probability & Trajectory Telemetry -->
        <section class="aegis-panel rounded-xl p-5 xl:col-span-7 flex flex-col gap-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="text-sm font-semibold tracking-wide text-slate-100">Live Human vs. Headless Bot Classifier</h2>
              <p class="text-xs text-slate-400">Real-time probability inference &amp; cursor smoothness sparkline</p>
            </div>
            <div id="bio-classification-label" class="font-mono-num text-xs font-bold text-emerald-300">HUMAN VERIFIED</div>
          </div>

          <!-- Probability Bar -->
          <div class="rounded-lg bg-slate-950/85 border border-slate-800 p-3.5 space-y-2 font-mono-num">
            <div class="flex items-center justify-between text-xs">
              <span class="text-emerald-300 font-semibold">Human Probability: <span id="bio-human-pct">86.0%</span></span>
              <span class="text-rose-400 font-semibold">Headless Bot Probability: <span id="bio-bot-pct">14.0%</span></span>
            </div>
            <div class="h-3 rounded-full bg-slate-900 overflow-hidden flex">
              <div id="bio-human-bar" class="h-full bg-emerald-400 transition-all duration-200" style="width: 86%"></div>
              <div id="bio-bot-bar" class="h-full bg-rose-500 transition-all duration-200" style="width: 14%"></div>
            </div>
            <div id="bio-explanation" class="text-[11px] text-slate-300 pt-0.5"></div>
          </div>

          <!-- 4 Kinematic Telemetry Cards -->
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono-num">
            <div class="rounded-lg bg-slate-950/80 border border-slate-800 p-2.5">
              <div class="text-[10px] text-slate-400">Curvature Entropy</div>
              <div id="bio-curvature" class="text-base font-bold text-cyan-300 mt-0.5">0.000</div>
            </div>
            <div class="rounded-lg bg-slate-950/80 border border-slate-800 p-2.5">
              <div class="text-[10px] text-slate-400">Velocity Variance</div>
              <div id="bio-vel-var" class="text-base font-bold text-violet-300 mt-0.5">0.000</div>
            </div>
            <div class="rounded-lg bg-slate-950/80 border border-slate-800 p-2.5">
              <div class="text-[10px] text-slate-400">Keystroke Dwell σ</div>
              <div id="bio-dwell-std" class="text-base font-bold text-emerald-300 mt-0.5">0.0 ms</div>
            </div>
            <div class="rounded-lg bg-slate-950/80 border border-slate-800 p-2.5">
              <div class="text-[10px] text-slate-400">Keystroke Flight σ</div>
              <div id="bio-flight-std" class="text-base font-bold text-amber-300 mt-0.5">0.0 ms</div>
            </div>
          </div>

          <!-- Real-Time Trajectory Path & Smoothness Sparkline Canvases -->
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div class="rounded-lg bg-[#05070B] border border-slate-800 p-2.5 space-y-1.5">
              <div class="text-[10.5px] font-mono-num text-slate-400">Captured Pointer Trajectory Map</div>
              <canvas id="bio-trajectory-canvas" width="340" height="140" class="w-full h-36 block rounded"></canvas>
            </div>
            <div class="rounded-lg bg-[#05070B] border border-slate-800 p-2.5 space-y-1.5">
              <div class="text-[10.5px] font-mono-num text-slate-400">Cursor Velocity &amp; Smoothness Sparkline</div>
              <canvas id="bio-spark-canvas" width="340" height="140" class="w-full h-36 block rounded"></canvas>
            </div>
          </div>
        </section>
      </div>
    `;

    this.checkoutSurface = this.root.querySelector('#bio-checkout-surface')!;
    this.nameInput = this.root.querySelector('#bio-cardholder-input') as HTMLInputElement;
    this.cardInput = this.root.querySelector('#bio-card-ref') as HTMLInputElement;
    this.trajectoryCanvas = this.root.querySelector('#bio-trajectory-canvas') as HTMLCanvasElement;
    this.trajCtx = this.trajectoryCanvas.getContext('2d')!;
    this.sparkCanvas = this.root.querySelector('#bio-spark-canvas') as HTMLCanvasElement;
    this.sparkCtx = this.sparkCanvas.getContext('2d')!;
    this.alertBannerEl = this.root.querySelector('#bio-alert-banner')!;
  }

  private bindSensors(): void {
    this.checkoutSurface.addEventListener('pointermove', (ev) => {
      if (this.botSimRunning) return;
      const rect = this.checkoutSurface.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, ev.clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, ev.clientY - rect.top));
      const t = performance.now();
      this.pushPoint({ x, y, t });
      this.recomputeLocal();
    });

    const handleKeyDown = (ev: KeyboardEvent) => {
      if (this.botSimRunning) return;
      const now = performance.now();
      this.keyDownTimes.set(ev.code, now);
      if (this.lastKeyDownTs > 0) {
        const flight = Math.min(1200, Math.max(1, now - this.lastKeyDownTs));
        this.flightMs.push(flight);
        if (this.flightMs.length > 40) this.flightMs.shift();
      }
      this.lastKeyDownTs = now;
      this.recomputeLocal();
    };

    const handleKeyUp = (ev: KeyboardEvent) => {
      if (this.botSimRunning) return;
      const down = this.keyDownTimes.get(ev.code);
      if (down !== undefined) {
        const dwell = Math.min(800, Math.max(1, performance.now() - down));
        this.dwellMs.push(dwell);
        if (this.dwellMs.length > 40) this.dwellMs.shift();
        this.keyDownTimes.delete(ev.code);
        this.recomputeLocal();
      }
    };

    this.nameInput.addEventListener('keydown', handleKeyDown);
    this.nameInput.addEventListener('keyup', handleKeyUp);
    this.cardInput.addEventListener('keydown', handleKeyDown);
    this.cardInput.addEventListener('keyup', handleKeyUp);

    this.root.querySelector('#btn-sim-headless-bot')?.addEventListener('click', () => {
      void this.simulateHeadlessBotScript();
    });

    this.root.querySelector('#btn-bio-reset')?.addEventListener('click', () => {
      this.resetTelemetry();
    });
  }

  private pushPoint(pt: PointerSample): void {
    if (this.points.length > 0) {
      const prev = this.points[this.points.length - 1];
      const dt = Math.max(1, pt.t - prev.t);
      const spd = Math.hypot(pt.x - prev.x, pt.y - prev.y) / dt;
      this.speeds.push(spd);
      if (this.speeds.length > 60) this.speeds.shift();
    }
    this.points.push(pt);
    if (this.points.length > 80) this.points.shift();
  }

  private resetTelemetry(): void {
    this.botSimRunning = false;
    this.points = [];
    this.speeds = [];
    this.dwellMs = [];
    this.flightMs = [];
    this.lastKeyDownTs = 0;
    this.nameInput.value = '';
    this.alertBannerEl.classList.add('hidden');
    this.recomputeLocal();
  }

  private async simulateHeadlessBotScript(): Promise<void> {
    this.botSimRunning = true;
    this.points = [];
    this.speeds = [];
    this.dwellMs = [];
    this.flightMs = [];
    this.nameInput.value = '';

    // Inject synthetic rigid linear Euclidean pointer jumps + uniform 12ms keystrokes
    const startT = performance.now();
    for (let i = 0; i < 18; i++) {
      this.pushPoint({
        x: 24 + i * 22,
        y: 96, // Perfectly flat horizontal bot sweep (zero curvature entropy)
        t: startT + i * 12,
      });
    }

    const botName = 'BOT_HEADLESS_CARDER_99';
    for (let i = 0; i < botName.length; i++) {
      this.nameInput.value = botName.slice(0, i + 1);
      this.dwellMs.push(12);
      if (i > 0) this.flightMs.push(12);
    }

    this.recomputeLocal();

    // Dispatch live alert to backend risk & Kafka pipeline
    try {
      const res = await fetch('/api/ml/biometrics/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          points: this.points,
          dwellMs: this.dwellMs,
          flightMs: this.flightMs,
          triggerAlert: true,
        }),
      });
      const data = await res.json();
      if (data.result) {
        this.lastResult = data.result as BiometricEvaluationResult;
        this.renderMetrics();
      }
      this.alertBannerEl.classList.remove('hidden');
      this.alertBannerEl.innerHTML = `
        <div class="font-bold text-rose-300">BOT-VELOCITY ALERT DISPATCHED TO RISK PIPELINE</div>
        <div class="mt-1 text-slate-200">Injected 18 rigid linear cursor jumps + uniform 12ms keystroke cadence (${this.lastResult.botProbabilityPct}% bot probability). Event published to <span class="text-cyan-300">fraud.ring.detected</span> Kafka topic &amp; ACID escrow hold enforced.</div>
      `;
      await this.onBotAlertTriggered();
    } catch {
      this.alertBannerEl.classList.remove('hidden');
      this.alertBannerEl.textContent = 'Bot simulation computed locally (alert endpoint unavailable).';
    } finally {
      this.botSimRunning = false;
    }
  }

  private recomputeLocal(): void {
    this.lastResult = scoreBiometricsTelemetry({
      points: this.points,
      dwellMs: this.dwellMs,
      flightMs: this.flightMs,
    });
    this.renderMetrics();
  }

  private renderMetrics(): void {
    const r = this.lastResult;
    const setText = (sel: string, txt: string) => {
      const el = this.root.querySelector(sel);
      if (el) el.textContent = txt;
    };

    setText('#bio-sample-count', `${this.points.length} pts · ${this.dwellMs.length} keys`);
    setText('#bio-human-pct', `${r.humanProbabilityPct.toFixed(1)}%`);
    setText('#bio-bot-pct', `${r.botProbabilityPct.toFixed(1)}%`);
    setText('#bio-curvature', r.cursorCurvatureEntropy.toFixed(3));
    setText('#bio-vel-var', r.velocityVariance.toFixed(3));
    setText('#bio-dwell-std', `${r.keystrokeDwellStdMs.toFixed(1)} ms`);
    setText('#bio-flight-std', `${r.keystrokeFlightStdMs.toFixed(1)} ms`);
    setText('#bio-explanation', r.explanation);

    const hBar = this.root.querySelector('#bio-human-bar') as HTMLElement | null;
    const bBar = this.root.querySelector('#bio-bot-bar') as HTMLElement | null;
    if (hBar) hBar.style.width = `${r.humanProbabilityPct}%`;
    if (bBar) bBar.style.width = `${r.botProbabilityPct}%`;

    const clsEl = this.root.querySelector('#bio-classification-label');
    if (clsEl) {
      const clsColor =
        r.classification === 'HEADLESS_BOT_DETECTED'
          ? 'text-rose-400'
          : r.classification === 'SUSPICIOUS_AUTOMATION'
            ? 'text-amber-300'
            : 'text-emerald-300';
      clsEl.className = `font-mono-num text-xs font-bold ${clsColor}`;
      clsEl.textContent = escapeHtml(r.classification.replace(/_/g, ' '));
    }

    this.drawTrajectoryCanvas();
    this.drawSparklineCanvas();
  }

  private drawTrajectoryCanvas(): void {
    const ctx = this.trajCtx;
    const w = this.trajectoryCanvas.width;
    const h = this.trajectoryCanvas.height;
    ctx.fillStyle = '#05070B';
    ctx.fillRect(0, 0, w, h);

    // Subtle grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 34; x < w; x += 34) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 28; y < h; y += 28) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    if (this.points.length < 2) {
      ctx.fillStyle = '#64748B';
      ctx.font = '11px "JetBrains Mono", monospace';
      ctx.fillText('Move pointer over checkout card or simulate bot...', 14, h / 2);
      return;
    }

    const maxX = Math.max(420, ...this.points.map((p) => p.x));
    const maxY = Math.max(220, ...this.points.map((p) => p.y));
    const isBot = this.lastResult.classification === 'HEADLESS_BOT_DETECTED';

    ctx.strokeStyle = isBot ? '#EF4444' : '#00F0FF';
    ctx.lineWidth = 2;
    ctx.beginPath();
    this.points.forEach((p, idx) => {
      const px = (p.x / maxX) * (w - 24) + 12;
      const py = (p.y / maxY) * (h - 24) + 12;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // Highlight nodes
    ctx.fillStyle = isBot ? '#FCA5A5' : '#A5F3FC';
    for (const p of this.points) {
      const px = (p.x / maxX) * (w - 24) + 12;
      const py = (p.y / maxY) * (h - 24) + 12;
      ctx.beginPath();
      ctx.arc(px, py, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawSparklineCanvas(): void {
    const ctx = this.sparkCtx;
    const w = this.sparkCanvas.width;
    const h = this.sparkCanvas.height;
    ctx.fillStyle = '#05070B';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.5);
    ctx.lineTo(w, h * 0.5);
    ctx.stroke();

    if (this.speeds.length < 2) {
      ctx.fillStyle = '#64748B';
      ctx.font = '11px "JetBrains Mono", monospace';
      ctx.fillText('Awaiting pointer velocity samples...', 14, h / 2);
      return;
    }

    const maxSpd = Math.max(1.5, ...this.speeds);
    const isBot = this.lastResult.classification === 'HEADLESS_BOT_DETECTED';
    ctx.strokeStyle = isBot ? '#EF4444' : '#8B5CF6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    this.speeds.forEach((s, i) => {
      const x = (i / Math.max(1, this.speeds.length - 1)) * (w - 20) + 10;
      const y = h - 14 - (s / maxSpd) * (h - 28);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
}
