import {
  type LayoutBounds,
  runForceSimulation,
  type SimLink,
  type SimNode,
} from './graphPhysics.ts';

interface WorkerInput {
  nodes: SimNode[];
  links: SimLink[];
  bounds: LayoutBounds;
  iterations: number;
}

self.onmessage = (event: MessageEvent<WorkerInput>) => {
  const { nodes, links, bounds, iterations } = event.data;
  const simNodes = nodes.map((n) => ({ ...n }));
  runForceSimulation(simNodes, links, bounds, iterations, 0.72);

  const positions: Record<string, { x: number; y: number }> = {};
  for (const n of simNodes) {
    positions[n.id] = { x: n.x, y: n.y };
  }
  self.postMessage(positions);
};
