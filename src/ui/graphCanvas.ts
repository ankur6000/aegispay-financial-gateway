import Graph from 'graphology';
import {
  computeOllivierRicciGraph,
  type RicciEdgeMetric,
  type RicciSummary,
} from '../engine/frontierMath.ts';
import type { GraphEdgeData, GraphNodeData } from '../engine/types.ts';
import {
  computeLinkDistance,
  computeMicroNodeRadius,
  computeNeighborhoodHops,
  computeQuadraticControlPoint,
  createInitialSimNodes,
  DEFAULT_FORCE_CONFIG,
  evalQuadraticBezier,
  type LayoutBounds,
  runForceSimulation,
  shouldRenderNodeLabel,
  type SimLink,
  type SimNode,
} from './graphPhysics.ts';

const KIND_COLOR: Record<GraphNodeData['kind'], string> = {
  CARDHOLDER: '#00F0FF',
  MERCHANT: '#10B981',
  DEVICE: '#8B5CF6',
  IP_SUBNET: '#F59E0B',
};

const SCC_CRIMSON = '#EF4444';

export interface GraphSelectionEvent {
  node: GraphNodeData;
  neighbors: GraphNodeData[];
  incidentEdges: GraphEdgeData[];
}

interface RenderNode extends SimNode {
  data: GraphNodeData;
  alpha: number;
  targetAlpha: number;
}

interface RenderEdge {
  data: GraphEdgeData;
  parallelIndex: number;
  parallelCount: number;
  alpha: number;
  targetAlpha: number;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class TransactionTopologyGraph {
  private container: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private tooltipEl: HTMLElement;
  private zoomBadgeEl: HTMLElement;

  private graph = new Graph({ multi: true, type: 'directed' });
  private worker: Worker | null = null;
  private rawNodes = new Map<string, GraphNodeData>();
  private rawEdges: GraphEdgeData[] = [];
  private renderNodes = new Map<string, RenderNode>();
  private renderEdges: RenderEdge[] = [];
  private adjacency = new Map<string, Set<string>>();

  private selectedNodeId: string | null = null;
  private hoveredNodeId: string | null = null;
  private filterRingOnly = false;
  private filterCommunity: number | null = null;
  private ricciLensEnabled = false;
  private ricciSummary: RicciSummary | null = null;
  private highlightedPath = new Set<string>();
  private highlightedEdgePairs = new Set<string>();
  private onSelectCallback?: (ev: GraphSelectionEvent | null) => void;

  // Camera state (world coordinates are canvas CSS pixels centered at 1x)
  private zoom = 1.0;
  private panX = 0;
  private panY = 0;
  private width = 900;
  private height = 720;
  private dpr = 1;

  // Pointer & dragging state
  private isDraggingPan = false;
  private draggedNodeId: string | null = null;
  private pointerDownPos = { x: 0, y: 0 };
  private lastPointerPos = { x: 0, y: 0 };
  private didDragMove = false;
  private lastCursorCss = { x: 0, y: 0 };

  // Animation loop & cached glow sprites
  private rafId: number | null = null;
  private lastFrameMs = performance.now();
  private disposed = false;
  private nodeSpriteCache = new Map<string, { canvas: HTMLCanvasElement; cssSize: number }>();

  constructor(
    container: HTMLElement,
    onSelect?: (ev: GraphSelectionEvent | null) => void,
  ) {
    this.container = container;
    this.onSelectCallback = onSelect;
    this.container.style.position = 'relative';
    this.container.style.overflow = 'hidden';

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'block w-full h-full cursor-grab active:cursor-grabbing';
    this.canvas.setAttribute('data-testid', 'topology-canvas');
    this.canvas.setAttribute('data-ricci-lens', 'false');
    this.container.appendChild(this.canvas);

    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context for topology graph');
    }
    this.ctx = ctx;

    this.tooltipEl = document.createElement('div');
    this.tooltipEl.setAttribute('data-testid', 'graph-hover-tooltip');
    this.tooltipEl.className =
      'hidden pointer-events-none absolute z-30 w-64 rounded-xl p-3 text-xs shadow-2xl transition-opacity duration-150';
    this.tooltipEl.style.background = 'rgba(13, 18, 28, 0.88)';
    this.tooltipEl.style.backdropFilter = 'blur(16px)';
    this.tooltipEl.style.border = '1px solid rgba(0, 240, 255, 0.3)';
    this.container.appendChild(this.tooltipEl);

    this.zoomBadgeEl = document.createElement('div');
    this.zoomBadgeEl.setAttribute('data-testid', 'graph-zoom-indicator');
    this.zoomBadgeEl.className =
      'pointer-events-none absolute bottom-3 right-3 z-20 px-2.5 py-1 rounded-lg font-mono-num text-[10.5px] text-slate-300';
    this.zoomBadgeEl.style.background = 'rgba(5, 7, 11, 0.82)';
    this.zoomBadgeEl.style.border = '1px solid rgba(255, 255, 255, 0.12)';
    this.zoomBadgeEl.textContent = '1.00x • LoD: SCC+Focus';
    this.container.appendChild(this.zoomBadgeEl);

    this.resize();
    this.bindInteractions();
    this.startLoop();
  }

  private getBounds(): LayoutBounds {
    return {
      width: Math.max(480, this.width),
      height: Math.max(360, this.height),
      topSafeZone: DEFAULT_FORCE_CONFIG.topSafeZone,
      sidePadding: DEFAULT_FORCE_CONFIG.sidePadding,
      bottomPadding: DEFAULT_FORCE_CONFIG.bottomPadding,
    };
  }

