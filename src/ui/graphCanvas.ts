import Graph from 'graphology';
import forceAtlas2 from 'graphology-layout-forceatlas2';
import Sigma from 'sigma';
import type { GraphEdgeData, GraphNodeData } from '../engine/types.ts';

const KIND_COLOR: Record<GraphNodeData['kind'], string> = {
  CARDHOLDER: '#00F0FF',
  MERCHANT: '#10B981',
  DEVICE: '#7C3AED',
  IP_SUBNET: '#F59E0B',
};

export interface GraphSelectionEvent {
  node: GraphNodeData;
  neighbors: GraphNodeData[];
  incidentEdges: GraphEdgeData[];
}

export class TransactionTopologyGraph {
  private container: HTMLElement;
  private graph = new Graph({ multi: true, type: 'directed' });
  private sigma: Sigma | null = null;
  private worker: Worker | null = null;
  private rawNodes = new Map<string, GraphNodeData>();
  private rawEdges: GraphEdgeData[] = [];

  private selectedNodeId: string | null = null;
  private filterRingOnly = false;
  private filterCommunity: number | null = null;
  private highlightedPath = new Set<string>();
  private onSelectCallback?: (ev: GraphSelectionEvent | null) => void;

  constructor(
    container: HTMLElement,
    onSelect?: (ev: GraphSelectionEvent | null) => void,
  ) {
    this.container = container;
    this.onSelectCallback = onSelect;
    this.initSigma();
  }

  private initSigma(): void {
    this.sigma = new Sigma(this.graph, this.container, {
      settings: {
        renderLabels: true,
        labelDensity: 0.35,
        labelRenderedSizeThreshold: 6,
        allowInvalidContainer: true,
      },
      nodeReducer: (node, data) => {
        const res = { ...data, labelColor: '#CBD5E1', labelSize: 11 };
        const raw = this.rawNodes.get(node);
        if (!raw) return res;

        if (this.filterRingOnly && !raw.inFraudRing) {
          res.visibility = 'hidden';
          res.labelVisibility = 'hidden';
          return res;
        }
        if (this.filterCommunity !== null && raw.communityId !== this.filterCommunity) {
          res.color = 'rgba(100, 116, 139, 0.22)';
          res.label = '';
          res.zIndex = 0;
          return res;
        }

        if (this.highlightedPath.size > 0) {
          if (this.highlightedPath.has(node)) {
            res.color = '#00F0FF';
            res.highlighted = true;
            res.zIndex = 3;
          } else {
            res.color = 'rgba(71, 85, 105, 0.28)';
            res.label = '';
          }
          return res;
        }

        if (this.selectedNodeId) {
          const isSelected = node === this.selectedNodeId;
          const isNeighbor = this.graph.neighbors(this.selectedNodeId).includes(node);
          if (!isSelected && !isNeighbor) {
            res.color = 'rgba(71, 85, 105, 0.25)';
            res.label = '';
          } else if (isSelected) {
            res.highlighted = true;
            res.zIndex = 3;
          }
        }
        return res;
      },
      edgeReducer: (edge, data, attrs) => {
        const res = { ...data, head: 'arrow' };
        const [source, target] = this.graph.extremities(edge);
        const inRing = Boolean(attrs['inFraudRing']);
        if (this.filterRingOnly && !inRing) {
          res.visibility = 'hidden';
          return res;
        }
        if (this.highlightedPath.size > 0) {
          const onPath =
            this.highlightedPath.has(source) && this.highlightedPath.has(target);
          res.color = onPath ? '#00F0FF' : 'rgba(51, 65, 85, 0.14)';
          res.size = onPath ? 3.2 : 0.6;
          return res;
        }
        if (this.selectedNodeId) {
          const connected = source === this.selectedNodeId || target === this.selectedNodeId;
          if (!connected) {
            res.color = 'rgba(51, 65, 85, 0.15)';
          } else {
            res.size = inRing ? 2.8 : 1.8;
          }
        }
        return res;
      },
    });

    this.sigma.on('clickNode', ({ node }) => {
      this.selectNode(node);
    });
    this.sigma.on('clickStage', () => {
      this.selectNode(null);
    });
  }

