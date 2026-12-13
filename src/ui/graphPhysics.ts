import type { GraphEdgeData, GraphNodeData } from '../engine/types.ts';

export interface SimNode {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  inFraudRing: boolean;
  kind: GraphNodeData['kind'];
}

export interface SimLink {
  source: string;
  target: string;
  distance: number;
  strength: number;
  inFraudRing: boolean;
}

export interface LayoutBounds {
  width: number;
  height: number;
  topSafeZone: number;
  sidePadding: number;
  bottomPadding: number;
}

export const DEFAULT_FORCE_CONFIG = {
  charge: -420,
  minLinkDistance: 95,
  maxLinkDistance: 130,
  collisionPadding: 16,
  topSafeZone: 68,
  sidePadding: 34,
  bottomPadding: 34,
} as const;

/**
 * Scales node radius logarithmically by transaction volume into [4.5px, 9px].
 */
export function computeMicroNodeRadius(volumeUsd: number): number {
  const safeVol = Math.max(10, volumeUsd);
  const normalized = (Math.log10(safeVol) - 1) / 4.2; // ~10 -> 0, ~160k -> 1
  return Math.max(4.5, Math.min(9.0, 4.5 + normalized * 4.5));
}

/**
 * Computes link distance in [95px, 130px] based on edge type and weight.
 */
export function computeLinkDistance(edge: Pick<GraphEdgeData, 'edgeType' | 'txCount' | 'inFraudRing'>): number {
  if (edge.inFraudRing) return 102;
  if (edge.edgeType === 'DEVICE_LINK') return 95;
  if (edge.edgeType === 'IP_LINK') return 108;
  const weightFactor = Math.min(1, Math.max(0, (edge.txCount - 1) / 12));
  return Math.round(130 - weightFactor * 26); // 104px - 130px
}

/**
 * Initializes deterministic well-distributed starting positions within viewport bounds.
 */
export function createInitialSimNodes(
  nodes: GraphNodeData[],
  bounds: LayoutBounds,
): SimNode[] {
  const usableW = Math.max(240, bounds.width - bounds.sidePadding * 2);
  const usableH = Math.max(200, bounds.height - bounds.topSafeZone - bounds.bottomPadding);
  const cx = bounds.width / 2;
  const cy = bounds.topSafeZone + usableH / 2;

  return nodes.map((n, idx) => {
    const radius = computeMicroNodeRadius(n.volumeUsd);
    const goldenAngle = idx * 2.399963229728653;
    const radialNorm = Math.sqrt((idx + 0.5) / Math.max(1, nodes.length));
    const spreadX = usableW * 0.42 * radialNorm;
    const spreadY = usableH * 0.42 * radialNorm;
    const x = clamp(
      cx + Math.cos(goldenAngle) * spreadX,
      bounds.sidePadding + radius,
      bounds.width - bounds.sidePadding - radius,
    );
    const y = clamp(
      cy + Math.sin(goldenAngle) * spreadY,
      bounds.topSafeZone + radius,
      bounds.height - bounds.bottomPadding - radius,
    );

    return {
      id: n.id,
      x,
      y,
      vx: 0,
      vy: 0,
      radius,
      inFraudRing: n.inFraudRing,
      kind: n.kind,
    };
  });
}

/**
 * Runs one or more Velocity-Verlet force-directed layout steps with:
 * - Repulsion charge (-420)
 * - Spring links (95px - 130px)
 * - Collision detection padding (radius + 16px)
 * - Gentle aspect centering
 * - Hard 68px top safe-zone margin inside viewport bounds
 */
