import type { HashRingNode } from '../../engine/consistentHash.ts';
import type { KafkaEventRecord, TelemetrySnapshot } from '../../engine/types.ts';
import { TelemetryChartsSuite } from '../telemetryCharts.ts';

export interface TelemetryViewState {
  telemetry: TelemetrySnapshot;
  history: TelemetrySnapshot[];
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
  kafkaEvents: KafkaEventRecord[];
  recentSnowflakeIds: string[];
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class TelemetryView {
  readonly root: HTMLElement;
  private charts = new TelemetryChartsSuite();
  private mounted = false;
  private topicFilter: string = 'ALL';
  private decodedResultEl!: HTMLElement;
  private snowflakeInput!: HTMLInputElement;
  private ringSvgEl!: HTMLElement;
  private shardListEl!: HTMLElement;
  private rateStatsEl!: HTMLElement;
  private kafkaListEl!: HTMLElement;
  private lastState: TelemetryViewState | null = null;
  private lastRingHealthKey = '';
  private shardKeysSignature = '';
  private onToggleShard: (nodeId: string) => Promise<void>;

  constructor(onToggleShard: (nodeId: string) => Promise<void>) {
    this.onToggleShard = onToggleShard;
    this.root = document.createElement('div');
    this.root.className = 'h-full w-full overflow-y-auto p-4 lg:p-5 space-y-4';
    this.buildLayout();
  }

  private buildLayout(): void {
    this.root.innerHTML = `
      <section class="aegis-panel rounded-xl p-4 flex flex-col gap-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="text-sm font-semibold tracking-wide text-slate-100">OFFICIAL SYSTEM GPU &amp; CPU PAYMENT MONITOR</h2>
            <p class="text-xs text-slate-400">Real-time host CPU utilization, WebGL/Graph GPU pipeline compute load, memory footprint &amp; payment TPS correlation</p>
          </div>
          <div class="flex items-center gap-1.5 font-mono-num text-[11px]">
            <span class="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/35">OFFICIAL TELEMETRY</span>
            <span class="px-2 py-0.5 rounded bg-violet-500/15 text-violet-300 border border-violet-500/35">LIVE OS + GPU STREAM</span>
          </div>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 font-mono-num text-xs">
          <div class="bg-slate-950/80 border border-violet-500/30 rounded-lg px-3 py-2">
            <div class="text-[10px] text-slate-400">CPU UTILIZATION</div>
            <div id="sys-cpu-val" class="text-base font-bold text-violet-300 mt-0.5">—%</div>
          </div>
          <div class="bg-slate-950/80 border border-cyan-500/30 rounded-lg px-3 py-2">
            <div class="text-[10px] text-slate-400">GPU PIPELINE</div>
            <div id="sys-gpu-val" class="text-base font-bold text-cyan-300 mt-0.5">—%</div>
          </div>
          <div class="bg-slate-950/80 border border-emerald-500/30 rounded-lg px-3 py-2">
            <div class="text-[10px] text-slate-400">SYSTEM MEMORY</div>
            <div id="sys-mem-val" class="text-base font-bold text-emerald-300 mt-0.5">—%</div>
          </div>
          <div class="bg-slate-950/80 border border-slate-800 rounded-lg px-3 py-2">
            <div class="text-[10px] text-slate-400">CPU CORES</div>
            <div id="sys-cores-val" class="text-base font-bold text-slate-100 mt-0.5">—</div>
          </div>
          <div class="bg-slate-950/80 border border-slate-800 rounded-lg px-3 py-2">
            <div class="text-[10px] text-slate-400">GPU FRAME TIME</div>
            <div id="sys-gpums-val" class="text-base font-bold text-cyan-200 mt-0.5">— ms</div>
          </div>
          <div class="bg-slate-950/80 border border-amber-500/30 rounded-lg px-3 py-2">
            <div class="text-[10px] text-slate-400">MONITORED TPS</div>
            <div id="sys-tps-val" class="text-base font-bold text-amber-300 mt-0.5">—</div>
          </div>
        </div>

        <div id="chart-gpu-cpu" class="w-full h-60"></div>
      </section>

      <div class="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <section class="aegis-panel rounded-xl p-4 xl:col-span-2 flex flex-col">
          <div class="flex items-center justify-between mb-2">
            <div>
              <h2 class="text-sm font-semibold tracking-wide text-slate-100">LIVE STREAMING THROUGHPUT & ERROR RATE</h2>
              <p class="text-xs text-slate-400">High-frequency ECharts progressive canvas across payment gateway ingress</p>
            </div>
            <span class="font-mono-num text-[11px] px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/30">60 FPS CANVAS</span>
          </div>
          <div id="chart-tps" class="w-full h-56"></div>
        </section>

        <section class="aegis-panel rounded-xl p-4 flex flex-col">
          <div class="flex items-center justify-between mb-2">
            <div>
              <h2 class="text-sm font-semibold tracking-wide text-slate-100">CACHE & KAFKA LAG</h2>
              <p class="text-xs text-slate-400">Redis idempotency hit ratio vs consumer lag</p>
            </div>
          </div>
          <div id="chart-gauge" class="w-full h-56"></div>
        </section>
      </div>

      <div class="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <section class="aegis-panel rounded-xl p-4 flex flex-col">
          <div class="mb-2">
            <h2 class="text-sm font-semibold tracking-wide text-slate-100">API LATENCY HEATMAP (ms)</h2>
            <p class="text-xs text-slate-400">Rolling p50 / p95 / p99 quantile buckets</p>
          </div>
          <div id="chart-heatmap" class="w-full h-52"></div>
        </section>

        <section class="aegis-panel rounded-xl p-4 flex flex-col justify-between">
          <div>
            <div class="flex items-center justify-between mb-2">
              <div>
                <h2 class="text-sm font-semibold tracking-wide text-slate-100">CONSISTENT HASHING SHARD RING</h2>
                <p class="text-xs text-slate-400">64 virtual nodes/shard • click shard to test failover</p>
              </div>
              <span class="font-mono-num text-[11px] px-2 py-0.5 rounded bg-violet-500/15 text-violet-300 border border-violet-500/30">FNV-1A</span>
            </div>
            <div class="flex flex-col items-center gap-2.5 mt-2">
              <div id="hash-ring-svg" class="flex items-center justify-center"></div>
              <div id="hash-shard-list" class="grid grid-cols-2 gap-1.5 w-full"></div>
            </div>
          </div>
        </section>

        <section class="aegis-panel rounded-xl p-4 flex flex-col justify-between gap-3">
          <div>
            <div class="flex items-center justify-between mb-2">
              <h2 class="text-sm font-semibold tracking-wide text-slate-100">HYBRID RATE LIMITER</h2>
              <span class="font-mono-num text-[11px] px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">TOKEN + WINDOW</span>
            </div>
            <div id="rate-limiter-stats" class="grid grid-cols-2 gap-2 text-xs"></div>
          </div>

          <div class="border-t border-slate-800 pt-3">
            <div class="flex items-center justify-between mb-1.5">
              <h3 class="text-xs font-semibold tracking-wide text-cyan-300">64-BIT SNOWFLAKE ID DECODER</h3>
              <button type="button" id="btn-fill-latest-sf" class="text-[11px] font-mono-num px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/25">Use Latest TX</button>
            </div>
            <div class="flex gap-2 min-w-0">
              <input id="snowflake-decode-input" type="text" placeholder="Enter 64-bit Snowflake ID..." class="flex-1 min-w-0 bg-slate-950/90 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono-num text-slate-100 focus:outline-none focus:border-cyan-400" />
              <button type="button" id="btn-decode-sf" class="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/40 text-xs font-semibold shrink-0">Decode</button>
            </div>
            <div id="snowflake-decode-result" class="mt-2 text-[11px] font-mono-num text-slate-300 bg-slate-950/75 border border-slate-800 rounded-lg p-2">
              Click "Use Latest TX" or paste a 64-bit Snowflake ID to inspect bit-fields.
            </div>
          </div>
        </section>
      </div>

      <section class="aegis-panel rounded-xl p-4">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 class="text-sm font-semibold tracking-wide text-slate-100">KAFKA EVENT BUS STREAM</h2>
            <p class="text-xs text-slate-400">Partitioned append-only event log across authorization, risk, SCC alerts & DLQ</p>
          </div>
          <div class="flex flex-wrap gap-1.5" id="kafka-topic-filters">
            ${['ALL', 'payments.authorized', 'risk.evaluated', 'fraud.ring.detected', 'disputes.arbitrated', 'dlq.retries']
              .map(
                (t) =>
                  `<button type="button" data-topic="${t}" class="kafka-filter-btn px-2.5 py-1 rounded-md text-[11px] font-mono-num border ${
                    t === 'ALL'
                      ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                      : 'bg-slate-900/80 border-slate-700 text-slate-400 hover:text-slate-200'
                  }">${t}</button>`,
              )
              .join('')}
          </div>
        </div>
        <div id="kafka-event-list" class="space-y-1.5 max-h-60 overflow-y-auto pr-1"></div>
      </section>
    `;

    this.ringSvgEl = this.root.querySelector('#hash-ring-svg')!;
    this.shardListEl = this.root.querySelector('#hash-shard-list')!;
    this.rateStatsEl = this.root.querySelector('#rate-limiter-stats')!;
    this.kafkaListEl = this.root.querySelector('#kafka-event-list')!;
    this.snowflakeInput = this.root.querySelector('#snowflake-decode-input') as HTMLInputElement;
    this.decodedResultEl = this.root.querySelector('#snowflake-decode-result')!;

    this.root.querySelector('#btn-decode-sf')?.addEventListener('click', () => {
      void this.decodeSnowflake(this.snowflakeInput.value.trim());
    });

    this.root.querySelector('#btn-fill-latest-sf')?.addEventListener('click', () => {
      const latest = this.lastState?.recentSnowflakeIds[0];
      if (latest) {
        this.snowflakeInput.value = latest;
        void this.decodeSnowflake(latest);
      }
    });

    this.root.querySelectorAll('.kafka-filter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const topic = btn.getAttribute('data-topic') ?? 'ALL';
        this.topicFilter = topic;
        this.root.querySelectorAll('.kafka-filter-btn').forEach((b) => {
          const active = b.getAttribute('data-topic') === topic;
          b.className = `kafka-filter-btn px-2.5 py-1 rounded-md text-[11px] font-mono-num border ${
            active
              ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
              : 'bg-slate-900/80 border-slate-700 text-slate-400 hover:text-slate-200'
          }`;
        });
        if (this.lastState) this.renderKafka(this.lastState.kafkaEvents);
      });
    });
  }

  onShow(): void {
    const tpsEl = this.root.querySelector('#chart-tps') as HTMLElement | null;
    const heatEl = this.root.querySelector('#chart-heatmap') as HTMLElement | null;
    const gaugeEl = this.root.querySelector('#chart-gauge') as HTMLElement | null;
    const gpuCpuEl = this.root.querySelector('#chart-gpu-cpu') as HTMLElement | null;
    if (!this.mounted && tpsEl && heatEl && gaugeEl) {
      this.charts.mount(tpsEl, heatEl, gaugeEl, gpuCpuEl);
      this.mounted = true;
    }
    this.charts.resize();
    if (this.lastState) {
      this.update(this.lastState);
    }
  }

  resize(): void {
    if (this.mounted) this.charts.resize();
  }

  private async decodeSnowflake(id: string): Promise<void> {
    if (!id) return;
    try {
      const res = await fetch(`/api/snowflake/decode/${encodeURIComponent(id)}`);
      const data = await res.json();
      if (!res.ok) {
        this.decodedResultEl.innerHTML = `<span class="text-rose-400">${escapeHtml(data.error || 'Decode failed')}</span>`;
        return;
      }
      this.decodedResultEl.innerHTML = `
        <div class="grid grid-cols-2 gap-x-3 gap-y-1">
          <div><span class="text-slate-500">ISO Time:</span> <span class="text-cyan-300">${escapeHtml(String(data.isoTime))}</span></div>
          <div><span class="text-slate-500">DC / Worker:</span> <span class="text-emerald-300">${data.datacenterId} / ${data.workerId}</span></div>
          <div><span class="text-slate-500">Sequence:</span> <span class="text-violet-300">#${data.sequence}</span></div>
          <div><span class="text-slate-500">Epoch ms:</span> <span class="text-slate-200">${data.timestampMs}</span></div>
        </div>
      `;
    } catch {
      this.decodedResultEl.innerHTML = `<span class="text-rose-400">Failed to reach decoder service.</span>`;
    }
  }

  update(state: TelemetryViewState): void {
    this.lastState = state;
    if (!this.mounted) {
      const tpsEl = this.root.querySelector('#chart-tps') as HTMLElement | null;
      const heatEl = this.root.querySelector('#chart-heatmap') as HTMLElement | null;
      const gaugeEl = this.root.querySelector('#chart-gauge') as HTMLElement | null;
      const gpuCpuEl = this.root.querySelector('#chart-gpu-cpu') as HTMLElement | null;
      if (tpsEl && heatEl && gaugeEl && this.root.offsetParent !== null) {
        this.charts.mount(tpsEl, heatEl, gaugeEl, gpuCpuEl);
        this.mounted = true;
      }
    }

    const setVal = (sel: string, text: string) => {
      const el = this.root.querySelector(sel);
      if (el) el.textContent = text;
    };
    const t = state.telemetry;
    setVal('#sys-cpu-val', `${(t.cpuUsagePct ?? 0).toFixed(1)}%`);
    setVal('#sys-gpu-val', `${(t.gpuUsagePct ?? 0).toFixed(1)}%`);
    setVal('#sys-mem-val', `${(t.memoryUsedPct ?? 0).toFixed(1)}%`);
    setVal('#sys-cores-val', `${t.cpuCores ?? 1} vCPU`);
    setVal('#sys-gpums-val', `${(t.gpuRenderMs ?? 0).toFixed(1)} ms`);
    setVal('#sys-tps-val', `${t.liveTps.toLocaleString()}`);

    if (this.mounted && state.history.length > 0) {
      this.charts.update(state.history, state.telemetry);
    }

    if (!this.snowflakeInput.value && state.recentSnowflakeIds[0]) {
      this.snowflakeInput.value = state.recentSnowflakeIds[0];
      void this.decodeSnowflake(state.recentSnowflakeIds[0]);
    }

    this.renderHashRing(state.hashRing);
    this.renderRateLimiter(state.rateLimiter);
    this.renderKafka(state.kafkaEvents);
  }

  private renderHashRing(shards: HashRingNode[]): void {
    const healthKey = shards.map((s) => `${s.id}:${s.healthy ? 1 : 0}`).join('|');
    if (healthKey !== this.lastRingHealthKey) {
      this.lastRingHealthKey = healthKey;
      const cx = 74;
      const cy = 74;
      const r = 54;
      const points = shards
        .map((s, idx) => {
          const angle = (idx / Math.max(1, shards.length)) * Math.PI * 2 - Math.PI / 2;
          const x = cx + Math.cos(angle) * r;
          const y = cy + Math.sin(angle) * r;
          const fill = s.healthy ? '#10B981' : '#EF4444';
          const stroke = s.healthy ? '#00F0FF' : '#FCA5A5';
          return `
            <g>
              <line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${
                s.healthy ? 'rgba(0,240,255,0.28)' : 'rgba(239,68,68,0.22)'
              }" stroke-width="1.5" stroke-dasharray="${s.healthy ? 'none' : '3,3'}" />
              <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="10" fill="${fill}" fill-opacity="0.22" stroke="${stroke}" stroke-width="1.8" />
              <text x="${x.toFixed(1)}" y="${(y + 3).toFixed(1)}" text-anchor="middle" fill="#E6EDF7" font-size="8" font-family="JetBrains Mono">S${s.shardIndex}</text>
            </g>
          `;
        })
        .join('');

      this.ringSvgEl.innerHTML = `
        <svg width="148" height="148" viewBox="0 0 148 148" class="shrink-0">
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(124,58,237,0.35)" stroke-width="2" />
          <circle cx="${cx}" cy="${cy}" r="18" fill="rgba(0,240,255,0.12)" stroke="#00F0FF" stroke-width="1.5" />
          <text x="${cx}" y="${cy + 3}" text-anchor="middle" fill="#00F0FF" font-size="8.5" font-family="JetBrains Mono">RING</text>
          ${points}
        </svg>
      `;
    }

    const keysSig = shards.map((s) => s.id).join('|');
    if (keysSig !== this.shardKeysSignature) {
      this.shardKeysSignature = keysSig;
      this.shardListEl.innerHTML = shards
        .map(
          (s) => `
          <button type="button" data-shard-id="${escapeHtml(s.id)}" class="shard-toggle-btn w-full flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg border text-left text-[10.5px] font-mono-num transition-colors bg-slate-900/80 border-slate-700/80 hover:border-cyan-400/50 text-slate-200 overflow-hidden">
            <span class="flex items-center min-w-0 flex-1 overflow-hidden"><span data-role="dot" class="inline-block w-2 h-2 rounded-full mr-1.5 bg-emerald-400 shrink-0"></span><span class="truncate">${escapeHtml(s.id.replace(/^shard-/, ''))}</span></span>
            <span data-role="meta" class="text-slate-400 shrink-0">0 • UP</span>
          </button>
        `,
        )
        .join('');

      this.shardListEl.querySelectorAll('.shard-toggle-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-shard-id');
          if (id) void this.onToggleShard(id);
        });
      });
    }

    for (const s of shards) {
      const btn = this.shardListEl.querySelector(`[data-shard-id="${CSS.escape(s.id)}"]`) as HTMLElement | null;
      if (!btn) continue;
      btn.className = `shard-toggle-btn w-full flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg border text-left text-[10.5px] font-mono-num transition-colors overflow-hidden ${
        s.healthy
          ? 'bg-slate-900/80 border-slate-700/80 hover:border-cyan-400/50 text-slate-200'
          : 'bg-rose-950/50 border-rose-500/60 hover:border-rose-400 text-rose-200'
      }`;
      const dot = btn.querySelector('[data-role="dot"]') as HTMLElement | null;
      if (dot) {
        dot.className = `inline-block w-2 h-2 rounded-full mr-1.5 shrink-0 ${
          s.healthy ? 'bg-emerald-400' : 'bg-rose-500'
        }`;
      }
      const meta = btn.querySelector('[data-role="meta"]') as HTMLElement | null;
      if (meta) {
        meta.textContent = `${s.routedCount} • ${s.healthy ? 'UP' : 'DOWN'}`;
      }
    }
  }

  private renderRateLimiter(stats: TelemetryViewState['rateLimiter']): void {
    this.rateStatsEl.innerHTML = `
      <div class="bg-slate-950/75 border border-slate-800 rounded-lg p-2">
        <div class="text-slate-400 text-[10px]">BUCKET CAPACITY</div>
        <div class="font-mono-num text-sm font-semibold text-cyan-300">${stats.capacity} tok / ${stats.refillPerSec}/s</div>
      </div>
      <div class="bg-slate-950/75 border border-slate-800 rounded-lg p-2">
        <div class="text-slate-400 text-[10px]">SLIDING WINDOW</div>
        <div class="font-mono-num text-sm font-semibold text-violet-300">${stats.windowMaxRequests} req / ${stats.windowMs / 1000}s</div>
      </div>
      <div class="bg-slate-950/75 border border-slate-800 rounded-lg p-2">
        <div class="text-slate-400 text-[10px]">ALLOWED</div>
        <div class="font-mono-num text-sm font-semibold text-emerald-400">${stats.totalAllowed.toLocaleString()}</div>
      </div>
      <div class="bg-slate-950/75 border border-slate-800 rounded-lg p-2">
        <div class="text-slate-400 text-[10px]">THROTTLED (429)</div>
        <div class="font-mono-num text-sm font-semibold text-rose-400">${stats.totalThrottled.toLocaleString()}</div>
      </div>
    `;
  }

  private renderKafka(events: KafkaEventRecord[]): void {
    const filtered =
      this.topicFilter === 'ALL' ? events : events.filter((e) => e.topic === this.topicFilter);

    if (filtered.length === 0) {
      this.kafkaListEl.innerHTML = `<div class="text-xs text-slate-500 py-4 text-center">No events captured on topic ${escapeHtml(this.topicFilter)} yet.</div>`;
      return;
    }

    this.kafkaListEl.innerHTML = filtered
      .slice(0, 20)
      .map((ev) => {
        const badgeClass =
          ev.topic === 'fraud.ring.detected'
            ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
            : ev.topic === 'dlq.retries'
              ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
              : ev.topic === 'disputes.arbitrated'
                ? 'bg-violet-500/20 text-violet-300 border-violet-500/40'
                : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30';

        return `
          <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-950/75 border border-slate-800/90 text-xs font-mono-num">
            <div class="flex items-center gap-2 min-w-0">
              <span class="px-2 py-0.5 rounded border text-[10px] shrink-0 ${badgeClass}">${escapeHtml(ev.topic)}</span>
              <span class="text-slate-400 shrink-0">P${ev.partition}:#${ev.offset}</span>
              <span class="text-slate-200 truncate">${escapeHtml(ev.payloadSummary)}</span>
            </div>
            <span class="text-slate-500 text-[11px] shrink-0">${new Date(ev.timestamp).toLocaleTimeString('en-US', { hour12: false })}</span>
          </div>
        `;
      })
      .join('');
  }

  dispose(): void {
    this.charts.dispose();
  }
}
