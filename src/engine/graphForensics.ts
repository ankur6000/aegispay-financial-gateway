import type { GraphEdgeData, GraphNodeData } from './types.ts';

export interface ForensicsReport {
  sccs: string[][];
  cycles: string[][];
  pageRank: Map<string, number>;
  communities: Map<string, number>;
  flaggedNodeIds: Set<string>;
}

/**
 * Tarjan's Strongly Connected Components (O(V + E))
 * Detects cyclic wash-trading / collusion loops on directed payment edges.
 */
export function findTarjanSCCs(
  nodeIds: string[],
  edges: Array<{ source: string; target: string }>,
): string[][] {
  const adj = new Map<string, string[]>();
  for (const id of nodeIds) adj.set(id, []);
  for (const e of edges) {
    if (adj.has(e.source) && adj.has(e.target)) {
      adj.get(e.source)!.push(e.target);
    }
  }

  let index = 0;
  const indices = new Map<string, number>();
  const lowlink = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const sccs: string[][] = [];

  function strongConnect(v: string) {
    indices.set(v, index);
    lowlink.set(v, index);
    index += 1;
    stack.push(v);
    onStack.add(v);

    for (const w of adj.get(v) ?? []) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v)!, indices.get(w)!));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const comp: string[] = [];
      while (true) {
        const w = stack.pop()!;
        onStack.delete(w);
        comp.push(w);
        if (w === v) break;
      }
      if (comp.length >= 3) {
        sccs.push(comp);
      }
    }
  }

  for (const id of nodeIds) {
    if (!indices.has(id)) strongConnect(id);
  }

  return sccs;
}

/**
 * Bounded DFS cycle detector up to maxDepth hops from a starting node.
 */
export function findBoundedCycles(
  edges: Array<{ source: string; target: string }>,
  maxDepth = 5,
  maxCycles = 12,
): string[][] {
  const adj = new Map<string, string[]>();
  const nodes = new Set<string>();
  for (const e of edges) {
    nodes.add(e.source);
    nodes.add(e.target);
    const list = adj.get(e.source) ?? [];
    list.push(e.target);
    adj.set(e.source, list);
  }

  const cycles: string[][] = [];
  const seenSignatures = new Set<string>();

  for (const start of nodes) {
    if (cycles.length >= maxCycles) break;
    const path = [start];
    const visited = new Set([start]);

    const dfs = (current: string, depth: number) => {
      if (cycles.length >= maxCycles) return;
      for (const nxt of adj.get(current) ?? []) {
        if (nxt === start && path.length >= 3) {
          const canonical = [...path].sort().join('|');
          if (!seenSignatures.has(canonical)) {
            seenSignatures.add(canonical);
            cycles.push([...path, start]);
          }
          continue;
        }
        if (!visited.has(nxt) && depth < maxDepth) {
          visited.add(nxt);
          path.push(nxt);
          dfs(nxt, depth + 1);
          path.pop();
          visited.delete(nxt);
        }
      }
    };

    dfs(start, 1);
  }

  return cycles;
}

/**
 * Personalized PageRank (Power Iteration) propagating risk outward from
 * confirmed fraud seed nodes across undirected transaction/device/IP edges.
 */
export function computePersonalizedPageRank(
  nodeIds: string[],
  edges: Array<{ source: string; target: string; weight?: number }>,
  seedRisks: Map<string, number>,
  damping = 0.85,
  iterations = 18,
): Map<string, number> {
  const n = nodeIds.length;
  const scores = new Map<string, number>();
  if (n === 0) return scores;

  const adj = new Map<string, Array<{ to: string; w: number }>>();
  const outWeight = new Map<string, number>();
  for (const id of nodeIds) {
    adj.set(id, []);
    outWeight.set(id, 0);
  }

  for (const e of edges) {
    if (!adj.has(e.source) || !adj.has(e.target)) continue;
    const w = Math.max(0.1, e.weight ?? 1);
    adj.get(e.source)!.push({ to: e.target, w });
    adj.get(e.target)!.push({ to: e.source, w });
    outWeight.set(e.source, (outWeight.get(e.source) ?? 0) + w);
    outWeight.set(e.target, (outWeight.get(e.target) ?? 0) + w);
  }

  // Normalize seed vector
  let seedSum = 0;
  for (const id of nodeIds) seedSum += Math.max(0, seedRisks.get(id) ?? 0);
  const personalization = new Map<string, number>();
  for (const id of nodeIds) {
    const val = seedSum > 0 ? Math.max(0, seedRisks.get(id) ?? 0) / seedSum : 1 / n;
    personalization.set(id, val);
    scores.set(id, val);
  }

  for (let iter = 0; iter < iterations; iter++) {
    const next = new Map<string, number>();
    let danglingMass = 0;
    for (const id of nodeIds) {
      next.set(id, (1 - damping) * (personalization.get(id) ?? 0));
      if ((outWeight.get(id) ?? 0) === 0) {
        danglingMass += scores.get(id) ?? 0;
      }
    }

    for (const id of nodeIds) {
      const totalW = outWeight.get(id) ?? 0;
      if (totalW === 0) continue;
      const cur = scores.get(id) ?? 0;
      for (const edge of adj.get(id) ?? []) {
        const share = damping * cur * (edge.w / totalW);
        next.set(edge.to, (next.get(edge.to) ?? 0) + share);
      }
    }

    if (danglingMass > 0) {
      for (const id of nodeIds) {
        next.set(id, (next.get(id) ?? 0) + damping * danglingMass * (personalization.get(id) ?? 0));
      }
    }

    for (const [id, v] of next) scores.set(id, v);
  }

  // Scale to [0, 1] relative to max score so UI heat & thresholds stay calibrated
  let maxScore = 0;
  for (const v of scores.values()) if (v > maxScore) maxScore = v;
  if (maxScore > 0) {
    for (const [id, v] of scores) {
      scores.set(id, Math.min(1, Number((v / maxScore).toFixed(4))));
    }
  }
  return scores;
}