  private bindInteractions(): void {
    this.canvas.addEventListener('pointerdown', (ev) => {
      const rect = this.canvas.getBoundingClientRect();
      const sx = ev.clientX - rect.left;
      const sy = ev.clientY - rect.top;
      this.pointerDownPos = { x: sx, y: sy };
      this.lastPointerPos = { x: sx, y: sy };
      this.didDragMove = false;

      const hit = this.hitTestNode(sx, sy);
      if (hit) {
        this.draggedNodeId = hit.id;
        this.canvas.style.cursor = 'grabbing';
      } else {
        this.isDraggingPan = true;
        this.canvas.style.cursor = 'grabbing';
      }
      this.canvas.setPointerCapture(ev.pointerId);
    });

    this.canvas.addEventListener('pointermove', (ev) => {
      const rect = this.canvas.getBoundingClientRect();
      const sx = ev.clientX - rect.left;
      const sy = ev.clientY - rect.top;
      this.lastCursorCss = { x: sx, y: sy };

      if (this.draggedNodeId) {
        const dx = sx - this.lastPointerPos.x;
        const dy = sy - this.lastPointerPos.y;
        if (Math.hypot(sx - this.pointerDownPos.x, sy - this.pointerDownPos.y) > 4) {
          this.didDragMove = true;
        }
        const rn = this.renderNodes.get(this.draggedNodeId);
        if (rn) {
          const bounds = this.getBounds();
          rn.x = Math.max(
            bounds.sidePadding + rn.radius,
            Math.min(bounds.width - bounds.sidePadding - rn.radius, rn.x + dx / this.zoom),
          );
          rn.y = Math.max(
            bounds.topSafeZone + rn.radius,
            Math.min(bounds.height - bounds.bottomPadding - rn.radius, rn.y + dy / this.zoom),
          );
          this.updateTooltip(rn, sx, sy);
        }
        this.lastPointerPos = { x: sx, y: sy };
        return;
      }

      if (this.isDraggingPan) {
        const dx = sx - this.lastPointerPos.x;
        const dy = sy - this.lastPointerPos.y;
        if (Math.hypot(sx - this.pointerDownPos.x, sy - this.pointerDownPos.y) > 4) {
          this.didDragMove = true;
        }
        this.panX += dx;
        this.panY += dy;
        this.lastPointerPos = { x: sx, y: sy };
        this.hideTooltip();
        return;
      }

      const hit = this.hitTestNode(sx, sy);
      const nextHovered = hit?.id ?? null;
      if (nextHovered !== this.hoveredNodeId) {
        this.hoveredNodeId = nextHovered;
        this.canvas.setAttribute('data-hovered-node', nextHovered ?? '');
        this.canvas.style.cursor = hit ? 'pointer' : 'grab';
      }
      if (hit) {
        this.updateTooltip(hit, sx, sy);
      } else {
        this.hideTooltip();
      }
    });

    const releasePointer = (ev: PointerEvent) => {
      if (this.canvas.hasPointerCapture(ev.pointerId)) {
        this.canvas.releasePointerCapture(ev.pointerId);
      }
      const wasNodeClick = !this.didDragMove;
      const rect = this.canvas.getBoundingClientRect();
      const sx = ev.clientX - rect.left;
      const sy = ev.clientY - rect.top;

      this.draggedNodeId = null;
      this.isDraggingPan = false;
      this.canvas.style.cursor = this.hoveredNodeId ? 'pointer' : 'grab';

      if (wasNodeClick) {
        const hit = this.hitTestNode(sx, sy);
        this.selectNode(hit?.id ?? null);
      }
    };

    this.canvas.addEventListener('pointerup', releasePointer);
    this.canvas.addEventListener('pointercancel', releasePointer);
    this.canvas.addEventListener('pointerleave', () => {
      if (!this.draggedNodeId && !this.isDraggingPan) {
        this.hoveredNodeId = null;
        this.canvas.setAttribute('data-hovered-node', '');
        this.hideTooltip();
      }
    });

    this.canvas.addEventListener(
      'wheel',
      (ev) => {
        ev.preventDefault();
        const rect = this.canvas.getBoundingClientRect();
        const sx = ev.clientX - rect.left;
        const sy = ev.clientY - rect.top;

        const worldBeforeX = (sx - this.panX) / this.zoom;
        const worldBeforeY = (sy - this.panY) / this.zoom;

        const factor = ev.deltaY < 0 ? 1.14 : 0.88;
        this.zoom = Math.max(0.45, Math.min(4.5, this.zoom * factor));

        this.panX = sx - worldBeforeX * this.zoom;
        this.panY = sy - worldBeforeY * this.zoom;

        this.syncZoomIndicator();
        if (this.hoveredNodeId) {
          const rn = this.renderNodes.get(this.hoveredNodeId);
          if (rn) this.updateTooltip(rn, this.lastCursorCss.x, this.lastCursorCss.y);
        }
      },
      { passive: false },
    );
  }

  private syncZoomIndicator(): void {
    this.canvas.setAttribute('data-zoom', this.zoom.toFixed(2));
    const lodText = this.zoom > 1.8 ? 'LoD: All Labels (>1.8x)' : 'LoD: SCC+Focus';
    this.zoomBadgeEl.textContent = `${this.zoom.toFixed(2)}x • ${lodText}`;
  }

  private worldToScreen(wx: number, wy: number): { x: number; y: number } {
    return {
      x: wx * this.zoom + this.panX,
      y: wy * this.zoom + this.panY,
    };
  }

