import Graph from 'graphology';
import forceAtlas2 from 'graphology-layout-forceatlas2';

interface WorkerInput {
  nodes: Array<{ id: string; x: number; y: number; size: number }>;
  edges: Array<{ source: string; target: string; weight: number }>;
  iterations: number;
}

self.onmessage = (event: MessageEvent<WorkerInput>) => {
  const { nodes, edges, iterations } = event.data;
  const graph = new Graph({ multi: true, type: 'directed' });

  for (const n of nodes) {
    graph.addNode(n.id, { x: n.x, y: n.y, size: n.size });
  }
  for (const e of edges) {
    if (graph.hasNode(e.source) && graph.hasNode(e.target)) {
      graph.addEdge(e.source, e.target, { weight: e.weight });
    }
  }

  const positions = forceAtlas2(graph, {
    iterations,
    settings: {
      gravity: 1.1,
      scalingRatio: 4.5,
      barnesHutOptimize: nodes.length > 60,
      slowDown: 2,
    },
  });

  self.postMessage(positions);
};