export function runForceSimulation(
  simNodes: SimNode[],
  links: SimLink[],
  bounds: LayoutBounds,
  iterations = 120,
  initialAlpha = 0.85,
): void {
  const nodeMap = new Map<string, SimNode>();
  for (const n of simNodes) nodeMap.set(n.id, n);

  const usableW = Math.max(240, bounds.width - bounds.sidePadding * 2);
  const usableH = Math.max(200, bounds.height - bounds.topSafeZone - bounds.bottomPadding);
  const cx = bounds.width / 2;
  const cy = bounds.topSafeZone + usableH / 2;
  const aspectRatio = usableW / Math.max(1, usableH);

  let alpha = initialAlpha;
  const alphaDecay = Math.pow(0.02 / Math.max(0.05, initialAlpha), 1 / Math.max(1, iterations));

  for (let iter = 0; iter < iterations; iter++) {
    // 1. Repulsive charge (-420) + Collision padding (radius + 16px)
    for (let i = 0; i < simNodes.length; i++) {
      const a = simNodes[i];
      for (let j = i + 1; j < simNodes.length; j++) {
        const b = simNodes[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let distSq = dx * dx + dy * dy;
        if (distSq < 0.01) {
          dx = ((i % 5) - 2) * 0.5 + 0.13;
          dy = ((j % 5) - 2) * 0.5 - 0.17;
          distSq = dx * dx + dy * dy;
        }
        const dist = Math.sqrt(distSq);
        const ux = dx / dist;
        const uy = dy / dist;

        // Coulomb-style repulsion with softening so nodes fill the wide canvas cleanly
        const repulse = (Math.abs(DEFAULT_FORCE_CONFIG.charge) * alpha * 0.72) / (distSq + 160);
        const fx = ux * repulse;
        const fy = uy * repulse;
        a.vx -= fx;
        a.vy -= fy;
        b.vx += fx;
        b.vy += fy;

        // Hard collision resolution: each node claims radius + 16px breathing space
        const minSep = a.radius + b.radius + DEFAULT_FORCE_CONFIG.collisionPadding;
        if (dist < minSep) {
          const overlap = (minSep - dist) * 0.52;
          a.x -= ux * overlap;
          a.y -= uy * overlap;
          b.x += ux * overlap;
          b.y += uy * overlap;
        }
      }
    }

    // 2. Link springs (95px - 130px)
    for (const link of links) {
      const src = nodeMap.get(link.source);
      const dst = nodeMap.get(link.target);
      if (!src || !dst || src === dst) continue;
      const dx = dst.x - src.x;
      const dy = dst.y - src.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const displacement = dist - link.distance;
      const force = displacement * link.strength * alpha;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      src.vx += fx;
      src.vy += fy;
      dst.vx -= fx;
      dst.vy -= fy;
    }

    // 3. Gentle aspect-aware centering + velocity damping + bounds clamping (top >= 68px)
    for (const n of simNodes) {
      n.vx += (cx - n.x) * (0.0045 / aspectRatio) * alpha;
      n.vy += (cy - n.y) * 0.0065 * alpha;

      n.vx *= 0.62;
      n.vy *= 0.62;

      const maxSpeed = 24;
      const speed = Math.hypot(n.vx, n.vy);
      if (speed > maxSpeed) {
        n.vx = (n.vx / speed) * maxSpeed;
        n.vy = (n.vy / speed) * maxSpeed;
      }

      n.x = clamp(
        n.x + n.vx,
        bounds.sidePadding + n.radius,
        bounds.width - bounds.sidePadding - n.radius,
      );
      n.y = clamp(
        n.y + n.vy,
        bounds.topSafeZone + n.radius,
        bounds.height - bounds.bottomPadding - n.radius,
      );
    }

    alpha *= alphaDecay;
  }
}

export interface NeighborhoodHops {
  hop1: Set<string>;
  hop2: Set<string>;
}

/**
 * Computes 1-hop and 2-hop undirected neighborhoods for hover spotlight & LoD labels.
 */
export function computeNeighborhoodHops(
  adjacency: Map<string, Set<string>>,
  rootId: string | null,
): NeighborhoodHops {
  const hop1 = new Set<string>();
  const hop2 = new Set<string>();
  if (!rootId) return { hop1, hop2 };

  const direct = adjacency.get(rootId);
  if (!direct) return { hop1, hop2 };

  for (const n1 of direct) {
    if (n1 !== rootId) hop1.add(n1);
  }
  for (const n1 of hop1) {
    const second = adjacency.get(n1);
    if (!second) continue;
    for (const n2 of second) {
      if (n2 !== rootId && !hop1.has(n2)) {
        hop2.add(n2);
      }
    }
  }
  return { hop1, hop2 };
}

export interface LabelVisibilityInput {
  inFraudRing: boolean;
  isHovered: boolean;
  isSelected: boolean;
  isHop1Neighbor: boolean;
  isPathHighlighted: boolean;
  zoom: number;
}

/**
 * Zoom-adaptive LoD label rule:
 * Render only when node is in active SCC Ring, hovered/selected (or its 1-hop neighbor),
 * on highlighted path, or zoom > 1.8x.
 */
export function shouldRenderNodeLabel(input: LabelVisibilityInput): boolean {
  return (
    input.inFraudRing ||
    input.isHovered ||
    input.isSelected ||
    input.isHop1Neighbor ||
    input.isPathHighlighted ||
    input.zoom > 1.8
  );
}

export interface QuadraticBezierCurve {
  cx: number;
  cy: number;
}

/**
 * Computes quadratic Bezier control point for directed edges.
 * Parallel or reciprocal edges curve cleanly away from each other.
 */
export function computeQuadraticControlPoint(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  parallelIndex = 0,
  parallelCount = 1,
): QuadraticBezierCurve {
  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;

  const baseCurvature = Math.min(34, Math.max(12, len * 0.14));
  const laneOffset = parallelCount > 1 ? (parallelIndex - (parallelCount - 1) / 2) * 18 : 0;
  const offset = baseCurvature + laneOffset;

  return {
    cx: mx + nx * offset,
    cy: my + ny * offset,
  };
}

export function evalQuadraticBezier(
  x1: number,
  y1: number,
  cx: number,
  cy: number,
  x2: number,
  y2: number,
  t: number,
): { x: number; y: number; tx: number; ty: number } {
  const mt = 1 - t;
  const x = mt * mt * x1 + 2 * mt * t * cx + t * t * x2;
  const y = mt * mt * y1 + 2 * mt * t * cy + t * t * y2;
  const dxdt = 2 * mt * (cx - x1) + 2 * t * (x2 - cx);
  const dydt = 2 * mt * (cy - y1) + 2 * t * (y2 - cy);
  const mag = Math.hypot(dxdt, dydt) || 1;
  return { x, y, tx: dxdt / mag, ty: dydt / mag };
}

function clamp(v: number, min: number, max: number): number {
  if (min > max) return (min + max) * 0.5;
  return Math.max(min, Math.min(max, v));
}