  private hitTestNode(sx: number, sy: number): RenderNode | null {
    let best: RenderNode | null = null;
    let bestDist = Infinity;

    for (const rn of this.renderNodes.values()) {
      if (!this.isNodeVisible(rn)) continue;
      const pos = this.worldToScreen(rn.x, rn.y);
      const hitRadius = Math.max(11, rn.radius * Math.pow(this.zoom, 0.35) + 6);
      const dist = Math.hypot(sx - pos.x, sy - pos.y);
      if (dist <= hitRadius && dist < bestDist) {
        best = rn;
        bestDist = dist;
      }
    }
    return best;
  }

  private isNodeVisible(rn: RenderNode): boolean {
    if (this.filterRingOnly && !rn.inFraudRing) return false;
    return true;
  }

  private updateTooltip(rn: RenderNode, sx: number, sy: number): void {
    const n = rn.data;
    const riskScore = Math.min(1, Math.max(0, n.propagatedRisk || n.baseRisk));
    const riskColor =
      riskScore >= 0.72
        ? 'text-rose-400'
        : riskScore >= 0.45
          ? 'text-amber-300'
          : 'text-emerald-400';
    const ringColor = n.inFraudRing ? '#EF4444' : KIND_COLOR[n.kind];
    const nodeKappa = this.ricciSummary?.nodeMinCurvature.get(n.id);
    const kappaBadge =
      nodeKappa !== undefined
        ? `<div class="mt-1.5 flex items-center justify-between font-mono-num text-[10px]">
            <span class="text-slate-400">RICCI κ(min)</span>
            <span class="${nodeKappa < -0.15 ? 'text-violet-300 font-bold' : 'text-emerald-300'}">${nodeKappa >= 0 ? '+' : ''}${nodeKappa.toFixed(2)} ${nodeKappa < -0.15 ? '(BOTTLENECK)' : '(CLUSTER)'}</span>
          </div>`
        : '';

    this.tooltipEl.innerHTML = `
      <div class="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-700/70">
        <div class="flex items-center gap-1.5 min-w-0">
          <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${ringColor};box-shadow:0 0 8px ${ringColor}"></span>
          <span class="font-mono-num font-bold text-slate-100 truncate">${escapeHtml(n.id)}</span>
        </div>
        <span class="px-1.5 py-0.5 rounded font-mono-num text-[9.5px] bg-slate-900/90 border border-slate-700 text-slate-300 shrink-0">${escapeHtml(n.kind)}</span>
      </div>
      <div class="text-[11px] text-slate-300 mt-1.5 truncate">${escapeHtml(n.label)}</div>
      <div class="grid grid-cols-2 gap-1.5 mt-2 font-mono-num text-[10.5px]">
        <div class="bg-slate-950/80 border border-slate-800 rounded px-2 py-1">
          <div class="text-[9px] text-slate-500">RISK SCORE</div>
          <div class="font-semibold ${riskColor}">${riskScore.toFixed(2)}</div>
        </div>
        <div class="bg-slate-950/80 border border-slate-800 rounded px-2 py-1">
          <div class="text-[9px] text-slate-500">24H VELOCITY</div>
          <div class="text-cyan-300 font-semibold">${n.txCount} tx • ₹${Math.round(n.volumeUsd).toLocaleString('en-IN')}</div>
        </div>
      </div>
      <div class="mt-2 flex items-center justify-between font-mono-num text-[10px]">
        <span class="text-slate-400">SCC RING</span>
        <span class="px-1.5 py-0.5 rounded border ${
          n.inFraudRing
            ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
            : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
        }">${n.inFraudRing ? `ACTIVE RING #${n.sccId ?? 1}` : 'CLEAN / NONE'}</span>
      </div>
      ${kappaBadge}
    `;

    this.tooltipEl.classList.remove('hidden');

    const tipW = 264;
    const tipH = 148;
    const left = sx + 16 + tipW > this.width ? Math.max(12, sx - tipW - 14) : sx + 16;
    const top =
      sy + 16 + tipH > this.height
        ? Math.max(DEFAULT_FORCE_CONFIG.topSafeZone, sy - tipH - 12)
        : Math.max(DEFAULT_FORCE_CONFIG.topSafeZone, sy + 16);

    this.tooltipEl.style.left = `${Math.round(left)}px`;
    this.tooltipEl.style.top = `${Math.round(top)}px`;
  }

  private hideTooltip(): void {
    this.tooltipEl.classList.add('hidden');
  }

  updateData(nodes: GraphNodeData[], edges: GraphEdgeData[]): void {
    const prevCoords = new Map<string, { x: number; y: number; alpha: number }>();
    for (const [id, rn] of this.renderNodes) {
      prevCoords.set(id, { x: rn.x, y: rn.y, alpha: rn.alpha });
    }

    this.graph.clear();
    this.rawNodes.clear();
    this.rawEdges = edges;
    this.adjacency.clear();

    const bounds = this.getBounds();
    const initialSim = createInitialSimNodes(nodes, bounds);
    const simById = new Map<string, SimNode>();
    for (const s of initialSim) simById.set(s.id, s);

    this.renderNodes.clear();
    for (const n of nodes) {
      this.rawNodes.set(n.id, n);
      this.adjacency.set(n.id, new Set());
      const prev = prevCoords.get(n.id);
      const sim = simById.get(n.id)!;
      const x = prev?.x ?? sim.x;
      const y = prev?.y ?? sim.y;
      const radius = computeMicroNodeRadius(n.volumeUsd);

      this.graph.addNode(n.id, {
        label: n.label,
        x,
        y,
        size: radius,
        kind: n.kind,
        inFraudRing: n.inFraudRing,
      });

      this.renderNodes.set(n.id, {
        ...sim,
        x,
        y,
        radius,
        data: n,
        alpha: prev?.alpha ?? 1,
        targetAlpha: 1,
      });
    }

    // Group parallel/reciprocal edges between same undirected pair for clean Bezier curving
    const pairBuckets = new Map<string, GraphEdgeData[]>();
    const validEdges: GraphEdgeData[] = [];
    for (const e of edges) {
      if (!this.graph.hasNode(e.source) || !this.graph.hasNode(e.target)) continue;
      if (this.graph.hasEdge(e.id)) continue;
      validEdges.push(e);
      this.graph.addEdgeWithKey(e.id, e.source, e.target, {
        inFraudRing: e.inFraudRing,
        weight: Math.max(1, e.txCount),
      });
      this.adjacency.get(e.source)?.add(e.target);
      this.adjacency.get(e.target)?.add(e.source);

      const pairKey =
        e.source < e.target ? `${e.source}::${e.target}` : `${e.target}::${e.source}`;
      const list = pairBuckets.get(pairKey) ?? [];
      list.push(e);
      pairBuckets.set(pairKey, list);
    }

    this.renderEdges = validEdges.map((e) => {
      const pairKey =
        e.source < e.target ? `${e.source}::${e.target}` : `${e.target}::${e.source}`;
      const bucket = pairBuckets.get(pairKey) ?? [e];
      const idx = bucket.indexOf(e);
      return {
        data: e,
        parallelIndex: idx >= 0 ? idx : 0,
        parallelCount: bucket.length,
        alpha: 1,
        targetAlpha: 1,
      };
    });

    this.ricciSummary = computeOllivierRicciGraph(nodes, validEdges);

    this.canvas.setAttribute('data-node-count', String(this.renderNodes.size));
    const sccCount = nodes.filter((n) => n.inFraudRing).length;
    this.canvas.setAttribute('data-scc-nodes', String(sccCount));
    this.canvas.setAttribute('data-ricci-bottlenecks', String(this.ricciSummary.bottleneckCount));

    if (prevCoords.size === 0) {
      const simNodes = [...this.renderNodes.values()];
      const simLinks: SimLink[] = validEdges.map((e) => ({
        source: e.source,
        target: e.target,
        distance: computeLinkDistance(e),
        strength: e.inFraudRing ? 0.11 : 0.065,
        inFraudRing: e.inFraudRing,
      }));
      // Instant synchronous pre-warm so initial render is well-spaced inside safe-zone
      runForceSimulation(simNodes, simLinks, bounds, 95, 0.9);
      // Refine smoothly in Web Worker without blocking main thread
      this.runWorkerLayout(simNodes, simLinks, bounds, 160);
    }
  }

  private runWorkerLayout(
    simNodes: SimNode[],
    links: SimLink[],
    bounds: LayoutBounds,
    iterations = 160,
  ): void {
    try {
      this.worker?.terminate();
      this.worker = new Worker(new URL('./fa2Worker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.onmessage = (ev: MessageEvent<Record<string, { x: number; y: number }>>) => {
        const coords = ev.data;
        for (const [id, pos] of Object.entries(coords)) {
          const rn = this.renderNodes.get(id);
          if (rn && this.draggedNodeId !== id) {
            rn.x = pos.x;
            rn.y = pos.y;
            if (this.graph.hasNode(id)) {
              this.graph.setNodeAttribute(id, 'x', pos.x);
              this.graph.setNodeAttribute(id, 'y', pos.y);
            }
          }
        }
      };
      this.worker.postMessage({
        nodes: simNodes.map((n) => ({
          id: n.id,
          x: n.x,
          y: n.y,
          vx: n.vx,
          vy: n.vy,
          radius: n.radius,
          inFraudRing: n.inFraudRing,
          kind: n.kind,
        })),
        links,
        bounds,
        iterations,
      });
    } catch {
      runForceSimulation(simNodes, links, bounds, 80, 0.7);
    }
  }

  selectNode(nodeId: string | null): void {
    this.selectedNodeId = nodeId;
    this.canvas.setAttribute('data-selected-node', nodeId ?? '');
    if (!nodeId) {
      this.onSelectCallback?.(null);
      return;
    }
    const node = this.rawNodes.get(nodeId);
    if (!node) {
      this.onSelectCallback?.(null);
      return;
    }
    const neighborIds = this.graph.hasNode(nodeId) ? this.graph.neighbors(nodeId) : [];
    const neighbors = neighborIds
      .map((id) => this.rawNodes.get(id))
      .filter((n): n is GraphNodeData => Boolean(n));
    const incidentEdges = this.rawEdges.filter(
      (e) => e.source === nodeId || e.target === nodeId,
    );
    this.onSelectCallback?.({ node, neighbors, incidentEdges });
  }

  setRingOnlyFilter(enabled: boolean): void {
    this.filterRingOnly = enabled;
    this.canvas.setAttribute('data-filter-ring', enabled ? 'true' : 'false');
  }

  setRicciLens(enabled: boolean): void {
    this.ricciLensEnabled = enabled;
    this.canvas.setAttribute('data-ricci-lens', enabled ? 'true' : 'false');
  }

  isRicciLensEnabled(): boolean {
    return this.ricciLensEnabled;
  }

  getRicciSummary(): RicciSummary | null {
    return this.ricciSummary;
  }

  setCommunityFilter(communityId: number | null): void {
    this.filterCommunity = communityId;
  }

  setHighlightedPath(path: string[]): void {
    this.highlightedPath = new Set(path);
    this.highlightedEdgePairs.clear();
    for (let i = 0; i < path.length - 1; i++) {
      this.highlightedEdgePairs.add(`${path[i]}->${path[i + 1]}`);
      this.highlightedEdgePairs.add(`${path[i + 1]}->${path[i]}`);
    }
  }

  resetCamera(): void {
    this.selectedNodeId = null;
    this.hoveredNodeId = null;
    this.filterRingOnly = false;
    this.filterCommunity = null;
    this.highlightedPath.clear();
    this.highlightedEdgePairs.clear();
    this.zoom = 1.0;
    this.panX = 0;
    this.panY = 0;
    this.syncZoomIndicator();
    this.hideTooltip();
    this.canvas.setAttribute('data-selected-node', '');
    this.canvas.setAttribute('data-filter-ring', 'false');
    this.onSelectCallback?.(null);
  }

  resize(): void {
    const rect = this.container.getBoundingClientRect();
    const w = Math.floor(rect.width);
    const h = Math.floor(rect.height);
    if (w <= 0 || h <= 0) return;

    const prevW = this.width;
    const prevH = this.height;
    this.width = w;
    this.height = h;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);

    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;

    // Re-fit existing node positions proportionally inside updated safe-zone bounds
    if (this.renderNodes.size > 0 && (Math.abs(prevW - w) > 24 || Math.abs(prevH - h) > 24)) {
      const bounds = this.getBounds();
      for (const rn of this.renderNodes.values()) {
        const nx = (rn.x / Math.max(1, prevW)) * w;
        const ny = (rn.y / Math.max(1, prevH)) * h;
        rn.x = Math.max(bounds.sidePadding + rn.radius, Math.min(w - bounds.sidePadding - rn.radius, nx));
        rn.y = Math.max(bounds.topSafeZone + rn.radius, Math.min(h - bounds.bottomPadding - rn.radius, ny));
      }
    }
  }

  private startLoop(): void {
    const tick = (nowMs: number) => {
      if (this.disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
      this.lastFrameMs = nowMs;

      if (this.container.offsetParent !== null && this.width > 0 && this.height > 0) {
        this.renderFrame(nowMs / 1000, dt);
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private renderFrame(timeSec: number, dt: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Deep obsidian background
    ctx.fillStyle = '#05070B';
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle tactical cyber grid
    this.drawBackgroundGrid(ctx);

    // Determine spotlight focus (hover takes priority over selection)
    const focusId = this.hoveredNodeId ?? this.selectedNodeId;
    const { hop1, hop2 } = computeNeighborhoodHops(this.adjacency, focusId);
    const hasSpotlight = Boolean(focusId) || this.highlightedPath.size > 0 || this.filterCommunity !== null;

    // Smoothly interpolate node opacities (1.0 for spotlighted 1-hop/2-hop, 0.12 for dimmed)
    const lerpRate = Math.min(1, dt * 11);
    for (const rn of this.renderNodes.values()) {
      if (!this.isNodeVisible(rn)) continue;
      let target = 1.0;
      if (this.highlightedPath.size > 0) {
        target = this.highlightedPath.has(rn.id) ? 1.0 : 0.12;
      } else if (focusId) {
        target = rn.id === focusId || hop1.has(rn.id) || hop2.has(rn.id) ? 1.0 : 0.12;
      } else if (this.filterCommunity !== null) {
        target = rn.data.communityId === this.filterCommunity ? 1.0 : 0.12;
      }
      rn.targetAlpha = target;
      rn.alpha += (target - rn.alpha) * lerpRate;
    }

    // 1. Draw Curved Directed Edges & Flowing Particles
    for (const re of this.renderEdges) {
      const src = this.renderNodes.get(re.data.source);
      const dst = this.renderNodes.get(re.data.target);
      if (!src || !dst) continue;
      if (this.filterRingOnly && !re.data.inFraudRing) continue;
      if (!this.isNodeVisible(src) || !this.isNodeVisible(dst)) continue;

      const onPath =
        this.highlightedPath.size > 0 &&
        this.highlightedEdgePairs.has(`${re.data.source}->${re.data.target}`);

      let targetEdgeAlpha = 1.0;
      if (this.highlightedPath.size > 0) {
        targetEdgeAlpha = onPath ? 1.0 : 0.12;
      } else if (focusId) {
        const srcActive = src.id === focusId || hop1.has(src.id);
        const dstActive = dst.id === focusId || hop1.has(dst.id);
        const touchHop2 =
          (hop1.has(src.id) && hop2.has(dst.id)) || (hop2.has(src.id) && hop1.has(dst.id));
        targetEdgeAlpha = (srcActive && (dstActive || hop2.has(dst.id))) || touchHop2 ? 1.0 : 0.12;
      } else if (this.filterCommunity !== null) {
        targetEdgeAlpha =
          src.data.communityId === this.filterCommunity &&
          dst.data.communityId === this.filterCommunity
            ? 1.0
            : 0.12;
      }

      re.targetAlpha = targetEdgeAlpha;
      re.alpha += (targetEdgeAlpha - re.alpha) * lerpRate;

      const p1 = this.worldToScreen(src.x, src.y);
      const p2 = this.worldToScreen(dst.x, dst.y);
      const cp = computeQuadraticControlPoint(
        p1.x,
        p1.y,
        p2.x,
        p2.y,
        re.parallelIndex,
        re.parallelCount,
      );

      const ricciMetric = this.ricciSummary?.edges.get(re.data.id);
      if (this.ricciLensEnabled && ricciMetric?.isBottleneck) {
        this.drawRicciBottleneckEdge(ctx, re, ricciMetric, p1.x, p1.y, p2.x, p2.y, dst, timeSec);
      } else {
        this.drawDirectedEdge(
          ctx,
          re,
          p1.x,
          p1.y,
          cp.cx,
          cp.cy,
          p2.x,
          p2.y,
          dst,
          onPath,
          hasSpotlight,
          timeSec,
          ricciMetric,
        );
      }
    }

    // 2. Draw Pulsing Concentric Radar Rings on active SCC Ring nodes (+ Ricci Gravity Field Rings)
    for (const rn of this.renderNodes.values()) {
      if (!this.isNodeVisible(rn)) continue;
      const sp = this.worldToScreen(rn.x, rn.y);
      const sr = rn.radius * Math.pow(this.zoom, 0.35);
      if (this.ricciLensEnabled) {
        const minK = this.ricciSummary?.nodeMinCurvature.get(rn.id) ?? 0;
        if (minK < -0.15) {
          this.drawRicciGravitationalRings(ctx, sp.x, sp.y, sr, rn.alpha, timeSec, minK);
        }
      }
      if (rn.inFraudRing) {
        this.drawSccRadarPulse(ctx, sp.x, sp.y, sr, rn.alpha, timeSec, rn.data.communityId);
      }
    }

    // 3. Draw Crisp Micro-Nodes (#05070B core, 1.8px colored ring, shadowBlur = 12 via cached sprite)
    for (const rn of this.renderNodes.values()) {
      if (!this.isNodeVisible(rn)) continue;
      const sp = this.worldToScreen(rn.x, rn.y);
      const sr = rn.radius * Math.pow(this.zoom, 0.35);
      const color = this.highlightedPath.has(rn.id)
        ? '#00F0FF'
        : rn.inFraudRing
          ? SCC_CRIMSON
          : KIND_COLOR[rn.kind];

      const isSelected = rn.id === this.selectedNodeId;
      const isHovered = rn.id === this.hoveredNodeId;
      const blur = isHovered || isSelected ? 16 : 12;
      const lineWidth = isHovered || isSelected ? 2.4 : 1.8;
      const sprite = this.getNodeSprite(color, sr, lineWidth, blur);

      ctx.save();
      ctx.globalAlpha = rn.alpha;
      const half = sprite.cssSize * 0.5;
      ctx.drawImage(sprite.canvas, sp.x - half, sp.y - half, sprite.cssSize, sprite.cssSize);

      // Extra outer selection / hover bracket halo
      if (isSelected || isHovered || this.highlightedPath.has(rn.id)) {
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sr + 4.5, 0, Math.PI * 2);
        ctx.lineWidth = 1.1;
        ctx.strokeStyle = isSelected ? '#FFFFFF' : color;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. Draw Zoom-Adaptive LoD Pill Labels (12px below node)
    const placedLabelRects: Array<{ x: number; y: number; w: number; h: number }> = [];
    const labelCandidates: Array<{ rn: RenderNode; priority: number; isHop1: boolean }> = [];

    for (const rn of this.renderNodes.values()) {
      if (!this.isNodeVisible(rn) || rn.alpha < 0.25) continue;
      const isHovered = rn.id === this.hoveredNodeId;
      const isSelected = rn.id === this.selectedNodeId;
      const isHop1 = Boolean(focusId && hop1.has(rn.id));
      const isPath = this.highlightedPath.has(rn.id);

      const show = shouldRenderNodeLabel({
        inFraudRing: rn.inFraudRing,
        isHovered,
        isSelected,
        isHop1Neighbor: isHop1,
        isPathHighlighted: isPath,
        zoom: this.zoom,
      });
      if (!show) continue;

      const priority = isHovered ? 5 : isSelected ? 4 : isPath ? 3 : rn.inFraudRing ? 2 : isHop1 ? 1 : 0;
      labelCandidates.push({ rn, priority, isHop1 });
    }

    labelCandidates.sort((a, b) => b.priority - a.priority);

    for (const { rn, priority } of labelCandidates) {
      const sp = this.worldToScreen(rn.x, rn.y);
      const sr = rn.radius * Math.pow(this.zoom, 0.35);
      this.drawPillLabel(ctx, rn, sp.x, sp.y, sr, priority >= 2, placedLabelRects);
    }

    ctx.restore();
  }

  private getNodeSprite(
    color: string,
    radius: number,
    lineWidth: number,
    shadowBlur: number,
  ): { canvas: HTMLCanvasElement; cssSize: number } {
    const qR = Math.round(radius * 2) / 2;
    const key = `${color}|${qR}|${lineWidth}|${shadowBlur}|${this.dpr}`;
    const existing = this.nodeSpriteCache.get(key);
    if (existing) return existing;

    if (this.nodeSpriteCache.size > 240) {
      this.nodeSpriteCache.clear();
    }

    const cssSize = Math.ceil((qR + lineWidth + shadowBlur + 4) * 2);
    const off = document.createElement('canvas');
    off.width = Math.ceil(cssSize * this.dpr);
    off.height = Math.ceil(cssSize * this.dpr);
    const octx = off.getContext('2d')!;
    octx.scale(this.dpr, this.dpr);

    const center = cssSize * 0.5;
    octx.shadowColor = color;
    octx.shadowBlur = shadowBlur;

    octx.beginPath();
    octx.arc(center, center, qR, 0, Math.PI * 2);
    octx.fillStyle = '#05070B';
    octx.fill();

    octx.lineWidth = lineWidth;
    octx.strokeStyle = color;
    octx.stroke();

    const entry = { canvas: off, cssSize };
    this.nodeSpriteCache.set(key, entry);
    return entry;
  }

  private drawBackgroundGrid(ctx: CanvasRenderingContext2D): void {
    const step = 48 * this.zoom;
    if (step < 14) return;
    const offsetX = ((this.panX % step) + step) % step;
    const offsetY = ((this.panY % step) + step) % step;

    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.035)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = offsetX; x < this.width; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
    }
    for (let y = offsetY; y < this.height; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawDirectedEdge(
    ctx: CanvasRenderingContext2D,
    re: RenderEdge,
    x1: number,
    y1: number,
    cx: number,
    cy: number,
    x2: number,
    y2: number,
    dst: RenderNode,
    onPath: boolean,
    hasSpotlight: boolean,
    timeSec: number,
    ricciMetric?: RicciEdgeMetric,
  ): void {
    const isRing = re.data.inFraudRing;
    const dstScreenR = dst.radius * Math.pow(this.zoom, 0.35);
    const positiveCluster = Boolean(this.ricciLensEnabled && ricciMetric && ricciMetric.curvature >= 0.15);

    ctx.save();
    if (onPath) {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#00F0FF';
      ctx.lineWidth = 2.4;
      ctx.shadowColor = '#00F0FF';
      ctx.shadowBlur = 10;
      ctx.setLineDash([7, 5]);
      ctx.lineDashOffset = -timeSec * 40;
    } else if (isRing) {
      ctx.globalAlpha = re.alpha;
      ctx.strokeStyle = SCC_CRIMSON;
      ctx.lineWidth = 2.0;
      ctx.shadowColor = SCC_CRIMSON;
      ctx.shadowBlur = 10;
      ctx.setLineDash([7, 5]);
      ctx.lineDashOffset = -timeSec * 36;
    } else if (positiveCluster) {
      ctx.globalAlpha = Math.max(0.38, re.alpha * 0.72);
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.55)';
      ctx.lineWidth = 1.25;
    } else {
      ctx.globalAlpha = re.alpha;
      // Normal edges: thin 0.8px subtle quadratic Bezier curves
      const spotlightBoost = hasSpotlight && re.alpha > 0.65;
      ctx.strokeStyle = spotlightBoost
        ? 'rgba(0, 240, 255, 0.42)'
        : 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = spotlightBoost ? 1.15 : 0.8;
    }

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(cx, cy, x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Directional arrowhead positioned just outside destination node radius
    const approxLen = Math.max(24, Math.hypot(x2 - x1, y2 - y1));
    const tipT = Math.max(0.55, Math.min(0.96, 1 - (dstScreenR + 3.5) / approxLen));
    const tip = evalQuadraticBezier(x1, y1, cx, cy, x2, y2, tipT);
    const arrowLen = isRing || onPath ? 6.5 : 4.6;
    const arrowWidth = isRing || onPath ? 3.2 : 2.2;
    const angle = Math.atan2(tip.ty, tip.tx);

    ctx.shadowBlur = 0;
    ctx.fillStyle = onPath
      ? '#00F0FF'
      : isRing
        ? SCC_CRIMSON
        : hasSpotlight && re.alpha > 0.65
          ? 'rgba(0, 240, 255, 0.65)'
          : 'rgba(148, 163, 184, 0.34)';
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(
      tip.x - arrowLen * Math.cos(angle) + arrowWidth * Math.sin(angle),
      tip.y - arrowLen * Math.sin(angle) - arrowWidth * Math.cos(angle),
    );
    ctx.lineTo(
      tip.x - arrowLen * Math.cos(angle) - arrowWidth * Math.sin(angle),
      tip.y - arrowLen * Math.sin(angle) + arrowWidth * Math.cos(angle),
    );
    ctx.closePath();
    ctx.fill();

    // Glowing light particles traveling along SCC Ring (or highlighted path) edges
    if ((isRing || onPath) && re.alpha > 0.25) {
      const particleColor = onPath ? '#A5F3FC' : '#FECACA';
      const glowColor = onPath ? '#00F0FF' : SCC_CRIMSON;
      const particleCount = 2;
      for (let p = 0; p < particleCount; p++) {
        const phase = (timeSec * 0.58 + p / particleCount + (re.parallelIndex * 0.19)) % 1;
        const pt = evalQuadraticBezier(x1, y1, cx, cy, x2, y2, phase);
        ctx.shadowColor = glowColor;
        ctx.shadowBlur = 10;
        ctx.fillStyle = particleColor;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private drawRicciBottleneckEdge(
    ctx: CanvasRenderingContext2D,
    re: RenderEdge,
    metric: RicciEdgeMetric,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    dst: RenderNode,
    timeSec: number,
  ): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.max(24, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    const severity = Math.min(1, Math.abs(metric.curvature));
    const pinchAmp = (9 + severity * 14) * (0.75 + 0.25 * Math.sin(timeSec * 5.2 + re.parallelIndex));

    const samplePoint = (t: number) => {
      const bx = x1 + dx * t;
      const by = y1 + dy * t;
      const pinchWave = Math.sin(Math.PI * t) * Math.sin(t * Math.PI * 3.0 - timeSec * 5.4);
      const offset = pinchWave * pinchAmp * (re.parallelIndex % 2 === 0 ? 1 : -1);
      return {
        x: bx + nx * offset,
        y: by + ny * offset,
      };
    };

    ctx.save();
    ctx.globalAlpha = Math.max(0.45, re.alpha);
    const grad = ctx.createLinearGradient(x1, y1, x2, y2);
    grad.addColorStop(0, '#7C3AED');
    grad.addColorStop(0.5, '#EC4899');
    grad.addColorStop(1, '#EF4444');

    const segments = 16;
    const pts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= segments; i++) {
      pts.push(samplePoint(i / segments));
    }

    // Outer translucent glow pass (fast 60fps substitute for shadowBlur)
    ctx.strokeStyle = 'rgba(124, 58, 237, 0.28)';
    ctx.lineWidth = (2.0 + severity * 1.3) * 2.6;
    ctx.beginPath();
    pts.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();

    // Inner razor gradient pinch curve
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.0 + severity * 1.3;
    ctx.stroke();

    // Accelerated energy packets funneling rapidly through negative-curvature bottlenecks
    const packetSpeed = 1.25 + severity * 0.95;
    const packetCount = 3;
    for (let p = 0; p < packetCount; p++) {
      const phase = (timeSec * packetSpeed + p / packetCount + re.parallelIndex * 0.17) % 1;
      const pt = samplePoint(phase);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.34)';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 5.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = phase > 0.45 && phase < 0.65 ? '#FDE68A' : '#F472B6';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2.7, 0, Math.PI * 2);
      ctx.fill();
    }

    const mid = samplePoint(0.5);
    const dstScreenR = dst.radius * Math.pow(this.zoom, 0.35);
    if (len > dstScreenR * 4 + 40) {
      ctx.shadowBlur = 0;
      ctx.font = '600 9px "JetBrains Mono", monospace';
      const txt = `κ=${metric.curvature.toFixed(2)}`;
      const tw = ctx.measureText(txt).width + 8;
      ctx.fillStyle = 'rgba(13, 18, 28, 0.92)';
      ctx.strokeStyle = 'rgba(124, 58, 237, 0.72)';
      ctx.lineWidth = 1;
      this.roundRect(ctx, mid.x - tw / 2, mid.y - 8, tw, 15, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F5D0FE';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, mid.x, mid.y);
    }
    ctx.restore();
  }

  private drawRicciGravitationalRings(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    baseRadius: number,
    alpha: number,
    timeSec: number,
    minKappa: number,
  ): void {
    ctx.save();
    const intensity = Math.min(1, Math.abs(minKappa));
    for (let ring = 0; ring < 3; ring++) {
      const phase = (timeSec * 0.9 + ring * 0.33) % 1;
      const r = baseRadius + 4 + phase * (22 + intensity * 12);
      const a = (1 - phase) * 0.62 * alpha;
      if (a <= 0.02) continue;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.strokeStyle =
        ring % 2 === 0
          ? `rgba(124, 58, 237, ${a.toFixed(3)})`
          : `rgba(239, 68, 68, ${a.toFixed(3)})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawSccRadarPulse(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    baseRadius: number,
    alpha: number,
    timeSec: number,
    seed: number,
  ): void {
    ctx.save();
    for (let wave = 0; wave < 2; wave++) {
      const phase = (timeSec * 0.72 + wave * 0.5 + seed * 0.13) % 1;
      const r = baseRadius + 2 + phase * 18;
      const waveAlpha = (1 - phase) * 0.65 * alpha;
      if (waveAlpha <= 0.02) continue;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(239, 68, 68, ${waveAlpha.toFixed(3)})`;
      ctx.lineWidth = 1.35;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawPillLabel(
    ctx: CanvasRenderingContext2D,
    rn: RenderNode,
    sx: number,
    sy: number,
    sr: number,
    forceShow: boolean,
    placedRects: Array<{ x: number; y: number; w: number; h: number }>,
  ): void {
    const baseLabel = rn.data.label || rn.id;
    const labelText =
      rn.data.inFraudRing && !baseLabel.includes(rn.id)
        ? `${rn.id} • ${baseLabel}`
        : baseLabel;
    const text = labelText.length > 26 ? `${labelText.slice(0, 24)}…` : labelText;

    ctx.save();
    ctx.font = '500 10px "JetBrains Mono", monospace';
    const textW = ctx.measureText(text).width;
    const padX = 6;
    const pillW = Math.ceil(textW + padX * 2);
    const pillH = 18;
    const pillX = Math.round(sx - pillW / 2);
    const pillY = Math.round(sy + sr + 12);

    // Collision skip for low-priority zoomed-in labels so text never overlaps
    const overlaps = placedRects.some(
      (r) =>
        pillX < r.x + r.w + 4 &&
        pillX + pillW + 4 > r.x &&
        pillY < r.y + r.h + 3 &&
        pillY + pillH + 3 > r.y,
    );
    if (overlaps && !forceShow) {
      ctx.restore();
      return;
    }
    placedRects.push({ x: pillX, y: pillY, w: pillW, h: pillH });

    ctx.globalAlpha = Math.min(1, rn.alpha * 1.05);
    ctx.fillStyle = 'rgba(5, 7, 11, 0.90)';
    ctx.strokeStyle = rn.inFraudRing
      ? 'rgba(239, 68, 68, 0.48)'
      : 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;

    this.roundRect(ctx, pillX, pillY, pillW, pillH, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = rn.inFraudRing ? '#FCA5A5' : '#E2E8F0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, sx, pillY + pillH / 2 + 0.5);
    ctx.restore();
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.worker?.terminate();
    this.worker = null;
    this.canvas.remove();
    this.tooltipEl.remove();
    this.zoomBadgeEl.remove();
  }
}