  updateData(nodes: GraphNodeData[], edges: GraphEdgeData[]): void {
    const previousPositions = new Map<string, { x: number; y: number }>();
    this.graph.forEachNode((id, attrs) => {
      previousPositions.set(id, { x: Number(attrs['x']), y: Number(attrs['y']) });
    });

    this.graph.clear();
    this.rawNodes.clear();
    this.rawEdges = edges;

    nodes.forEach((n, idx) => {
      this.rawNodes.set(n.id, n);
      const prev = previousPositions.get(n.id);
      const angle = (idx / Math.max(1, nodes.length)) * Math.PI * 2;
      const radius = n.kind === 'MERCHANT' ? 3.5 : n.kind === 'CARDHOLDER' ? 7.5 : 10.5;
      const x = prev?.x ?? n.x ?? Math.cos(angle) * radius;
      const y = prev?.y ?? n.y ?? Math.sin(angle) * radius;

      const size = Math.max(
        3,
        Math.min(10.5, 2.8 + Math.log10(Math.max(10, n.volumeUsd)) * 1.4),
      );
      const color = n.inFraudRing ? '#EF4444' : KIND_COLOR[n.kind];

      this.graph.addNode(n.id, {
        label: n.label,
        x,
        y,
        size,
        color,
        kind: n.kind,
        inFraudRing: n.inFraudRing,
      });
    });

    for (const e of edges) {
      if (!this.graph.hasNode(e.source) || !this.graph.hasNode(e.target)) continue;
      if (this.graph.hasEdge(e.id)) continue;
      this.graph.addEdgeWithKey(e.id, e.source, e.target, {
        size: e.inFraudRing ? 2.4 : e.edgeType === 'PAYMENT' ? 1.2 : 0.8,
        color: e.inFraudRing
          ? 'rgba(239, 68, 68, 0.88)'
          : e.edgeType === 'PAYMENT'
            ? 'rgba(0, 240, 255, 0.32)'
            : 'rgba(124, 58, 237, 0.25)',
        inFraudRing: e.inFraudRing,
        weight: Math.max(1, e.txCount),
      });
    }

    if (previousPositions.size === 0) {
      forceAtlas2.assign(this.graph, {
        iterations: 55,
        settings: {
          gravity: 0.45,
          scalingRatio: 16,
          strongGravityMode: false,
          barnesHutOptimize: true,
        },
      });
      this.runWorkerLayout(80);
    } else if (this.container.clientWidth > 0 && this.container.clientHeight > 0) {
      this.sigma?.refresh();
    }
  }

  runWorkerLayout(iterations = 75): void {
    try {
      this.worker?.terminate();
      this.worker = new Worker(new URL('./fa2Worker.ts', import.meta.url), {
        type: 'module',
      });
      const nodes = this.graph.nodes().map((id) => ({
        id,
        x: Number(this.graph.getNodeAttribute(id, 'x')),
        y: Number(this.graph.getNodeAttribute(id, 'y')),
        size: Number(this.graph.getNodeAttribute(id, 'size')),
      }));
      const edges = this.graph.edges().map((e) => ({
        source: this.graph.source(e),
        target: this.graph.target(e),
        weight: Number(this.graph.getEdgeAttribute(e, 'weight') ?? 1),
      }));

      this.worker.onmessage = (ev: MessageEvent<Record<string, { x: number; y: number }>>) => {
        const coords = ev.data;
        for (const [id, pos] of Object.entries(coords)) {
          if (this.graph.hasNode(id)) {
            this.graph.setNodeAttribute(id, 'x', pos.x);
            this.graph.setNodeAttribute(id, 'y', pos.y);
          }
        }
        this.sigma?.refresh();
      };
      this.worker.postMessage({ nodes, edges, iterations });
    } catch {
      forceAtlas2.assign(this.graph, { iterations: 40 });
      this.sigma?.refresh();
    }
  }

  selectNode(nodeId: string | null): void {
    this.selectedNodeId = nodeId;
    this.sigma?.refresh();
    if (!nodeId) {
      this.onSelectCallback?.(null);
      return;
    }
    const node = this.rawNodes.get(nodeId);
    if (!node) {
      this.onSelectCallback?.(null);
      return;
    }
    const neighborIds = this.graph.neighbors(nodeId);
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
    this.sigma?.refresh();
  }

  setCommunityFilter(communityId: number | null): void {
    this.filterCommunity = communityId;
    this.sigma?.refresh();
  }

  setHighlightedPath(path: string[]): void {
    this.highlightedPath = new Set(path);
    this.sigma?.refresh();
  }

  resetCamera(): void {
    this.selectedNodeId = null;
    this.filterRingOnly = false;
    this.filterCommunity = null;
    this.highlightedPath.clear();
    void this.sigma?.getCamera().reset({ duration: 280 });
    this.sigma?.refresh();
  }

  resize(): void {
    if (this.container.clientWidth > 0 && this.container.clientHeight > 0) {
      this.sigma?.resize();
      this.sigma?.refresh();
    }
  }

  dispose(): void {
    this.worker?.terminate();
    this.sigma?.kill();
    this.sigma = null;
  }
}
