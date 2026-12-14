export interface HashRingNode {
  id: string;
  label: string;
  region: string;
  healthy: boolean;
  shardIndex: number;
  routedCount: number;
}

interface VNode {
  hash: number;
  nodeId: string;
}

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export class ConsistentHashRing {
  private nodes = new Map<string, HashRingNode>();
  private ring: VNode[] = [];
  private readonly virtualNodes: number;

  constructor(virtualNodes = 64, initialNodes?: Array<Omit<HashRingNode, 'routedCount'>>) {
    this.virtualNodes = virtualNodes;
    const seeds = initialNodes ?? [
      { id: 'shard-pg-01', label: 'PG-Ledger-Primary-A', region: 'asia-southeast1', healthy: true, shardIndex: 0 },
      { id: 'shard-pg-02', label: 'PG-Ledger-Primary-B', region: 'asia-southeast1', healthy: true, shardIndex: 1 },
      { id: 'shard-pg-03', label: 'PG-Ledger-Replica-C', region: 'us-central1', healthy: true, shardIndex: 2 },
      { id: 'shard-pg-04', label: 'PG-Ledger-Replica-D', region: 'europe-west1', healthy: true, shardIndex: 3 },
      { id: 'shard-pg-05', label: 'PG-Escrow-Vault-E', region: 'asia-east1', healthy: true, shardIndex: 4 },
      { id: 'shard-pg-06', label: 'PG-Settlement-F', region: 'us-east1', healthy: true, shardIndex: 5 },
    ];
    for (const node of seeds) {
      this.addNode(node);
    }
  }

  addNode(node: Omit<HashRingNode, 'routedCount'>): void {
    this.nodes.set(node.id, { ...node, routedCount: 0 });
    this.rebuildRing();
  }

  setNodeHealth(nodeId: string, healthy: boolean): void {
    const node = this.nodes.get(nodeId);
    if (!node) return;
    node.healthy = healthy;
    this.rebuildRing();
  }

  private rebuildRing(): void {
    const vnodes: VNode[] = [];
    for (const node of this.nodes.values()) {
      if (!node.healthy) continue;
      for (let i = 0; i < this.virtualNodes; i++) {
        vnodes.push({
          hash: fnv1a32(`${node.id}#vn${i}`),
          nodeId: node.id,
        });
      }
    }
    vnodes.sort((a, b) => a.hash - b.hash);
    this.ring = vnodes;
  }

  routeKey(key: string, recordHit = false): { node: HashRingNode; keyHash: number; angleRad: number } {
    if (this.ring.length === 0) {
      throw new Error('No healthy shards available in consistent hash ring');
    }
    const keyHash = fnv1a32(key);
    let low = 0;
    let high = this.ring.length - 1;
    let idx = 0;
    while (low <= high) {
      const mid = (low + high) >>> 1;
      if (this.ring[mid].hash >= keyHash) {
        idx = mid;
        high = mid - 1;
      } else {
        low = mid + 1;
      }
    }
    const vnode = this.ring[idx];
    const node = this.nodes.get(vnode.nodeId)!;
    if (recordHit) {
      node.routedCount += 1;
    }
    return {
      node,
      keyHash,
      angleRad: (keyHash / 0xffffffff) * Math.PI * 2,
    };
  }

  getPrimaryShardForKey(key: string): HashRingNode {
    const all = this.getNodes();
    const h = fnv1a32(key);
    return all[h % all.length];
  }

  getNodes(): HashRingNode[] {
    return Array.from(this.nodes.values());
  }

  getVNodeDistribution(): Array<{ nodeId: string; angleDeg: number }[]> {
    const grouped = new Map<string, Array<{ nodeId: string; angleDeg: number }>>();
    for (const v of this.ring.filter((_, i) => i % 4 === 0)) {
      const list = grouped.get(v.nodeId) ?? [];
      list.push({ nodeId: v.nodeId, angleDeg: (v.hash / 0xffffffff) * 360 });
      grouped.set(v.nodeId, list);
    }
    return Array.from(grouped.values());
  }
}