/**
 * Louvain-style Greedy Modularity Community Detection.
 */
export function detectLouvainCommunities(
  nodeIds: string[],
  edges: Array<{ source: string; target: string; weight?: number }>,
): Map<string, number> {
  const community = new Map<string, number>();
  const adj = new Map<string, Array<{ to: string; w: number }>>();
  const deg = new Map<string, number>();
  let totalWeight = 0;

  nodeIds.forEach((id, i) => {
    community.set(id, i);
    adj.set(id, []);
    deg.set(id, 0);
  });

  for (const e of edges) {
    if (!adj.has(e.source) || !adj.has(e.target)) continue;
    const w = Math.max(0.5, e.weight ?? 1);
    adj.get(e.source)!.push({ to: e.target, w });
    adj.get(e.target)!.push({ to: e.source, w });
    deg.set(e.source, (deg.get(e.source) ?? 0) + w);
    deg.set(e.target, (deg.get(e.target) ?? 0) + w);
    totalWeight += w;
  }

  const m2 = Math.max(1, totalWeight * 2);

  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    for (const id of nodeIds) {
      const currentComm = community.get(id)!;
      const ki = deg.get(id) ?? 0;
      const commWeights = new Map<number, number>();
      const commTotals = new Map<number, number>();

      for (const nId of nodeIds) {
        const c = community.get(nId)!;
        commTotals.set(c, (commTotals.get(c) ?? 0) + (deg.get(nId) ?? 0));
      }

      for (const edge of adj.get(id) ?? []) {
        const c = community.get(edge.to)!;
        commWeights.set(c, (commWeights.get(c) ?? 0) + edge.w);
      }

      let bestComm = currentComm;
      let bestGain = 0;

      for (const [candComm, kIn] of commWeights.entries()) {
        if (candComm === currentComm) continue;
        const tot = commTotals.get(candComm) ?? 0;
        const gain = kIn - (ki * tot) / m2;
        if (gain > bestGain) {
          bestGain = gain;
          bestComm = candComm;
        }
      }

      if (bestComm !== currentComm) {
        community.set(id, bestComm);
        changed = true;
      }
    }
    if (!changed) break;
  }

  // Re-index communities cleanly 0..K-1
  const remap = new Map<number, number>();
  let nextIdx = 0;
  for (const id of nodeIds) {
    const c = community.get(id)!;
    if (!remap.has(c)) {
      remap.set(c, nextIdx++);
    }
    community.set(id, remap.get(c)!);
  }

  return community;
}

/**
 * Shortest undirected path between two entities for forensic hop tracing.
 */
export function findShortestPath(
  edges: Array<{ source: string; target: string }>,
  startId: string,
  endId: string,
): string[] {
  if (startId === endId) return [startId];
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    if (!adj.has(e.source)) adj.set(e.source, []);
    if (!adj.has(e.target)) adj.set(e.target, []);
    adj.get(e.source)!.push(e.target);
    adj.get(e.target)!.push(e.source);
  }

  const queue: string[] = [startId];
  const prev = new Map<string, string | null>([[startId, null]]);

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const nxt of adj.get(cur) ?? []) {
      if (prev.has(nxt)) continue;
      prev.set(nxt, cur);
      if (nxt === endId) {
        const path: string[] = [];
        let p: string | null = endId;
        while (p !== null) {
          path.unshift(p);
          p = prev.get(p) ?? null;
        }
        return path;
      }
      queue.push(nxt);
    }
  }
  return [];
}

export function runGraphForensics(
  nodes: GraphNodeData[],
  edges: GraphEdgeData[],
): ForensicsReport {
  const nodeIds = nodes.map((n) => n.id);
  const paymentEdges = edges.filter((e) => e.edgeType === 'PAYMENT');
  const sccs = findTarjanSCCs(nodeIds, paymentEdges);
  const cycles = findBoundedCycles(paymentEdges, 5, 10);

  const seedRisks = new Map<string, number>();
  const flaggedNodeIds = new Set<string>();

  for (const scc of sccs) {
    for (const id of scc) {
      flaggedNodeIds.add(id);
      seedRisks.set(id, 1.0);
    }
  }
  for (const node of nodes) {
    if (node.baseRisk >= 0.72) {
      seedRisks.set(node.id, Math.max(seedRisks.get(node.id) ?? 0, node.baseRisk));
    }
  }

  const pageRank = computePersonalizedPageRank(
    nodeIds,
    edges.map((e) => ({ source: e.source, target: e.target, weight: Math.max(1, e.txCount) })),
    seedRisks,
  );

  const communities = detectLouvainCommunities(
    nodeIds,
    edges.map((e) => ({ source: e.source, target: e.target, weight: Math.max(1, e.txCount) })),
  );

  return {
    sccs,
    cycles,
    pageRank,
    communities,
    flaggedNodeIds,
  };
}
