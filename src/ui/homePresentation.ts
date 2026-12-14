import {
  getChapterNumber,
  getSlideLayoutKind,
  MANUAL_SLIDES,
  renderSlideFlowchartSvg,
  type ManualSlide,
  type SlideSection,
  type SlideTemplateTheme,
} from './manualSlides.ts';
import { exportUserManualPdf, exportUserManualPptx } from './manualExporter.ts';

const SECTIONS: SlideSection[] = [
  'Overview',
  'Start & Setup',
  'Core Engine',
  'AI & Risk',
  '3D Defense & Math',
  'Operations & Credits',
  'Distributed Core & DST',
];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class HomePresentationController {
  private containerEl: HTMLElement;
  private currentIdx = 0;
  private templateTheme: SlideTemplateTheme = 'obsidian';
  private showAllGrid = false;
  private isOpen = false;
  private busyExport = false;

  private deckCollapsibleEl!: HTMLElement;
  private btnToggleDeckEl!: HTMLButtonElement;
  private deckFrameEl!: HTMLElement;
  private stageEl!: HTMLElement;
  private counterEl!: HTMLElement;
  private progressBarEl!: HTMLElement;
  private jumpSelectEl!: HTMLSelectElement;
  private gridContainerEl!: HTMLElement;
  private btnPrevEl!: HTMLButtonElement;
  private btnNextEl!: HTMLButtonElement;
  private btnToggleGridEl!: HTMLButtonElement;
  private btnFullscreenEl!: HTMLButtonElement;
  private downloadStatusEl!: HTMLElement;
  private downloadMenuEl!: HTMLElement;
  private btnDownloadToggleEl!: HTMLButtonElement;
  private keydownHandler: (e: KeyboardEvent) => void;

  constructor(containerEl: HTMLElement) {
    this.containerEl = containerEl;
    this.renderShell();
    this.cacheEls();
    this.bindEvents();
    this.renderSlide();

    this.keydownHandler = (e: KeyboardEvent) => {
      if (!this.isOpen) return;
      const gate = document.getElementById('auth-gate-screen');
      const modal = document.getElementById('signin-modal');
      if (!gate || gate.classList.contains('hidden')) return;
      if (modal && !modal.classList.contains('hidden')) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        this.goTo(this.currentIdx + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        this.goTo(this.currentIdx - 1);
      }
    };
    window.addEventListener('keydown', this.keydownHandler);
  }

  private renderShell(): void {
    const sectionTabsHtml = SECTIONS.map((sec) => {
      const firstPage = MANUAL_SLIDES.findIndex((s) => s.section === sec);
      return `<button type="button" data-deck-section="${escapeHtml(sec)}" data-first-idx="${firstPage}" class="deck-sec-tab px-3 py-1.5 rounded-md text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer">${escapeHtml(sec)}</button>`;
    }).join('');

    const totalSlides = MANUAL_SLIDES.length;
    const jumpOptionsHtml = MANUAL_SLIDES.map(
      (s, idx) =>
        `<option value="${idx}">${String(s.page).padStart(2, '0')} / ${totalSlides} — ${escapeHtml(s.title.slice(0, 48))}</option>`,
    ).join('');

    this.containerEl.innerHTML = `
      <section aria-label="AegisPay ${totalSlides}-Page Executive User Manual Presentation" class="rounded-2xl bg-[#0A101B] border border-cyan-500/20 p-5 sm:p-6">
        <!-- Executive Deck Header & Unified Download Bar (Collapsed by default; opens on click) -->
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div class="space-y-1 max-w-2xl">
            <div class="font-mono-num text-[11px] text-cyan-300 tracking-wide">
              Executive ${totalSlides}-Slide Presentation · Setup Flowcharts · Complete User Manual
            </div>
            <h2 class="text-lg sm:text-xl font-bold tracking-tight text-white">
              AegisPay System Deck &amp; User Manual (${totalSlides} Slides)
            </h2>
            <p class="text-xs sm:text-sm text-slate-400 leading-relaxed">
              Click <span class="text-cyan-300 font-semibold">Open ${totalSlides} Slides</span> to browse setup flowcharts, 3D Hacker Defense, Security Math Lab, ISO 8583, ZK-KYC, and smart AI engines—or switch themes and download PPTX / PDF.
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              id="btn-toggle-deck-viewer"
              aria-expanded="false"
              aria-controls="deck-collapsible-body"
              class="px-3.5 py-2 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 text-cyan-200 text-xs font-bold tracking-wide transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open ${totalSlides} Slides ↓
            </button>

            <!-- Template Style Switcher -->
            <div role="group" aria-label="Presentation Theme" class="flex items-center gap-1 p-1 rounded-lg bg-[#070B12] border border-slate-800">
              <button type="button" id="btn-theme-obsidian" class="px-3 py-1 rounded-md text-[11px] font-semibold bg-cyan-500/20 text-cyan-200 whitespace-nowrap cursor-pointer">
                Dark Theme
              </button>
              <button type="button" id="btn-theme-ivory" class="px-3 py-1 rounded-md text-[11px] font-medium text-slate-400 hover:text-white whitespace-nowrap cursor-pointer">
                Light Theme
              </button>
            </div>

            <!-- Single Unified Download User Manual Control -->
            <div class="relative">
              <button type="button" id="btn-manual-download-menu" aria-haspopup="true" aria-expanded="false" class="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold tracking-wide transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer">
                <span>Download User Manual (PPT / PDF)</span>
                <span aria-hidden="true" class="text-[10px]">▾</span>
              </button>
              <div id="manual-download-dropdown" class="hidden absolute left-0 lg:left-auto lg:right-0 mt-2 w-76 max-w-[calc(100vw-2rem)] rounded-xl bg-[#0B111C] border border-cyan-400/40 shadow-2xl p-1.5 z-30 space-y-1">
                <button type="button" id="btn-download-manual-pptx" class="w-full text-left px-3 py-2.5 rounded-lg hover:bg-slate-800/90 transition-colors flex items-center justify-between gap-2 cursor-pointer">
                  <div>
                    <div class="text-xs font-semibold text-white">Executive PowerPoint (.pptx)</div>
                    <div class="text-[11px] text-slate-400">${totalSlides} widescreen slides in selected theme</div>
                  </div>
                  <span class="font-mono-num text-[11px] font-bold text-cyan-300 shrink-0">PPTX</span>
                </button>
                <button type="button" id="btn-download-manual-pdf" class="w-full text-left px-3 py-2.5 rounded-lg hover:bg-slate-800/90 transition-colors flex items-center justify-between gap-2 cursor-pointer">
                  <div>
                    <div class="text-xs font-semibold text-white">Executive User Manual (.pdf)</div>
                    <div class="text-[11px] text-slate-400">${totalSlides} print-ready 16:9 pages in selected theme</div>
                  </div>
                  <span class="font-mono-num text-[11px] font-bold text-emerald-300 shrink-0">PDF</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div id="manual-download-status" aria-live="polite" class="hidden mt-3 rounded-lg px-3.5 py-2 bg-emerald-950/50 border border-emerald-500/40 font-mono-num text-xs text-emerald-200"></div>

        <!-- Collapsible ${totalSlides}-Slide Viewer (Hidden by default; opens when user clicks Open ${totalSlides} Slides) -->
        <div id="deck-collapsible-body" class="hidden mt-4 pt-4 border-t border-slate-800/80 space-y-4">
          <!-- Section Navigation & Controls -->
          <div class="flex flex-col gap-2.5">
            <div class="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#070B12] border border-slate-800/90">
              ${sectionTabsHtml}
            </div>

            <div class="flex items-center justify-between gap-2 flex-wrap">
              <select id="deck-jump-select" aria-label="Jump to slide number" class="bg-[#070B12] border border-slate-700 hover:border-cyan-400/50 rounded-lg px-2.5 py-1.5 font-mono-num text-xs text-slate-200 max-w-[320px] focus:outline-none">
                ${jumpOptionsHtml}
              </select>
              <div class="flex items-center gap-2 shrink-0 flex-wrap">
                <button type="button" id="btn-deck-grid" class="px-3 py-1.5 rounded-lg bg-[#070B12] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0 cursor-pointer">
                  All ${totalSlides} Slides
                </button>
                <button type="button" id="btn-deck-fullscreen" class="px-3 py-1.5 rounded-lg bg-[#070B12] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-cyan-200 whitespace-nowrap shrink-0 cursor-pointer">
                  Present Fullscreen
                </button>
              </div>
            </div>
          </div>

          <!-- Professional 16:9 Presentation Canvas Frame -->
          <div id="deck-canvas-frame" class="rounded-2xl border border-slate-700/80 shadow-2xl overflow-hidden bg-[#070B12] flex flex-col">
            <!-- Slide Stage (Renders full executive master template) -->
            <div id="deck-slide-stage" class="w-full lg:aspect-[16/9] min-h-[460px] flex flex-col justify-between"></div>

            <!-- Progress Track -->
            <div class="h-1 w-full bg-slate-900">
              <div id="deck-progress-bar" class="h-full bg-cyan-400 transition-all duration-200" style="width: ${(100 / totalSlides).toFixed(2)}%;"></div>
            </div>

            <!-- Presenter Control Bar -->
            <div class="px-5 py-3 border-t border-slate-800/90 bg-[#060A12] flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-2">
                <button type="button" id="btn-deck-prev" class="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 border border-slate-700 text-xs font-semibold text-slate-100 whitespace-nowrap cursor-pointer">
                  ← Previous
                </button>
                <button type="button" id="btn-deck-next" class="px-3.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 disabled:opacity-40 border border-cyan-400/50 text-xs font-semibold text-cyan-200 whitespace-nowrap cursor-pointer">
                  Next Slide →
                </button>
              </div>

              <div class="flex items-center gap-3 font-mono-num text-xs text-slate-400">
                <span id="deck-slide-counter" class="text-slate-200 font-semibold">Slide 01 / ${totalSlides}</span>
                <span aria-hidden="true" class="hidden sm:inline">·</span>
                <span class="hidden sm:inline">Arrow keys ← / → · ESC exits fullscreen</span>
              </div>
            </div>
          </div>

          <!-- Collapsible Slide Index Grid -->
          <div id="deck-all-grid" class="hidden grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 pt-1"></div>
        </div>
      </section>
    `;
  }

  private cacheEls(): void {
    this.deckCollapsibleEl = this.containerEl.querySelector('#deck-collapsible-body')!;
    this.btnToggleDeckEl = this.containerEl.querySelector('#btn-toggle-deck-viewer')!;
    this.deckFrameEl = this.containerEl.querySelector('#deck-canvas-frame')!;
    this.stageEl = this.containerEl.querySelector('#deck-slide-stage')!;
    this.counterEl = this.containerEl.querySelector('#deck-slide-counter')!;
    this.progressBarEl = this.containerEl.querySelector('#deck-progress-bar')!;
    this.jumpSelectEl = this.containerEl.querySelector('#deck-jump-select')!;
    this.gridContainerEl = this.containerEl.querySelector('#deck-all-grid')!;
    this.btnPrevEl = this.containerEl.querySelector('#btn-deck-prev')!;
    this.btnNextEl = this.containerEl.querySelector('#btn-deck-next')!;
    this.btnToggleGridEl = this.containerEl.querySelector('#btn-deck-grid')!;
    this.btnFullscreenEl = this.containerEl.querySelector('#btn-deck-fullscreen')!;
    this.downloadStatusEl = this.containerEl.querySelector('#manual-download-status')!;
    this.downloadMenuEl = this.containerEl.querySelector('#manual-download-dropdown')!;
    this.btnDownloadToggleEl = this.containerEl.querySelector('#btn-manual-download-menu')!;
  }

  public setOpen(open: boolean, scrollToDeck = false): void {
    this.isOpen = open;
    this.deckCollapsibleEl.classList.toggle('hidden', !open);
    this.btnToggleDeckEl.setAttribute('aria-expanded', String(open));
    this.btnToggleDeckEl.textContent = open ? 'Hide Slides ✕' : `Open ${MANUAL_SLIDES.length} Slides ↓`;
    if (open && scrollToDeck) {
      this.containerEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  private bindEvents(): void {
    this.btnToggleDeckEl.addEventListener('click', () => {
      this.setOpen(!this.isOpen, false);
    });

    this.btnPrevEl.addEventListener('click', () => this.goTo(this.currentIdx - 1));
    this.btnNextEl.addEventListener('click', () => this.goTo(this.currentIdx + 1));

    this.jumpSelectEl.addEventListener('change', () => {
      const idx = Number(this.jumpSelectEl.value);
      if (Number.isFinite(idx)) this.goTo(idx);
    });

    this.containerEl.querySelector('#btn-theme-obsidian')?.addEventListener('click', () => {
      this.setTemplateTheme('obsidian');
    });
    this.containerEl.querySelector('#btn-theme-ivory')?.addEventListener('click', () => {
      this.setTemplateTheme('ivory');
    });

    this.btnFullscreenEl.addEventListener('click', () => {
      if (document.fullscreenElement) {
        void document.exitFullscreen();
      } else if (this.deckFrameEl.requestFullscreen) {
        void this.deckFrameEl.requestFullscreen();
      }
    });

    this.containerEl.querySelectorAll<HTMLButtonElement>('.deck-sec-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const firstIdx = Number(btn.dataset.firstIdx ?? '0');
        if (Number.isFinite(firstIdx)) this.goTo(firstIdx);
      });
    });

    this.btnToggleGridEl.addEventListener('click', () => {
      this.showAllGrid = !this.showAllGrid;
      this.gridContainerEl.classList.toggle('hidden', !this.showAllGrid);
      this.btnToggleGridEl.textContent = this.showAllGrid ? 'Hide Slide Grid' : `All ${MANUAL_SLIDES.length} Slides`;
      if (this.showAllGrid) {
        this.renderThumbnailGrid();
      }
    });

    this.btnDownloadToggleEl.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = this.downloadMenuEl.classList.contains('hidden');
      this.downloadMenuEl.classList.toggle('hidden', !willOpen);
      this.btnDownloadToggleEl.setAttribute('aria-expanded', String(willOpen));
    });

    document.addEventListener('click', (e) => {
      const t = e.target as Node | null;
      if (
        !this.downloadMenuEl.classList.contains('hidden') &&
        t &&
        !this.downloadMenuEl.contains(t) &&
        !this.btnDownloadToggleEl.contains(t)
      ) {
        this.downloadMenuEl.classList.add('hidden');
        this.btnDownloadToggleEl.setAttribute('aria-expanded', 'false');
      }
    });

    this.containerEl
      .querySelector('#btn-download-manual-pptx')
      ?.addEventListener('click', () => {
        this.downloadMenuEl.classList.add('hidden');
        this.btnDownloadToggleEl.setAttribute('aria-expanded', 'false');
        void this.handleDownload('pptx');
      });

    this.containerEl
      .querySelector('#btn-download-manual-pdf')
      ?.addEventListener('click', () => {
        this.downloadMenuEl.classList.add('hidden');
        this.btnDownloadToggleEl.setAttribute('aria-expanded', 'false');
        void this.handleDownload('pdf');
      });
  }

  private setTemplateTheme(theme: SlideTemplateTheme): void {
    this.templateTheme = theme;
    const btnObs = this.containerEl.querySelector('#btn-theme-obsidian');
    const btnIvo = this.containerEl.querySelector('#btn-theme-ivory');
    if (btnObs) {
      btnObs.className =
        theme === 'obsidian'
          ? 'px-3 py-1.5 rounded-md text-[11px] font-semibold bg-cyan-500/20 text-cyan-200 whitespace-nowrap cursor-pointer'
          : 'px-3 py-1.5 rounded-md text-[11px] font-medium text-slate-400 hover:text-white whitespace-nowrap cursor-pointer';
    }
    if (btnIvo) {
      btnIvo.className =
        theme === 'ivory'
          ? 'px-3 py-1.5 rounded-md text-[11px] font-semibold bg-amber-400/20 text-amber-200 whitespace-nowrap cursor-pointer'
          : 'px-3 py-1.5 rounded-md text-[11px] font-medium text-slate-400 hover:text-white whitespace-nowrap cursor-pointer';
    }
    this.renderSlide();
  }

  private async handleDownload(format: 'pptx' | 'pdf'): Promise<void> {
    if (this.busyExport) return;
    this.busyExport = true;
    const themeLabel = this.templateTheme === 'ivory' ? 'Light Theme' : 'Dark Theme';
    this.downloadStatusEl.classList.remove('hidden');
    const totalSlides = MANUAL_SLIDES.length;
    this.downloadStatusEl.textContent =
      format === 'pptx'
        ? `Generating ${totalSlides}-slide ${themeLabel} PowerPoint (.pptx)...`
        : `Generating ${totalSlides}-page ${themeLabel} PDF (.pdf)...`;

    try {
      if (format === 'pptx') {
        const res = await exportUserManualPptx(this.templateTheme, (msg) => {
          this.downloadStatusEl.textContent = msg;
        });
        this.downloadStatusEl.textContent = `Downloaded ${res.filename} (${res.slideCount} slides · ${themeLabel} · Made by Ankur Upadhyay)`;
      } else {
        const res = await exportUserManualPdf(this.templateTheme, (msg) => {
          this.downloadStatusEl.textContent = msg;
        });
        this.downloadStatusEl.textContent = `Downloaded ${res.filename} (${res.pageCount} pages · ${themeLabel} · Made by Ankur Upadhyay)`;
      }
    } catch (err) {
      this.downloadStatusEl.textContent = `Export failed: ${err instanceof Error ? err.message : 'Unexpected error'}`;
    } finally {
      this.busyExport = false;
    }
  }

  public goTo(idx: number): void {
    const clamped = Math.max(0, Math.min(MANUAL_SLIDES.length - 1, idx));
    this.currentIdx = clamped;
    this.renderSlide();
    if (this.showAllGrid) {
      this.renderThumbnailGrid();
    }
  }

  private renderVisualPane(slide: ManualSlide, isIvory: boolean): string {
    const frameCls = isIvory
      ? 'bg-white border border-slate-200 shadow-sm'
      : 'bg-[#0C1320] border border-slate-800/90';
    const capCls = isIvory ? 'text-slate-500' : 'text-slate-400';
    const metricCardCls = isIvory
      ? 'bg-slate-50 border border-slate-200'
      : 'bg-[#0A111D] border border-slate-800';
    const metricLblCls = isIvory ? 'text-slate-500' : 'text-slate-400';
    const metricValCls = isIvory ? 'text-sky-700' : 'text-cyan-300';

    const metricsHtml =
      slide.keyMetrics && slide.keyMetrics.length > 0
        ? `<div class="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2.5">
            ${slide.keyMetrics
              .map(
                (m) => `
                <div class="rounded-lg px-3 py-2 ${metricCardCls}">
                  <div class="font-mono-num text-[9.5px] uppercase tracking-wide ${metricLblCls}">${escapeHtml(m.label)}</div>
                  <div class="font-mono-num text-xs font-bold mt-0.5 ${metricValCls}">${escapeHtml(m.value)}</div>
                </div>`,
              )
              .join('')}
          </div>`
        : '';

    if (slide.imageUrl) {
      return `
        <figure class="h-full rounded-xl p-3 flex flex-col justify-between ${frameCls}">
          <div class="relative rounded-lg overflow-hidden border ${isIvory ? 'border-slate-200 bg-slate-900' : 'border-slate-800 bg-[#050810]'} aspect-video w-full flex items-center justify-center">
            <img
              src="${slide.imageUrl}"
              alt="${escapeHtml(slide.imageAlt || slide.title)}"
              referrerpolicy="no-referrer"
              loading="lazy"
              class="w-full h-full object-cover"
              onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';"
            />
            <div style="display:none;" class="absolute inset-0 flex-col items-center justify-center p-6 text-center bg-slate-900">
              <div class="font-mono-num text-xs text-cyan-300 font-bold">AEGISPAY VISUAL EXHIBIT</div>
              <div class="text-xs text-slate-400 mt-1">${escapeHtml(slide.imageCaption || slide.title)}</div>
            </div>
          </div>
          ${
            slide.imageCaption
              ? `<figcaption class="font-mono-num text-[10.5px] text-center pt-2 ${capCls}">${escapeHtml(slide.imageCaption)}</figcaption>`
              : ''
          }
          ${metricsHtml}
        </figure>`;
    }

    if (slide.flowchart) {
      return `
        <div class="h-full rounded-xl p-2.5 flex flex-col justify-between ${frameCls}">
          <div class="rounded-lg overflow-hidden aspect-video w-full">
            ${renderSlideFlowchartSvg(slide.flowchart, this.templateTheme)}
          </div>
          ${metricsHtml}
        </div>`;
    }

    return '';
  }

  private renderNumberedInsights(slide: ManualSlide, isIvory: boolean): string {
    const rowCls = isIvory
      ? 'bg-white border border-slate-200 text-slate-700'
      : 'bg-[#0C1320] border border-slate-800/90 text-slate-200';
    const numCls = isIvory
      ? 'bg-sky-50 border border-sky-300 text-sky-700'
      : 'bg-cyan-500/10 border border-cyan-400/40 text-cyan-300';
    const calloutCls = isIvory
      ? 'bg-sky-50 border border-sky-200 text-sky-950'
      : 'bg-[#0A1C2A] border border-cyan-500/30 text-cyan-100';
    const calloutLblCls = isIvory ? 'text-sky-700' : 'text-cyan-300';

    const items = slide.bullets
      .map(
        (b, idx) => `
        <li class="rounded-lg px-3 py-2.5 flex items-start gap-3 ${rowCls}">
          <span class="font-mono-num text-[10.5px] font-bold px-1.5 py-0.5 rounded shrink-0 mt-0.5 ${numCls}">0${idx + 1}</span>
          <span class="text-xs sm:text-[13px] leading-relaxed">${escapeHtml(b)}</span>
        </li>`,
      )
      .join('');

    return `
      <div class="flex flex-col justify-between gap-3 h-full">
        <ul class="space-y-2">${items}</ul>
        <div class="rounded-lg px-3.5 py-2.5 text-xs leading-relaxed ${calloutCls}">
          <span class="font-mono-num text-[10px] font-bold tracking-wider uppercase mr-1.5 ${calloutLblCls}">Operator Guide ·</span>
          ${escapeHtml(slide.howToUse)}
        </div>
      </div>`;
  }

  private renderSlide(): void {
    const slide: ManualSlide = MANUAL_SLIDES[this.currentIdx];
    const layout = getSlideLayoutKind(slide);
    const isIvory = this.templateTheme === 'ivory';

    const pct = ((slide.page / MANUAL_SLIDES.length) * 100).toFixed(2);
    this.progressBarEl.style.width = `${pct}%`;
    this.progressBarEl.className = isIvory
      ? 'h-full bg-sky-600 transition-all duration-200'
      : 'h-full bg-cyan-400 transition-all duration-200';
    this.counterEl.textContent = `Slide ${String(slide.page).padStart(2, '0')} / ${MANUAL_SLIDES.length}`;
    this.jumpSelectEl.value = String(this.currentIdx);
    this.btnPrevEl.disabled = this.currentIdx === 0;
    this.btnNextEl.disabled = this.currentIdx === MANUAL_SLIDES.length - 1;

    this.containerEl.querySelectorAll<HTMLButtonElement>('.deck-sec-tab').forEach((btn) => {
      const active = btn.dataset.deckSection === slide.section;
      btn.className = active
        ? 'deck-sec-tab px-3 py-1.5 rounded-md text-xs font-semibold bg-cyan-500/20 text-cyan-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
        : 'deck-sec-tab px-3 py-1.5 rounded-md text-xs font-medium text-slate-400 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer';
    });

    const canvasBg = isIvory
      ? 'bg-[#F8FAFC] text-slate-900'
      : 'bg-[#070B12] text-slate-100';
    const headerBorder = isIvory ? 'border-slate-200' : 'border-slate-800/90';
    const mutedText = isIvory ? 'text-slate-500' : 'text-slate-400';
    const titleText = isIvory ? 'text-slate-900' : 'text-white';
    const subText = isIvory ? 'text-slate-600' : 'text-slate-300';
    const accentText = isIvory ? 'text-sky-700' : 'text-cyan-300';
    const goldText = isIvory ? 'text-amber-700' : 'text-amber-300';
    const monogramCls = isIvory
      ? 'bg-sky-50 border border-sky-400 text-sky-700'
      : 'bg-cyan-500/15 border border-cyan-400/50 text-cyan-300';

    const totalSlides = MANUAL_SLIDES.length;
    const runningHeader = `
      <div class="px-5 sm:px-7 py-3 border-b ${headerBorder} flex items-center justify-between gap-2 shrink-0">
        <div class="flex items-center gap-2.5 min-w-0">
          <span class="w-6 h-6 rounded flex items-center justify-center font-mono-num text-[10px] font-bold shrink-0 ${monogramCls}">AP</span>
          <span class="font-mono-num text-[10.5px] font-semibold tracking-wider truncate ${mutedText}">
            AEGISPAY · EXECUTIVE SYSTEM ARCHITECTURE &amp; USER MANUAL
          </span>
        </div>
        <div class="font-mono-num text-[10.5px] font-semibold whitespace-nowrap shrink-0 ${accentText}">
          ${escapeHtml(slide.section.toUpperCase())} · ${String(slide.page).padStart(2, '0')} / ${totalSlides}
        </div>
      </div>`;

    const runningFooter = `
      <div class="px-5 sm:px-7 py-2.5 border-t ${headerBorder} flex items-center justify-between gap-2 text-[10.5px] font-mono-num shrink-0">
        <span class="${mutedText} truncate">AegisPay Financial Infrastructure Suite</span>
        <span class="font-semibold whitespace-nowrap ${goldText}">Made by Ankur Upadhyay</span>
        <span class="${mutedText} whitespace-nowrap">Page ${String(slide.page).padStart(2, '0')} of ${totalSlides}</span>
      </div>`;

    // 1. EXECUTIVE COVER SLIDE (Slide 01)
    if (layout === 'cover') {
      this.stageEl.className = `w-full lg:aspect-[16/9] min-h-[460px] flex flex-col justify-between ${canvasBg}`;
      this.stageEl.innerHTML = `
        <div class="h-1.5 w-full ${isIvory ? 'bg-sky-700' : 'bg-cyan-400'}"></div>
        <div class="flex-1 px-6 sm:px-9 py-6 sm:py-8 grid grid-cols-1 lg:grid-cols-12 gap-7 items-center">
          <div class="lg:col-span-6 space-y-5">
            <div class="flex items-center gap-2.5">
              <span class="w-9 h-9 rounded-lg flex items-center justify-center font-mono-num text-sm font-bold ${monogramCls}">AP</span>
              <div class="font-mono-num text-[11px] font-semibold tracking-wider ${accentText}">
                AEGISPAY · OFFICIAL ${totalSlides}-SLIDE MANUAL
              </div>
            </div>

            <h3 class="text-2xl sm:text-4xl font-bold tracking-tight leading-[1.12] text-balance ${titleText}">
              AegisPay Payment Gateway, ACID Ledger &amp; 3D Fraud Defense Suite
            </h3>

            <p class="text-xs sm:text-sm leading-relaxed ${subText}">
              ${escapeHtml(slide.subtitle)}
            </p>

            <div class="pt-3 border-t ${isIvory ? 'border-amber-600/50' : 'border-amber-400/50'} space-y-1">
              <div class="font-mono-num text-xs sm:text-sm font-bold tracking-wide ${goldText}">
                MADE BY ANKUR UPADHYAY
              </div>
              <div class="font-mono-num text-[11px] ${mutedText}">
                ${totalSlides}-Slide Interactive Presentation · Demo Login: ID 001 / Password 001
              </div>
            </div>
          </div>

          <div class="lg:col-span-6 h-full flex flex-col justify-center">
            ${this.renderVisualPane(slide, isIvory)}
          </div>
        </div>
        ${runningFooter}
      `;
      return;
    }

    // 2. EXECUTIVE CLOSING & CREDITS SLIDE (Slide ${totalSlides})
    if (layout === 'closing') {
      this.stageEl.className = `w-full lg:aspect-[16/9] min-h-[460px] flex flex-col justify-between ${canvasBg}`;
      this.stageEl.innerHTML = `
        <div class="h-1.5 w-full ${isIvory ? 'bg-amber-600' : 'bg-amber-400'}"></div>
        ${runningHeader}
        <div class="flex-1 px-6 sm:px-8 py-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div class="lg:col-span-6 flex flex-col justify-between gap-4">
            <div class="space-y-2">
              <div class="font-mono-num text-[10.5px] font-bold tracking-widest uppercase ${goldText}">
                Official Project Attribution · Closing Slide
              </div>
              <h3 class="text-2xl sm:text-4xl font-bold tracking-tight ${titleText}">
                Made by Ankur Upadhyay
              </h3>
              <div class="w-24 h-0.5 ${isIvory ? 'bg-amber-600' : 'bg-amber-400'}"></div>
              <p class="text-xs sm:text-sm leading-relaxed pt-1 ${subText}">
                ${escapeHtml(slide.subtitle)}
              </p>
            </div>
            ${this.renderNumberedInsights(slide, isIvory)}
          </div>

          <div class="lg:col-span-6">
            ${this.renderVisualPane(slide, isIvory)}
          </div>
        </div>
        ${runningFooter}
      `;
      return;
    }

    // 3. CHAPTER DIVIDER SLIDES (Slides 04, 07, 18, 25)
    if (layout === 'divider') {
      const chap = getChapterNumber(slide.section);
      this.stageEl.className = `w-full lg:aspect-[16/9] min-h-[460px] flex flex-col justify-between ${canvasBg}`;
      this.stageEl.innerHTML = `
        ${runningHeader}
        <div class="flex-1 px-5 sm:px-7 py-5 flex flex-col justify-between gap-4">
          <div class="flex items-start gap-4">
            <div class="w-14 h-14 sm:w-16 sm:h-16 rounded-xl flex items-center justify-center font-mono-num text-2xl sm:text-3xl font-bold shrink-0 ${monogramCls}">
              ${chap}
            </div>
            <div class="space-y-1 min-w-0">
              <div class="font-mono-num text-[10.5px] font-bold tracking-widest uppercase ${goldText}">
                Chapter ${chap} · ${escapeHtml(slide.section)}
              </div>
              <h3 class="text-xl sm:text-2xl font-bold tracking-tight leading-snug ${titleText}">
                ${escapeHtml(slide.title)}
              </h3>
              <p class="text-xs sm:text-sm leading-relaxed ${subText}">
                ${escapeHtml(slide.subtitle)}
              </p>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch flex-1">
            <div class="lg:col-span-6">
              ${this.renderNumberedInsights(slide, isIvory)}
            </div>
            <div class="lg:col-span-6">
              ${this.renderVisualPane(slide, isIvory)}
            </div>
          </div>
        </div>
        ${runningFooter}
      `;
      return;
    }

    // 4. STANDARD VISUAL SHOWCASE & ARCHITECTURE FLOWCHART SLIDES
    this.stageEl.className = `w-full lg:aspect-[16/9] min-h-[460px] flex flex-col justify-between ${canvasBg}`;
    this.stageEl.innerHTML = `
      ${runningHeader}
      <div class="flex-1 px-5 sm:px-7 py-5 flex flex-col justify-between gap-4">
        <div class="space-y-1">
          <h3 class="text-xl sm:text-2xl font-bold tracking-tight leading-snug ${titleText}">
            ${escapeHtml(slide.title)}
          </h3>
          <p class="text-xs sm:text-sm leading-relaxed max-w-4xl ${subText}">
            ${escapeHtml(slide.subtitle)}
          </p>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch flex-1">
          <div class="lg:col-span-6">
            ${this.renderNumberedInsights(slide, isIvory)}
          </div>
          <div class="lg:col-span-6">
            ${this.renderVisualPane(slide, isIvory)}
          </div>
        </div>
      </div>
      ${runningFooter}
    `;
  }

  private renderThumbnailGrid(): void {
    this.gridContainerEl.innerHTML = MANUAL_SLIDES.map((s, idx) => {
      const active = idx === this.currentIdx;
      const layout = getSlideLayoutKind(s);
      const badge =
        layout === 'cover'
          ? 'COVER'
          : layout === 'closing'
            ? 'CREDITS'
            : layout === 'divider'
              ? 'CHAPTER'
              : s.imageUrl
                ? 'EXHIBIT'
                : 'FLOW';
      return `
        <button type="button" data-thumb-idx="${idx}" class="text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
          active
            ? 'bg-cyan-500/15 border-cyan-400/70 text-white'
            : 'bg-[#080D17] hover:bg-slate-900 border-slate-800 text-slate-300'
        }">
          <div class="flex items-center justify-between font-mono-num text-[10px] ${active ? 'text-cyan-300' : 'text-slate-500'}">
            <span>SLIDE ${String(s.page).padStart(2, '0')}</span>
            <span>${badge}</span>
          </div>
          <div class="text-xs font-semibold mt-1 line-clamp-2 leading-snug">${escapeHtml(s.title)}</div>
        </button>`;
    }).join('');

    this.gridContainerEl.querySelectorAll<HTMLButtonElement>('[data-thumb-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.thumbIdx ?? '0');
        if (Number.isFinite(idx)) this.goTo(idx);
      });
    });
  }
}
