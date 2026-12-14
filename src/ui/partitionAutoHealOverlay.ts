import type { PartitionAutoHealState } from '../engine/networkPartitionAutoHeal.ts';

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export interface PartitionAutoHealOverlayCallbacks {
  onHealNow: () => void;
  onToggleAuto: () => void;
  onView3D: () => void;
}

/**
 * Renders the unmistakable animated Danger Sign, 5-second Alarm Countdown,
 * and 4-step Automatic System Self-Healing HUD overlay inside the workspace stage.
 */
export class PartitionAutoHealOverlay {
  private container: HTMLElement;
  private callbacks: PartitionAutoHealOverlayCallbacks;

  constructor(container: HTMLElement, callbacks: PartitionAutoHealOverlayCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.container.addEventListener('click', (ev) => {
      const target = (ev.target as HTMLElement | null)?.closest('button');
      if (!target) return;
      if (target.id === 'btn-overlay-heal-now') {
        this.callbacks.onHealNow();
      } else if (target.id === 'btn-overlay-toggle-auto') {
        this.callbacks.onToggleAuto();
      } else if (target.id === 'btn-overlay-view-3d') {
        this.callbacks.onView3D();
      }
    });
  }

  render(state: PartitionAutoHealState): void {
    if (state.phase === 'STANDBY') {
      this.container.classList.add('hidden');
      this.container.innerHTML = '';
      return;
    }

    this.container.classList.remove('hidden');

    const isDanger = state.phase === 'PARTITION_DANGER';
    const isHealing = state.phase === 'AUTO_HEALING';
    const isHealed = state.phase === 'HEALED_RESOLVED';

    const borderStyle = isDanger
      ? 'border-rose-500/85 bg-[#16070B]/95 shadow-[0_0_45px_rgba(244,63,94,0.38)]'
      : isHealing
        ? 'border-cyan-400/80 bg-[#07131E]/95 shadow-[0_0_40px_rgba(34,211,238,0.3)]'
        : 'border-emerald-400/85 bg-[#061812]/95 shadow-[0_0_40px_rgba(16,185,129,0.32)]';

    const barColor = isDanger
      ? 'bg-gradient-to-r from-rose-500 via-amber-400 to-rose-500'
      : isHealing
        ? 'bg-gradient-to-r from-cyan-400 via-sky-300 to-emerald-400'
        : 'bg-emerald-400';

    const iconSvg = isDanger
      ? `
        <div class="relative flex items-center justify-center w-12 h-12 shrink-0 rounded-xl bg-rose-500/20 border-2 border-rose-400 animate-pulse" aria-label="Danger Warning Sign">
          <svg viewBox="0 0 24 24" class="w-8 h-8 text-rose-400 drop-shadow-[0_0_10px_rgba(244,63,94,0.9)]" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" fill="rgba(244,63,94,0.22)"/>
            <line x1="12" y1="9" x2="12" y2="13.5"/>
            <circle cx="12" cy="17" r="0.9" fill="currentColor"/>
          </svg>
        </div>`
      : isHealing
        ? `
        <div class="relative flex items-center justify-center w-12 h-12 shrink-0 rounded-xl bg-cyan-500/20 border-2 border-cyan-400" aria-label="Automatic System Healing Active">
          <svg viewBox="0 0 24 24" class="w-7 h-7 text-cyan-300 animate-spin" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 12a9 9 0 1 1-2.64-6.36"/>
            <polyline points="21 3 21 9 15 9"/>
          </svg>
        </div>`
        : `
        <div class="relative flex items-center justify-center w-12 h-12 shrink-0 rounded-xl bg-emerald-500/20 border-2 border-emerald-400" aria-label="System Auto-Healed">
          <svg viewBox="0 0 24 24" class="w-7 h-7 text-emerald-300" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" fill="rgba(16,185,129,0.2)"/>
            <polyline points="9 12 11.2 14.2 15.5 9.8"/>
          </svg>
        </div>`;

    const statusBadge = isDanger
      ? `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/25 border border-rose-400/75 font-mono-num text-[11px] font-bold text-rose-100 animate-pulse">
           🔊 5s DANGER ALARM · ${state.alarmRemainingSec.toFixed(1)}s
         </span>`
      : isHealing
        ? `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/65 font-mono-num text-[11px] font-bold text-cyan-100">
             ⚡ AUTO-HEALING · ${state.progressPct}%
           </span>`
        : `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/70 font-mono-num text-[11px] font-bold text-emerald-100">
             ✅ 6/6 SHARDS RESTORED · HEALED #${state.healedCount}
           </span>`;

    const stepsHtml = state.steps
      .map((step) => {
        const cls =
          step.status === 'done'
            ? 'border-emerald-500/50 bg-emerald-950/45 text-emerald-200'
            : step.status === 'active'
              ? isDanger
                ? 'border-rose-400/75 bg-rose-950/60 text-rose-100'
                : 'border-cyan-400/75 bg-cyan-950/60 text-cyan-100'
              : 'border-slate-800 bg-slate-950/60 text-slate-400';
        const marker =
          step.status === 'done' ? '✓' : step.status === 'active' ? '●' : String(step.id);
        return `
          <div class="rounded-lg border px-2.5 py-1.5 font-mono-num text-[10.5px] leading-snug ${cls}">
            <div class="font-bold flex items-center gap-1.5">
              <span>${marker}</span>
              <span class="truncate">${escapeHtml(step.label)}</span>
            </div>
          </div>`;
      })
      .join('');

    const headlineColor = isDanger
      ? 'text-rose-200'
      : isHealing
        ? 'text-cyan-200'
        : 'text-emerald-200';

    this.container.innerHTML = `
      <div
        role="alert"
        aria-live="assertive"
        data-phase="${state.phase}"
        class="pointer-events-auto w-full max-w-4xl mx-auto rounded-2xl border-2 backdrop-blur-xl px-4 py-3 space-y-2.5 transition-all ${borderStyle}"
      >
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          <div class="flex items-start sm:items-center gap-3 min-w-0">
            ${iconSvg}
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-mono-num text-xs sm:text-sm font-extrabold tracking-wide ${headlineColor}">
                  ${escapeHtml(state.headline)}
                </span>
                ${statusBadge}
              </div>
              <p class="text-[11.5px] text-slate-200 mt-0.5 leading-snug">
                ${escapeHtml(state.subtext)}
              </p>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-1.5 shrink-0">
            <button type="button" id="btn-overlay-view-3d" class="px-2.5 py-1 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-cyan-400/50 text-cyan-200 text-[11px] font-semibold whitespace-nowrap cursor-pointer">
              3D Vault View
            </button>
            ${
              !isHealed
                ? `<button type="button" id="btn-overlay-heal-now" class="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/70 text-emerald-100 text-[11px] font-bold whitespace-nowrap cursor-pointer">
                     Heal Immediately
                   </button>`
                : ''
            }
            <button type="button" id="btn-overlay-toggle-auto" class="px-2.5 py-1 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-mono-num whitespace-nowrap cursor-pointer">
              Auto-Drill: ${state.enabled ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        <div class="h-1.5 w-full rounded-full bg-slate-900/90 overflow-hidden border border-slate-800">
          <div class="h-full transition-all duration-200 ${barColor}" style="width: ${state.progressPct}%;"></div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          ${stepsHtml}
        </div>
      </div>
    `;
  }
}
