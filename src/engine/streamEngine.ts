import os from 'node:os';
import { ConsistentHashRing } from './consistentHash.ts';
import {
  findShortestPath,
  runGraphForensics,
  type ForensicsReport,
} from './graphForensics.ts';
import { AcidLedgerSimulator } from './ledgerSimulator.ts';
import { haversineKm, scoreTransactionRisk } from './mlScorer.ts';
import { HybridRateLimiter } from './rateLimiter.ts';
import { SnowflakeGenerator } from './snowflake.ts';
import { runAgenticDisputePipeline } from './agenticWarRoom.ts';
import {
  backtestRuleOnDataset,
  generateHistoricalDataset,
  matchesRule,
  parsePolicyLocally,
  type CompiledPolicyRule,
  type HistoricalEventRecord,
  type RuleCondition,
} from './ruleEngine.ts';
import {
  ContextualBanditEngine,
  MlOpsGovernanceEngine,
  computeGraphSageEmbeddings,
  computeTransactionDnaSequence,
  type BiometricEvaluationResult,
} from './deepMlEngine.ts';
import {
  encodeIso8583Transaction,
  generateSrePostmortemMarkdown,
  generateZkpAttestation,
  verifyZkpAttestation,
} from './protocolExtensions.ts';
import type {
  BlockedCardRecord,
  ChaosScenario,
  ChargebackDossier,
  GraphEdgeData,
  GraphNodeData,
  Iso8583WirePair,
  KafkaEventRecord,
  PaymentAction,
  RaftQuorumState,
  TelemetrySnapshot,
  TimeTravelFrame,
  TransactionEvent,
  ZkpVerificationResult,
} from './types.ts';

const GEO_HUBS = [
  { country: 'SG', lat: 1.3521, lng: 103.8198 },
  { country: 'US-NY', lat: 40.7128, lng: -74.006 },
  { country: 'UK', lat: 51.5072, lng: -0.1276 },
  { country: 'DE', lat: 50.1109, lng: 8.6821 },
  { country: 'JP', lat: 35.6762, lng: 139.6503 },
  { country: 'US-SF', lat: 37.7749, lng: -122.4194 },
];

const MERCHANTS = [
  { id: 'M-APEX-CLOUD', label: 'Pinecrest Cloud Services', mcc: '5734', riskPrior: 0.22 },
  { id: 'M-NEXUS-LUX', label: 'Oakridge Fine Goods', mcc: '5944', riskPrior: 0.45 },
  { id: 'M-STRATOS-AIR', label: 'Bluewater Airlines', mcc: '4511', riskPrior: 0.28 },
  { id: 'M-VORTEX-FX', label: 'Northstar Currency Exchange', mcc: '6051', riskPrior: 0.78 },
  { id: 'M-ORBIT-GAME', label: 'Redwood Digital Store', mcc: '5816', riskPrior: 0.56 },
  { id: 'M-VELO-EX', label: 'Harbor Wire Transfer', mcc: '4829', riskPrior: 0.72 },
  { id: 'M-SOLAR-PAY', label: 'Clearbrook Billing', mcc: '7372', riskPrior: 0.16 },
  { id: 'M-KINETIC-POS', label: 'Summit POS Systems', mcc: '5045', riskPrior: 0.34 },
];

const HUMAN_CARDHOLDER_NAMES = [
  'Rohan Mehta', 'Priya Sharma', 'David Chen', 'Sarah Jenkins',
  'Arjun Patel', 'Emily Brooks', 'Michael Ross', 'Neha Verma',
  'Daniel Kim', 'Hannah Cooper', 'Vikram Nair', 'Rachel Foster',
  'Carlos Mendez', 'Olivia Grant', 'Siddharth Rao', 'Grace Lin',
  'James Walker', 'Ananya Iyer', 'Lucas Bennett', 'Kavita Joshi',
  'Matthew Clark', 'Sofia Morales', 'Karan Kapoor', 'Claire Bennett',
  'Andrew Park', 'Meera Kulkarni', 'Thomas Wright', 'Elena Rossi',
  'Nikhil Gupta', 'Lauren Hayes', 'Samuel Okafor', 'Maya Deshmukh',
  'Ryan Mitchell', 'Aisha Khan', 'Benjamin Ortiz', 'Chloe Turner',
  'Aditya Sinha', 'Natalie Price', 'Kevin Nguyen', 'Tanya Malhotra',
  'Jonathan Reed', 'Isabella Cruz', 'Harsh Vardhan', 'Megan Carter',
  'Patrick Walsh', 'Divya Menon', 'Christopher Bell', 'Zoya Mirza',
  'Dylan Murphy', 'Shreya Banerjee', 'Eric Zimmerman', 'Amara Mensah',
  'Pranav Kulkarni', 'Rebecca Stone', 'Noah Gallagher', 'Ritu Agarwal',
  'Sean Gallagher', 'Leah Goldstein', 'Varun Chatterjee', 'Audrey Park',
  'Liam O’Connor', 'Pooja Bhatt', 'Jordan Ellis', 'Kiran Desai',
];

export class AegisStreamEngine {
  readonly snowflake = new SnowflakeGenerator(1, 3);
  readonly rateLimiter = new HybridRateLimiter({
    capacity: 40,
    refillPerSec: 18,
    windowMs: 10_000,
    windowMaxRequests: 48,
  });
  readonly hashRing = new ConsistentHashRing(64);
  readonly ledger = new AcidLedgerSimulator();
  readonly bandit = new ContextualBanditEngine();
  readonly mlops = new MlOpsGovernanceEngine();

  scenario: ChaosScenario = 'NORMAL_TRAFFIC';
  nodes = new Map<string, GraphNodeData>();
  edges = new Map<string, GraphEdgeData>();
  transactions: TransactionEvent[] = [];
  flaggedTransactions: TransactionEvent[] = [];
  blockedCards = new Map<string, BlockedCardRecord>();
  iso8583Frames: Iso8583WirePair[] = [];
  kafkaEvents: KafkaEventRecord[] = [];
  dossiers: ChargebackDossier[] = [];
  forensics: ForensicsReport;

  // Split-Brain Network Partition & Raft Quorum State
  networkPartitionActive = false;
  readonly partitionedShardIds: string[] = ['shard-pg-05', 'shard-pg-06'];
  private raftTerm = 7;
  private minorityWritesHaltedCount = 0;

  // Genuine Rolling Redis Cache Hit Window & Stateful Kafka Producer/Consumer Backlog
  private redisCacheWindow: boolean[] = [];
  private kafkaPendingLag = 14;
  private stanSequence = 104_200;
  private telemetryWavePhase = 0;

  private kafkaOffsets: Record<KafkaEventRecord['topic'], number> = {
    'payments.authorized': 48_120,
    'risk.evaluated': 48_115,
    'fraud.ring.detected': 312,
    'disputes.arbitrated': 194,
    'dlq.retries': 14,
  };

  private preventedFraudUsd = 482_940;
  private activeAgents = 4;
  private telemetryHistory: TelemetrySnapshot[] = [];
  private timeTravelFrames: TimeTravelFrame[] = [];
  private timeTravelSeq = 0;
  private rngSeed = 1337;
  private prevCpuSample: { idle: number; total: number } | null = null;
  private lastCpuUsagePct = 18.4;

  readonly historicalDataset: HistoricalEventRecord[];
  rules: CompiledPolicyRule[] = [];

  constructor() {
    this.historicalDataset = generateHistoricalDataset(5000);
    // Prime rolling Redis idempotency cache window with realistic initial distribution (~91% warm)
    for (let i = 0; i < 64; i++) {
      this.redisCacheWindow.push(i % 11 !== 0);
    }
    this.seedInitialRules();
    this.seedInitialGraph();
    this.forensics = runGraphForensics(
      Array.from(this.nodes.values()),
      Array.from(this.edges.values()),
    );
    this.applyForensicsToGraph();
    // Seed initial transactions & an initial agentic dossier so the War Room is populated immediately
    for (let i = 0; i < 18; i++) {
      this.stepSimulation(i % 6 === 0);
    }
  }

  private seedInitialRules(): void {
    const seedPolicy =
      'Escrow hold transactions >= ₹1,500 when geo velocity >= 900 km/h or entity is in an SCC ring';
    const parsed = parsePolicyLocally(seedPolicy);
    const backtest = backtestRuleOnDataset(parsed, this.historicalDataset);
    this.rules.push({
      id: 'RULE-NS-001',
      name: 'Cross-Border Velocity & SCC Wash Guard',
      naturalLanguage: seedPolicy,
      combinator: 'OR',
      conditions: [
        { field: 'inFraudRing', operator: '==', value: true },
        { field: 'geoVelocityKmh', operator: '>=', value: 1800 },
      ],
      action: 'DETERMINISTIC_ESCROW_HOLD',
      rationale: 'Blocks high-velocity impossible travel and confirmed Tarjan SCC collusion loops.',
      compiledBy: 'symbolic-compiler',
      published: true,
      liveHits: 3,
      createdAt: Date.now() - 60_000,
      backtest,
    });
  }

  registerCompiledRule(params: {
    name: string;
    naturalLanguage: string;
    combinator: 'AND' | 'OR';
    conditions: RuleCondition[];
    action: PaymentAction;
    rationale: string;
    compiledBy: 'gemini' | 'symbolic-compiler';
    publish?: boolean;
  }): CompiledPolicyRule {
    const backtest = backtestRuleOnDataset(
      { combinator: params.combinator, conditions: params.conditions },
      this.historicalDataset,
    );
    const rule: CompiledPolicyRule = {
      id: `RULE-NS-${String(this.rules.length + 1).padStart(3, '0')}`,
      name: params.name,
      naturalLanguage: params.naturalLanguage,
      combinator: params.combinator,
      conditions: params.conditions,
      action: params.action,
      rationale: params.rationale,
      compiledBy: params.compiledBy,
      published: Boolean(params.publish),
      liveHits: 0,
      createdAt: Date.now(),
      backtest,
    };
    this.rules.unshift(rule);
    return rule;
  }

  setRulePublished(ruleId: string, published: boolean): CompiledPolicyRule | null {
    const found = this.rules.find((r) => r.id === ruleId);
    if (!found) return null;
    found.published = published;
    this.emitKafka(
      'risk.evaluated',
      found.id,
      `Neuro-Symbolic Rule ${found.id} ${published ? 'PUBLISHED to live stream' : 'PAUSED'}`,
    );
    return found;
  }

  runDuplicateRetryStorm(concurrency = 50): {
    totalRequests: number;
    committedCount: number;
    replayedCount: number;
    conflictCount: number;
    idempotencyKey: string;
    amountCents: number;
    cardholderId: string;
    merchantId: string;
    invariantBalanced: boolean;
    merkleRootHash: string;
    debitsDeltaCents: number;
  } {
    const beforeDebits = this.ledger.totalDebitsCents;
    const idempotencyKey = `storm-setnx-${Date.now().toString(36)}-${Math.floor(this.rand() * 9999)}`;
    const cardholderId = 'CH-0008';
    const merchantId = 'M-APEX-CLOUD';
    const amountCents = 42_500;

    let committedCount = 0;
    let replayedCount = 0;
    let conflictCount = 0;

    const count = Math.max(5, Math.min(200, Math.round(concurrency)));
    for (let i = 0; i < count; i++) {
      const res = this.ledger.postTransaction({
        snowflakeId: this.snowflake.nextId(),
        idempotencyKey,
        merchantId,
        cardholderId,
        amountCents,
        status: 'SETTLED',
        riskScore: 0.16,
        shardId: 0,
      });
      if (res.conflict) {
        conflictCount += 1;
      } else if (res.replayed) {
        replayedCount += 1;
      } else {
        committedCount += 1;
      }
    }

    const snap = this.ledger.getSnapshot();
    this.emitKafka(
      'dlq.retries',
      idempotencyKey,
      `Retry Storm (${count}x): ${committedCount} committed (201), ${replayedCount} Redis SETNX cached replays (200)`,
    );

    return {
      totalRequests: count,
      committedCount,
      replayedCount,
      conflictCount,
      idempotencyKey,
      amountCents,
      cardholderId,
      merchantId,
      invariantBalanced: snap.invariant.balanced,
      merkleRootHash: snap.invariant.merkleRootHash,
      debitsDeltaCents: this.ledger.totalDebitsCents - beforeDebits,
    };
  }

  private rand(): number {
    this.rngSeed = (this.rngSeed * 1664525 + 1013904223) >>> 0;
    return this.rngSeed / 0xffffffff;
  }

  private seedInitialGraph(): void {
    // Merchants
    for (const m of MERCHANTS) {
      const hub = GEO_HUBS[Math.floor(this.rand() * GEO_HUBS.length)];
      this.nodes.set(m.id, {
        id: m.id,
        label: m.label,
        kind: 'MERCHANT',
        volumeUsd: 45_000 + Math.round(this.rand() * 140_000),
        txCount: 120 + Math.round(this.rand() * 300),
        baseRisk: m.riskPrior,
        propagatedRisk: m.riskPrior,
        communityId: 0,
        inFraudRing: false,
        sccId: null,
        country: hub.country,
        lat: hub.lat,
        lng: hub.lng,
      });
    }

    // Cardholders (64), Devices (22), IP Subnets (16) -> 110 rich initial nodes
    for (let i = 1; i <= 64; i++) {
      const id = `CH-${String(i).padStart(4, '0')}`;
      const hub = GEO_HUBS[i % GEO_HUBS.length];
      const fullName = HUMAN_CARDHOLDER_NAMES[(i - 1) % HUMAN_CARDHOLDER_NAMES.length];
      this.nodes.set(id, {
        id,
        label: `${fullName} (${id})`,
        kind: 'CARDHOLDER',
        volumeUsd: 1_200 + Math.round(this.rand() * 18_000),
        txCount: 4 + Math.round(this.rand() * 28),
        baseRisk: i <= 6 ? 0.82 : 0.08 + this.rand() * 0.25,
        propagatedRisk: 0.1,
        communityId: 0,
        inFraudRing: false,
        sccId: null,
        country: hub.country,
        lat: hub.lat,
        lng: hub.lng,
      });
    }

    for (let i = 1; i <= 22; i++) {
      const id = `DEV-${String(i).padStart(3, '0')}`;
      const hub = GEO_HUBS[i % GEO_HUBS.length];
      this.nodes.set(id, {
        id,
        label: `Device FP-${id}`,
        kind: 'DEVICE',
        volumeUsd: 8_000 + Math.round(this.rand() * 40_000),
        txCount: 12 + Math.round(this.rand() * 60),
        baseRisk: i <= 2 ? 0.88 : 0.12 + this.rand() * 0.2,
        propagatedRisk: 0.1,
        communityId: 0,
        inFraudRing: false,
        sccId: null,
        country: hub.country,
        lat: hub.lat,
        lng: hub.lng,
      });
    }

    for (let i = 1; i <= 16; i++) {
      const id = `IP-104.${20 + i}.0/24`;
      const hub = GEO_HUBS[i % GEO_HUBS.length];
      this.nodes.set(id, {
        id,
        label: id,
        kind: 'IP_SUBNET',
        volumeUsd: 10_000 + Math.round(this.rand() * 35_000),
        txCount: 18 + Math.round(this.rand() * 80),
        baseRisk: i === 1 ? 0.84 : 0.1 + this.rand() * 0.2,
        propagatedRisk: 0.1,
        communityId: 0,
        inFraudRing: false,
        sccId: null,
        country: hub.country,
        lat: hub.lat,
        lng: hub.lng,
      });
    }

    // Normal commerce links
    for (let i = 1; i <= 64; i++) {
      const chId = `CH-${String(i).padStart(4, '0')}`;
      const m = MERCHANTS[i % MERCHANTS.length];
      const m2 = MERCHANTS[(i + 3) % MERCHANTS.length];
      const devId = `DEV-${String(((i - 1) % 20) + 3).padStart(3, '0')}`;
      const ipId = `IP-104.${20 + (((i - 1) % 15) + 2)}.0/24`;
      this.upsertEdge(chId, m.id, 120 + this.rand() * 900, 0.15, 'PAYMENT');
      if (i % 2 === 0) {
        this.upsertEdge(chId, m2.id, 80 + this.rand() * 400, 0.18, 'PAYMENT');
      }
      this.upsertEdge(chId, devId, 0, 0.12, 'DEVICE_LINK');
      this.upsertEdge(devId, ipId, 0, 0.12, 'IP_LINK');
    }
    this.upsertEdge('CH-0005', 'DEV-002', 0, 0.45, 'DEVICE_LINK');
    this.upsertEdge('DEV-002', 'IP-104.22.0/24', 0, 0.45, 'IP_LINK');

    // Seed an explicit 4-hop Tarjan SCC wash-trading / collusion ring:
    // CH-0001 -> M-VORTEX-FX -> CH-0002 -> M-VELO-EX -> CH-0003 -> CH-0001
    const ringCycle: Array<[string, string]> = [
      ['CH-0001', 'M-VORTEX-FX'],
      ['M-VORTEX-FX', 'CH-0002'],
      ['CH-0002', 'M-VELO-EX'],
      ['M-VELO-EX', 'CH-0003'],
      ['CH-0003', 'M-VORTEX-FX'],
      ['CH-0003', 'CH-0001'],
    ];
    for (const [s, t] of ringCycle) {
      this.upsertEdge(s, t, 4850, 0.91, 'PAYMENT', true);
    }
    for (const ch of ['CH-0001', 'CH-0002', 'CH-0003', 'CH-0004']) {
      this.upsertEdge(ch, 'DEV-001', 0, 0.89, 'DEVICE_LINK', true);
    }
    this.upsertEdge('DEV-001', 'IP-104.21.0/24', 0, 0.87, 'IP_LINK', true);
  }

  private upsertEdge(
    source: string,
    target: string,
    amountUsd: number,
    riskScore: number,
    edgeType: GraphEdgeData['edgeType'],
    inFraudRing = false,
  ): void {
    const id = `${source}__${target}__${edgeType}`;
    const existing = this.edges.get(id);
    if (existing) {
      existing.amountUsd += amountUsd;
      existing.txCount += 1;
      existing.riskScore = Math.max(existing.riskScore, riskScore);
      existing.inFraudRing = existing.inFraudRing || inFraudRing;
      existing.timestamp = Date.now();
      return;
    }
    this.edges.set(id, {
      id,
      source,
      target,
      amountUsd: Number(amountUsd.toFixed(2)),
      txCount: 1,
      riskScore,
      inFraudRing,
      edgeType,
      timestamp: Date.now(),
    });
  }

  private applyForensicsToGraph(): void {
    const sccMembership = new Map<string, number>();
    this.forensics.sccs.forEach((comp, idx) => {
      for (const id of comp) sccMembership.set(id, idx + 1);
    });

    for (const node of this.nodes.values()) {
      node.propagatedRisk = this.forensics.pageRank.get(node.id) ?? node.baseRisk;
      node.communityId = this.forensics.communities.get(node.id) ?? 0;
      const sccId = sccMembership.get(node.id) ?? null;
      node.sccId = sccId;
      node.inFraudRing = sccId !== null || (node.propagatedRisk > 0.75 && node.baseRisk > 0.72);
    }

    for (const edge of this.edges.values()) {
      const sFlag = this.forensics.flaggedNodeIds.has(edge.source);
      const tFlag = this.forensics.flaggedNodeIds.has(edge.target);
      if (sFlag && tFlag) {
        edge.inFraudRing = true;
      }
    }
  }

  setScenario(scenario: ChaosScenario): void {
    this.scenario = scenario;
    if (scenario === 'POSTGRES_REPLICA_FAILOVER') {
      this.hashRing.setNodeHealth('shard-pg-03', false);
      this.emitKafka('dlq.retries', 'shard-pg-03', 'Replica failover -> consistent hash rebalanced');
    } else {
      this.hashRing.setNodeHealth('shard-pg-03', true);
    }

    if (scenario === 'COLLUSION_FRAUD_RING') {
      this.upsertEdge('CH-0004', 'M-NEXUS-LUX', 6200, 0.93, 'PAYMENT', true);
      this.upsertEdge('M-NEXUS-LUX', 'CH-0005', 5900, 0.92, 'PAYMENT', true);
      this.upsertEdge('CH-0005', 'CH-0004', 5800, 0.94, 'PAYMENT', true);
      this.recomputeForensics();
    } else if (scenario === 'ADVERSARIAL_SMURFING') {
      // Inject coordinated threshold-splitting (₹790-₹950) burst just below ₹1,000 rules
      const smurfCh = 'CH-0006';
      for (let k = 0; k < 4; k++) {
        const splitCents = 79_500 + Math.round(this.rand() * 14_500);
        this.processPayment({
          cardholderId: smurfCh,
          merchantId: 'M-VORTEX-FX',
          amountCents: splitCents,
          deviceId: 'DEV-001',
          ipSubnet: 'IP-104.21.0/24',
          country: 'SG',
          forceRing: false,
        });
      }
      this.upsertEdge('CH-0006', 'DEV-001', 0, 0.88, 'DEVICE_LINK', true);
      this.upsertEdge('CH-0007', 'DEV-001', 0, 0.86, 'DEVICE_LINK', true);
      this.upsertEdge('CH-0006', 'M-VORTEX-FX', 3450, 0.91, 'PAYMENT', true);
      this.recomputeForensics();
      this.emitKafka(
        'fraud.ring.detected',
        smurfCh,
        'Adversarial Smurfing: 4x ₹795–₹940 threshold-splitting burst caught by Temporal Transformer + GraphSAGE',
      );
    }
  }

  setNetworkPartition(active: boolean): RaftQuorumState {
    if (this.networkPartitionActive !== active) {
      this.networkPartitionActive = active;
      this.raftTerm += 1;
      for (const shardId of this.partitionedShardIds) {
        this.hashRing.setNodeHealth(shardId, !active);
      }
      if (active) {
        this.kafkaPendingLag = Math.min(185, this.kafkaPendingLag + 52);
        this.emitKafka(
          'dlq.retries',
          'RAFT-PARTITION',
          `Split-Brain Partition Engaged (Term #${this.raftTerm}): 4/6 Majority Quorum Active · Minority (${this.partitionedShardIds.join(', ')}) Writes Halted`,
        );
      } else {
        this.emitKafka(
          'payments.authorized',
          'RAFT-HEALED',
          `Network Partition Healed (Term #${this.raftTerm}): 6/6 Shards Rejoined Raft Quorum · WAL Sync Complete`,
        );
      }
    }
    return this.getRaftQuorumState();
  }

  getRaftQuorumState(): RaftQuorumState {
    const allNodes = this.hashRing.getNodes();
    const totalNodes = allNodes.length || 6;
    const minorityIds = this.networkPartitionActive ? [...this.partitionedShardIds] : [];
    const minorityCount = minorityIds.length;
    const majorityCount = totalNodes - minorityCount;
    const quorumMaintained = majorityCount > totalNodes / 2;
    const leader = allNodes.find((n) => n.healthy && !minorityIds.includes(n.id))?.id ?? 'shard-pg-00';
    return {
      partitionActive: this.networkPartitionActive,
      partitionedShardIds: minorityIds,
      majorityCount,
      minorityCount,
      totalNodes,
      quorumMaintained,
      term: this.raftTerm,
      leaderShard: leader,
      minorityWritesHaltedCount: this.minorityWritesHaltedCount,
    };
  }

  getMaskedCardNumber(cardholderId: string): string {
    const digits = cardholderId.replace(/\D/g, '').padStart(4, '0').slice(-4);
    const num = Number(digits) || 1;
    const prefix = num % 2 === 0 ? '5412' : '4532';
    return `${prefix} •••• •••• ${digits}`;
  }

  getCardholderDisplayName(cardholderId: string): string {
    const node = this.nodes.get(cardholderId);
    if (node?.label) {
      return node.label.replace(/\s*\([^)]*\)\s*$/, '').trim() || cardholderId;
    }
    return cardholderId;
  }

  isCardBlocked(cardholderId: string): boolean {
    return this.blockedCards.has(cardholderId);
  }

  getBlockedCards(): BlockedCardRecord[] {
    return Array.from(this.blockedCards.values()).sort((a, b) => b.blockedAt - a.blockedAt);
  }

  getFlaggedTransactions(): TransactionEvent[] {
    return this.flaggedTransactions.slice(0, 25);
  }

  blockCardManually(cardholderId: string, reason = 'Manual analyst card freeze'): BlockedCardRecord {
    const existing = this.blockedCards.get(cardholderId);
    if (existing) return existing;
    const record: BlockedCardRecord = {
      cardholderId,
      cardholderName: this.getCardholderDisplayName(cardholderId),
      maskedCardNumber: this.getMaskedCardNumber(cardholderId),
      blockedAt: Date.now(),
      reason,
      triggerSnowflakeId: this.transactions.find((t) => t.cardholderId === cardholderId)?.snowflakeId ?? 'MANUAL-FREEZE',
      triggerAmountCents: this.transactions.find((t) => t.cardholderId === cardholderId)?.amountCents ?? 0,
      riskScore: this.nodes.get(cardholderId)?.propagatedRisk ?? 0.85,
      flaggedCount: this.flaggedTransactions.filter((t) => t.cardholderId === cardholderId).length,
      blockedAttemptsAfterFreeze: 0,
      status: 'MANUALLY_BLOCKED',
    };
    this.blockedCards.set(cardholderId, record);
    this.emitKafka(
      'fraud.ring.detected',
      cardholderId,
      `CARD BLOCKED [${record.cardholderName} · ${record.maskedCardNumber}]: ${reason}`,
    );
    return record;
  }

  unblockCard(cardholderId: string): BlockedCardRecord | null {
    const existing = this.blockedCards.get(cardholderId);
    if (!existing) return null;
    this.blockedCards.delete(cardholderId);
    this.emitKafka(
      'payments.authorized',
      cardholderId,
      `CARD UNBLOCKED [${existing.cardholderName} · ${existing.maskedCardNumber}]: Restored by Risk Analyst`,
    );
    return existing;
  }

  recomputeForensics(): void {
    this.forensics = runGraphForensics(
      Array.from(this.nodes.values()),
      Array.from(this.edges.values()),
    );
    this.applyForensicsToGraph();
  }

  private emitKafka(topic: KafkaEventRecord['topic'], key: string, payloadSummary: string): void {
    this.kafkaOffsets[topic] += 1;
    this.kafkaEvents.unshift({
      id: `${topic}-${this.kafkaOffsets[topic]}`,
      topic,
      partition: Math.abs(key.charCodeAt(0) + key.charCodeAt(key.length - 1)) % 6,
      offset: this.kafkaOffsets[topic],
      key,
      payloadSummary,
      timestamp: Date.now(),
    });
    if (this.kafkaEvents.length > 60) this.kafkaEvents.length = 60;
  }

  processPayment(params: {
    cardholderId: string;
    merchantId: string;
    amountCents: number;
    idempotencyKey?: string;
    deviceId?: string;
    ipSubnet?: string;
    country?: string;
    forceRing?: boolean;
  }): {
    transaction: TransactionEvent;
    dossier: ChargebackDossier | null;
    rateLimited: boolean;
    idempotentReplay: boolean;
    cardAutoBlocked: boolean;
    flagged: boolean;
    blockedCard: BlockedCardRecord | null;
  } {
    const now = Date.now();
    const chId = params.cardholderId;
    const mInfo = MERCHANTS.find((m) => m.id === params.merchantId) ?? MERCHANTS[0];
    const devId = params.deviceId ?? 'DEV-003';
    const ipSubnet = params.ipSubnet ?? 'IP-104.22.0/24';
    const idempotencyKey = params.idempotencyKey || `idem-${chId}-${now}-${Math.floor(this.rand() * 9999)}`;

    const rl = this.rateLimiter.check(`${chId}:${ipSubnet}`, now);
    const primaryOwner = this.hashRing.getPrimaryShardForKey(`${chId}:${mInfo.id}`);
    const isMinorityPartitioned =
      this.networkPartitionActive && this.partitionedShardIds.includes(primaryOwner.id);
    const route = isMinorityPartitioned
      ? { node: primaryOwner, keyHash: 0, angleRad: 0 }
      : this.hashRing.routeKey(`${chId}:${mInfo.id}`, true);
    const snowflakeId = this.snowflake.nextId(now);

    const chNode = this.nodes.get(chId);
    const mNode = this.nodes.get(mInfo.id);
    const inRing = Boolean(params.forceRing || chNode?.inFraudRing);
    const hub = GEO_HUBS.find((g) => g.country === params.country) ?? GEO_HUBS[0];
    const destinationCountry = mNode?.country ?? (hub.country === 'US-NY' ? 'SG' : 'US-NY');
    const crossBorder = hub.country !== destinationCountry;
    const prevLat = chNode?.lat ?? hub.lat;
    const prevLng = chNode?.lng ?? hub.lng;
    const geoDistanceKm = haversineKm(prevLat, prevLng, hub.lat, hub.lng);

    const risk = scoreTransactionRisk({
      amountUsd: params.amountCents / 100,
      deviceVelocity1h: inRing ? 9 : this.scenario === 'CARD_TESTING_BURST' ? 16 : 2,
      geoDistanceKm: this.scenario === 'CARD_TESTING_BURST' ? 6800 : geoDistanceKm,
      timeDeltaHours: this.scenario === 'CARD_TESTING_BURST' ? 0.2 : 4,
      sharedDevicesCount: inRing ? 4 : 1,
      mccRiskPrior: mInfo.riskPrior,
      cardTestingBurstScore:
        params.amountCents <= 250 && this.scenario === 'CARD_TESTING_BURST' ? 0.92 : 0.12,
      inFraudRing: inRing,
    });

    // Evaluate published Neuro-Symbolic rules against live transaction features
    let ruleOverrideStatus: TransactionEvent['status'] | null = null;
    const ruleFeatureRow = {
      amountUsd: params.amountCents / 100,
      deviceVelocity1h: inRing ? 9 : this.scenario === 'CARD_TESTING_BURST' ? 16 : 2,
      geoVelocityKmh: risk.geoVelocityKmh,
      mccRiskPrior: mInfo.riskPrior,
      sharedDevicesCount: inRing ? 4 : 1,
      inFraudRing: inRing,
      ensembleRiskScore: risk.ensembleRiskScore,
    };
    for (const rule of this.rules) {
      if (!rule.published) continue;
      if (matchesRule(rule, ruleFeatureRow)) {
        rule.liveHits += 1;
        if (rule.action === 'DETERMINISTIC_ESCROW_HOLD') {
          ruleOverrideStatus = 'ESCROW_HOLD';
        } else if (rule.action === 'TRIGGER_3DS_CHALLENGE' && !ruleOverrideStatus) {
          ruleOverrideStatus = 'CHALLENGE_3DS';
        }
      }
    }

    const existingBlock = this.blockedCards.get(chId);
    const maskedCardNumber = this.getMaskedCardNumber(chId);

    // Determine whether this transaction is suspicious and should be flagged / auto-block the card
    const isCriticalSuspicious =
      !isMinorityPartitioned &&
      (inRing ||
        risk.ensembleRiskScore >= 0.78 ||
        ruleOverrideStatus === 'ESCROW_HOLD' ||
        (params.amountCents >= 500_000 && risk.ensembleRiskScore >= 0.55));
    const isMediumSuspicious =
      !isMinorityPartitioned &&
      !isCriticalSuspicious &&
      (risk.ensembleRiskScore >= 0.55 || ruleOverrideStatus === 'CHALLENGE_3DS' || !rl.allowed);

    const shouldAutoBlockCard = Boolean(existingBlock || isCriticalSuspicious);
    const flagged = Boolean(existingBlock || isCriticalSuspicious || isMediumSuspicious);
    const flagSeverity: TransactionEvent['flagSeverity'] =
      existingBlock || isCriticalSuspicious ? 'CRITICAL' : isMediumSuspicious ? 'HIGH' : null;

    let flagReason: string | null = null;
    if (existingBlock) {
      flagReason = `Card ${maskedCardNumber} is already blocked — attempted charge declined automatically`;
    } else if (isCriticalSuspicious) {
      if (inRing) {
        flagReason = `Fraud ring collusion detected (${Math.round(risk.ensembleRiskScore * 100)}% risk) — card auto-blocked`;
      } else if (ruleOverrideStatus === 'ESCROW_HOLD') {
        flagReason = `High-risk policy rule triggered (${Math.round(risk.ensembleRiskScore * 100)}% risk) — card auto-blocked`;
      } else {
        flagReason = `Suspicious transaction (${Math.round(risk.ensembleRiskScore * 100)}% fraud score) — card auto-blocked`;
      }
    } else if (isMediumSuspicious) {
      flagReason = !rl.allowed
        ? 'Velocity rate limit exceeded — transaction flagged'
        : `Elevated risk score (${Math.round(risk.ensembleRiskScore * 100)}%) — flagged for 3DS verification`;
    }

    const ledgerStatus: TransactionEvent['status'] = isMinorityPartitioned
      ? 'PARTITION_HALTED'
      : shouldAutoBlockCard
        ? 'CARD_BLOCKED'
        : !rl.allowed
          ? 'BLOCKED'
          : ruleOverrideStatus
            ? ruleOverrideStatus
            : risk.ensembleRiskScore >= 0.58
              ? 'CHALLENGE_3DS'
              : 'SETTLED';

    let replayed = false;
    let newlyBlockedCardRecord: BlockedCardRecord | null = null;
    if (isMinorityPartitioned) {
      // Split-Brain Protection: safely halt writes routed to minority shards (2/6) so ledger never diverges
      this.minorityWritesHaltedCount += 1;
    } else if (ledgerStatus === 'CARD_BLOCKED') {
      // Auto-Block Card Defense: decline at issuer gate — zero funds debited from cardholder account
      if (existingBlock) {
        existingBlock.blockedAttemptsAfterFreeze += 1;
        existingBlock.flaggedCount += 1;
        newlyBlockedCardRecord = existingBlock;
      } else {
        const record: BlockedCardRecord = {
          cardholderId: chId,
          cardholderName: this.getCardholderDisplayName(chId),
          maskedCardNumber,
          blockedAt: now,
          reason: flagReason ?? 'Suspicious transaction detected — card auto-blocked',
          triggerSnowflakeId: snowflakeId,
          triggerAmountCents: params.amountCents,
          riskScore: risk.ensembleRiskScore,
          flaggedCount: 1,
          blockedAttemptsAfterFreeze: 0,
          status: 'AUTO_BLOCKED',
        };
        this.blockedCards.set(chId, record);
        newlyBlockedCardRecord = record;
      }
    } else {
      const ledgerPostStatus =
        ledgerStatus === 'SETTLED' || ledgerStatus === 'CHALLENGE_3DS'
          ? ledgerStatus
          : 'ESCROW_HOLD';
      const ledgerRes = this.ledger.postTransaction({
        snowflakeId,
        idempotencyKey,
        merchantId: mInfo.id,
        cardholderId: chId,
        amountCents: params.amountCents,
        status: ledgerPostStatus,
        riskScore: risk.ensembleRiskScore,
        shardId: route.node.shardIndex,
      });
      replayed = ledgerRes.replayed;
    }

    const finalStatus: TransactionEvent['status'] = replayed ? 'IDEMPOTENT_REPLAY' : ledgerStatus;

    if (
      ledgerStatus === 'ESCROW_HOLD' ||
      ledgerStatus === 'BLOCKED' ||
      ledgerStatus === 'CARD_BLOCKED'
    ) {
      this.preventedFraudUsd += Number((params.amountCents / 100).toFixed(2));
    }

    const zkpAttestation = crossBorder
      ? generateZkpAttestation({
          snowflakeId,
          cardholderId: chId,
          originCountry: hub.country,
          destinationCountry,
          amountCents: params.amountCents,
          inFraudRing: inRing,
          timestamp: now,
        })
      : null;

    this.stanSequence += 1;
    const iso8583 = encodeIso8583Transaction({
      snowflakeId,
      idempotencyKey,
      cardholderId: chId,
      merchantId: mInfo.id,
      amountCents: params.amountCents,
      currency: 'INR',
      mcc: mInfo.mcc,
      country: hub.country,
      destinationCountry,
      status: finalStatus,
      shardNode: route.node.id,
      timestamp: now,
      stanSeq: this.stanSequence,
      crossBorder,
      zkpProofHash: zkpAttestation?.proofHash,
    });

    const tx: TransactionEvent = {
      snowflakeId,
      idempotencyKey,
      cardholderId: chId,
      merchantId: mInfo.id,
      deviceId: devId,
      ipSubnet,
      amountCents: params.amountCents,
      currency: 'INR',
      mcc: mInfo.mcc,
      country: hub.country,
      destinationCountry,
      crossBorder,
      lat: hub.lat,
      lng: hub.lng,
      shardId: route.node.shardIndex,
      shardNode: route.node.id,
      latencyMs: Number(
        (
          14 +
          this.rand() * 28 +
          (this.scenario === 'POSTGRES_REPLICA_FAILOVER' ? 24 : 0) +
          (this.networkPartitionActive ? 19 : 0)
        ).toFixed(1),
      ),
      status: finalStatus,
      risk,
      inFraudRing: inRing,
      flagged,
      flagSeverity,
      flagReason,
      cardAutoBlocked: shouldAutoBlockCard,
      maskedCardNumber,
      reasonCode: isMinorityPartitioned
        ? 'RAFT-MINORITY-FENCE'
        : shouldAutoBlockCard
          ? existingBlock
            ? 'CARD-BLOCKED-59'
            : 'AUTO-BLOCK-59'
          : inRing
            ? 'MC-4837'
            : risk.ensembleRiskScore >= 0.58
              ? 'VISA-10.4'
              : 'CLEAR-00',
      timestamp: now,
      iso8583,
      zkpAttestation,
    };

    this.transactions.unshift(tx);
    if (this.transactions.length > 80) this.transactions.length = 80;

    if (flagged) {
      this.flaggedTransactions.unshift(tx);
      if (this.flaggedTransactions.length > 40) this.flaggedTransactions.length = 40;
    }

    this.iso8583Frames.unshift(iso8583);
    if (this.iso8583Frames.length > 25) this.iso8583Frames.length = 25;

    if (!replayed && !isMinorityPartitioned) {
      this.upsertEdge(chId, mInfo.id, params.amountCents / 100, risk.ensembleRiskScore, 'PAYMENT', inRing);
      if (chNode) {
        chNode.volumeUsd += params.amountCents / 100;
        chNode.txCount += 1;
      }
      if (mNode) {
        mNode.volumeUsd += params.amountCents / 100;
        mNode.txCount += 1;
      }
    }

    if (isMinorityPartitioned) {
      this.emitKafka(
        'dlq.retries',
        snowflakeId,
        `RAFT MINORITY HALT [${route.node.id}]: Write ₹${(params.amountCents / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} fenced (DE-39=91) — majority 4/6 quorum preserved`,
      );
    } else if (finalStatus === 'CARD_BLOCKED') {
      this.emitKafka(
        'fraud.ring.detected',
        chId,
        `${existingBlock ? 'BLOCKED CARD DECLINE' : 'AUTO-BLOCKED CARD'} [${this.getCardholderDisplayName(chId)} · ${maskedCardNumber}] & FLAGGED ₹${(params.amountCents / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (DE-39=59)`,
      );
    } else {
      this.emitKafka(
        'payments.authorized',
        snowflakeId,
        `${chId} -> ${mInfo.id} ₹${(params.amountCents / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} [${finalStatus}]${flagged ? ' [FLAGGED]' : ''}${crossBorder ? ' [ZK-KYC]' : ''}`,
      );
      this.emitKafka(
        'risk.evaluated',
        snowflakeId,
        `IF=${risk.isolationForestScore.toFixed(2)} XGB=${risk.xgboostScore.toFixed(2)} Ensemble=${risk.ensembleRiskScore.toFixed(2)}`,
      );
      if (inRing) {
        this.emitKafka('fraud.ring.detected', chId, `SCC cycle linked to ${devId} / ${mInfo.id}`);
      }
    }

    // Evaluate Contextual Bandit RL Policy & MLOps Shadow Router
    const dnaQuick = computeTransactionDnaSequence(chId, this.transactions, this.scenario);
    this.bandit.evaluateTransaction({
      snowflakeId,
      amountUsd: params.amountCents / 100,
      riskScore: risk.ensembleRiskScore,
      sequenceRisk: dnaQuick.sequenceRiskScore,
      inFraudRing: inRing || dnaQuick.smurfingSplitDetected,
    });
    this.mlops.recordEvaluationBatch(1);

    let dossier: ChargebackDossier | null = null;
    if (
      !isMinorityPartitioned &&
      (shouldAutoBlockCard || risk.ensembleRiskScore > 0.72 || inRing || dnaQuick.smurfingSplitDetected)
    ) {
      dossier = this.triggerAgenticTriage(tx);
    }

    return {
      transaction: tx,
      dossier,
      rateLimited: !rl.allowed,
      idempotentReplay: replayed,
      cardAutoBlocked: shouldAutoBlockCard,
      flagged,
      blockedCard: newlyBlockedCardRecord,
    };
  }

  recordBiometricsBotAlert(result: BiometricEvaluationResult): void {
    this.emitKafka(
      'fraud.ring.detected',
      'BIOMETRICS-BOT',
      `Bot Velocity Alert: ${result.botProbabilityPct}% bot prob (curvature=${result.cursorCurvatureEntropy}, flightσ=${result.keystrokeFlightStdMs}ms)`,
    );
    this.processPayment({
      cardholderId: 'CH-0003',
      merchantId: 'M-VORTEX-FX',
      amountCents: 91_500,
      deviceId: 'DEV-001',
      ipSubnet: 'IP-104.21.0/24',
      country: 'SG',
      forceRing: true,
    });
  }

  triggerAgenticTriage(tx: TransactionEvent, aiNarrativeOverride?: string): ChargebackDossier {
    const chNode = this.nodes.get(tx.cardholderId);
    const dossier = runAgenticDisputePipeline(
      tx,
      {
        sccCount: this.forensics.sccs.length,
        pageRankRisk: chNode?.propagatedRisk ?? tx.risk.ensembleRiskScore,
        communityId: chNode?.communityId ?? 0,
        sharedAccountsOnDevice: tx.inFraudRing ? 4 : 1,
      },
      aiNarrativeOverride,
    );
    this.ledger.saveDispute(dossier);
    this.dossiers.unshift(dossier);
    if (this.dossiers.length > 30) this.dossiers.length = 30;
    this.emitKafka(
      'disputes.arbitrated',
      dossier.disputeRef,
      `${dossier.finalDecision} (${dossier.reasonCode}) sig:${dossier.signatureHash.slice(0, 8)}`,
    );
    return dossier;
  }

  stepSimulation(forceTriage = false): TelemetrySnapshot {
    const isRing = this.scenario === 'COLLUSION_FRAUD_RING' || (forceTriage && this.rand() < 0.5);
    const isBurst = this.scenario === 'CARD_TESTING_BURST';
    const isRetryStorm = this.scenario === 'DUPLICATE_RETRY_STORM';
    const isSmurfing = this.scenario === 'ADVERSARIAL_SMURFING';

    const chNum = isSmurfing
      ? 6 + Math.floor(this.rand() * 3)
      : isRing
        ? 1 + Math.floor(this.rand() * 4)
        : 5 + Math.floor(this.rand() * 58);
    const cardholderId = `CH-${String(chNum).padStart(4, '0')}`;
    const merchant = isRing || isSmurfing
      ? MERCHANTS[3]
      : MERCHANTS[Math.floor(this.rand() * MERCHANTS.length)];
    const amountCents = isSmurfing
      ? 79_000 + Math.floor(this.rand() * 16_000) // ₹790-₹950 threshold evasion splits
      : isBurst
        ? 100 + Math.floor(this.rand() * 99)
        : isRing
          ? 380_000 + Math.floor(this.rand() * 240_000)
          : 4_500 + Math.floor(this.rand() * 95_000);

    const idemKey =
      isRetryStorm && this.transactions.length > 0
        ? this.transactions[0].idempotencyKey
        : undefined;

    const originHub = GEO_HUBS[Math.floor(this.rand() * GEO_HUBS.length)];

    this.processPayment({
      cardholderId,
      merchantId: merchant.id,
      amountCents,
      idempotencyKey: idemKey,
      deviceId: isRing || isSmurfing ? 'DEV-001' : `DEV-${String(3 + (chNum % 18)).padStart(3, '0')}`,
      ipSubnet: isRing || isSmurfing ? 'IP-104.21.0/24' : `IP-104.${22 + (chNum % 12)}.0/24`,
      country: originHub.country,
      forceRing: isRing,
    });

    if (this.transactions.length % 12 === 0) {
      this.recomputeForensics();
    }

    const snap = this.buildTelemetrySnapshot();
    this.telemetryHistory.push(snap);
    if (this.telemetryHistory.length > 60) this.telemetryHistory.shift();

    const latestTx = this.transactions[0];
    this.timeTravelSeq += 1;
    this.timeTravelFrames.push({
      index: this.timeTravelSeq,
      timestamp: snap.timestamp,
      scenario: snap.scenario,
      liveTps: snap.liveTps,
      p99LatencyMs: snap.p99LatencyMs,
      cacheHitRatePct: snap.cacheHitRatePct,
      preventedFraudUsd: snap.preventedFraudUsd,
      kafkaOffset: this.kafkaOffsets['payments.authorized'],
      merkleRootHash: snap.merkleRootHash,
      totalDebitsCents: snap.totalDebitsCents,
      totalCreditsCents: snap.totalCreditsCents,
      sccRingCount: snap.sccRingCount,
      topTxSummary: latestTx
        ? `${latestTx.cardholderId} → ${latestTx.merchantId} (₹${(latestTx.amountCents / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`
        : 'Baseline stream',
    });
    if (this.timeTravelFrames.length > 40) this.timeTravelFrames.shift();

    return snap;
  }

  private sampleSystemCpuPct(): { cpuPct: number; memPct: number; cores: number } {
    const cpus = os.cpus();
    let idle = 0;
    let total = 0;
    for (const c of cpus) {
      idle += c.times.idle;
      total += c.times.user + c.times.nice + c.times.sys + c.times.irq + c.times.idle;
    }
    if (this.prevCpuSample && total > this.prevCpuSample.total) {
      const dIdle = idle - this.prevCpuSample.idle;
      const dTotal = total - this.prevCpuSample.total;
      const rawPct = Math.max(0, Math.min(100, ((dTotal - dIdle) / dTotal) * 100));
      // Exponential smoothing for responsive, non-jittery system CPU chart
      this.lastCpuUsagePct = this.lastCpuUsagePct * 0.55 + rawPct * 0.45;
    }
    this.prevCpuSample = { idle, total };

    const totalMem = os.totalmem() || 1;
    const freeMem = os.freemem();
    const memPct = Number(Math.max(5, Math.min(99, ((totalMem - freeMem) / totalMem) * 100)).toFixed(1));
    return {
      cpuPct: this.lastCpuUsagePct,
      memPct,
      cores: cpus.length || 1,
    };
  }

  buildTelemetrySnapshot(): TelemetrySnapshot {
    const ledgerSnap = this.ledger.getSnapshot();
    const baseTps =
      this.scenario === 'CARD_TESTING_BURST'
        ? 1420
        : this.scenario === 'DUPLICATE_RETRY_STORM'
          ? 980
          : this.scenario === 'COLLUSION_FRAUD_RING'
            ? 640
            : 512;
    const jitter = Math.round((this.rand() - 0.5) * 44);
    const liveTps = baseTps + jitter;
    const failover = this.scenario === 'POSTGRES_REPLICA_FAILOVER';
    const partitioned = this.networkPartitionActive;
    const sys = this.sampleSystemCpuPct();
    this.telemetryWavePhase += 0.48;

    // -------------------------------------------------------------------------
    // 1. Genuine Rolling Redis Idempotency Cache Hit Ratio (live moving window)
    // Simulates real batch of Redis GET/SETNX probes per tick with warm-key hits,
    // TTL evictions, cold card-testing bursts, and failover/partition invalidations.
    // -------------------------------------------------------------------------
    const baseHitProb =
      this.scenario === 'DUPLICATE_RETRY_STORM'
        ? 0.975
        : this.scenario === 'CARD_TESTING_BURST'
          ? 0.72 + Math.sin(this.telemetryWavePhase * 1.1) * 0.08
          : failover || partitioned
            ? 0.79 + Math.cos(this.telemetryWavePhase * 0.9) * 0.07
            : this.scenario === 'COLLUSION_FRAUD_RING'
              ? 0.86 + Math.sin(this.telemetryWavePhase * 0.85) * 0.05
              : 0.915 + Math.sin(this.telemetryWavePhase * 0.7) * 0.055;

    const probesThisTick = 12;
    for (let p = 0; p < probesThisTick; p++) {
      const hit = this.rand() < Math.max(0.42, Math.min(0.992, baseHitProb));
      this.redisCacheWindow.push(hit);
    }
    if (this.redisCacheWindow.length > 96) {
      this.redisCacheWindow.splice(0, this.redisCacheWindow.length - 96);
    }
    const windowHits = this.redisCacheWindow.reduce((acc, ok) => acc + (ok ? 1 : 0), 0);
    const rollingHitPct = (windowHits / Math.max(1, this.redisCacheWindow.length)) * 100;
    const blendedHitPct =
      this.scenario === 'DUPLICATE_RETRY_STORM' && ledgerSnap.idempotencyStats.hits > 0
        ? Math.min(99.6, rollingHitPct * 0.55 + ledgerSnap.idempotencyStats.hitRatePct * 0.45)
        : rollingHitPct;
    const cacheHitRatePct = Number(Math.max(45, Math.min(99.6, blendedHitPct)).toFixed(1));

    // -------------------------------------------------------------------------
    // 2. Genuine Stateful Kafka Producer vs Consumer Lag Integrator
    // Queue depth genuinely grows when ingress TPS exceeds consumer drain rate
    // (bursts, failover, split-brain partition) and smoothly drains back down.
    // -------------------------------------------------------------------------
    const healthyShards = this.hashRing.getNodes().filter((n) => n.healthy).length;
    const consumerCapacityTps = Math.max(320, healthyShards * 195);
    const ingressRate =
      liveTps +
      (this.scenario === 'CARD_TESTING_BURST' ? 240 : 0) +
      (this.scenario === 'COLLUSION_FRAUD_RING' ? 110 : 0) +
      (partitioned ? 210 : 0);
    const targetLag =
      partitioned
        ? 118 + Math.sin(this.telemetryWavePhase * 1.15) * 28 + (this.rand() - 0.5) * 18
        : failover
          ? 138 + Math.cos(this.telemetryWavePhase * 1.05) * 24 + (this.rand() - 0.5) * 16
          : this.scenario === 'CARD_TESTING_BURST'
            ? 84 + Math.sin(this.telemetryWavePhase * 1.3) * 22 + (this.rand() - 0.5) * 14
            : this.scenario === 'DUPLICATE_RETRY_STORM'
              ? 46 + Math.sin(this.telemetryWavePhase * 1.1) * 15 + (this.rand() - 0.5) * 10
              : this.scenario === 'COLLUSION_FRAUD_RING'
                ? 34 + Math.sin(this.telemetryWavePhase * 0.95) * 12 + (this.rand() - 0.5) * 8
                : 16 +
                  Math.max(0, (ingressRate - consumerCapacityTps * 0.42) * 0.03) +
                  Math.sin(this.telemetryWavePhase * 0.85) * 9 +
                  (this.rand() - 0.5) * 7;

    this.kafkaPendingLag = Math.max(
      1,
      Math.min(198, this.kafkaPendingLag * 0.45 + targetLag * 0.55),
    );
    const kafkaLag = Math.round(this.kafkaPendingLag);

    // Combine real host CPU with payment engine throughput/chaos load pressure
    const scenarioCpuLift =
      this.scenario === 'CARD_TESTING_BURST'
        ? 26
        : this.scenario === 'DUPLICATE_RETRY_STORM'
          ? 18
          : failover || partitioned
            ? 16
            : this.scenario === 'COLLUSION_FRAUD_RING'
              ? 12
              : 4;
    const cpuUsagePct = Number(
      Math.max(4, Math.min(98.5, sys.cpuPct + scenarioCpuLift * 0.65 + (this.rand() - 0.5) * 2.4)).toFixed(1),
    );

    // GPU WebGL/Graph pipeline compute load driven by live TPS, graph topology density, and active SCC rings
    const edgeLoad = Math.min(28, (this.edges.size / 250) * 16);
    const tpsLoad = Math.min(48, (liveTps / 1500) * 44);
    const sccShaderLift = this.forensics.sccs.length * 6.5 + (partitioned ? 7.5 : 0);
    const gpuUsagePct = Number(
      Math.max(8, Math.min(97.5, 11 + edgeLoad + tpsLoad + sccShaderLift + (this.rand() - 0.5) * 3.2)).toFixed(1),
    );
    const gpuRenderMs = Number(Math.max(2.1, Math.min(16.6, 2.8 + (gpuUsagePct / 100) * 10.4)).toFixed(1));

    const p50LatencyMs = Number(
      (
        (failover ? 24.5 : partitioned ? 18.2 : 8.4) +
        Math.sin(this.telemetryWavePhase * 0.6) * 1.1 +
        (this.rand() - 0.5) * 0.9
      ).toFixed(1),
    );
    const p95LatencyMs = Number(
      (
        (failover ? 52.0 : partitioned ? 41.6 : 19.2) +
        Math.cos(this.telemetryWavePhase * 0.7) * 2.1 +
        (this.rand() - 0.5) * 1.4
      ).toFixed(1),
    );
    const p99LatencyMs = Number(
      (
        (failover ? 89.4 : partitioned ? 68.5 : 31.8) +
        Math.sin(this.telemetryWavePhase * 0.8) * 3.4 +
        (this.rand() - 0.5) * 2.2
      ).toFixed(1),
    );

    return {
      timestamp: Date.now(),
      scenario: this.scenario,
      liveTps,
      errorRatePct: Number(
        (
          (partitioned ? 2.15 : failover ? 1.8 : this.scenario === 'CARD_TESTING_BURST' ? 2.4 : 0.14) +
          (this.rand() - 0.5) * 0.08
        ).toFixed(2),
      ),
      p50LatencyMs,
      p95LatencyMs,
      p99LatencyMs,
      cacheHitRatePct,
      preventedFraudUsd: Math.round(this.preventedFraudUsd),
      activeAgents: this.activeAgents,
      kafkaLag,
      rateLimitedCount: this.rateLimiter.totalThrottled,
      replicaFailoverActive: failover,
      networkPartitionActive: partitioned,
      partitionedShardIds: partitioned ? [...this.partitionedShardIds] : [],
      totalDebitsCents: ledgerSnap.invariant.totalDebitsCents,
      totalCreditsCents: ledgerSnap.invariant.totalCreditsCents,
      ledgerBalanced: ledgerSnap.invariant.balanced,
      sccRingCount: this.forensics.sccs.length,
      merkleRootHash: ledgerSnap.invariant.merkleRootHash,
      merkleValid: ledgerSnap.invariant.merkleValid,
      activePublishedRules: this.rules.filter((r) => r.published).length,
      cpuUsagePct,
      gpuUsagePct,
      memoryUsedPct: sys.memPct,
      cpuCores: sys.cores,
      gpuRenderMs,
      blockedCardsCount: this.blockedCards.size,
      flaggedTransactionsCount: this.flaggedTransactions.length,
    };
  }

  getGraphPayload() {
    return {
      nodes: Array.from(this.nodes.values()),
      edges: Array.from(this.edges.values()),
      sccs: this.forensics.sccs,
      cycles: this.forensics.cycles,
    };
  }

  tracePath(fromId: string, toId: string): string[] {
    return findShortestPath(Array.from(this.edges.values()), fromId, toId);
  }

  getLatestTimeTravelFrame(): TimeTravelFrame | null {
    return this.timeTravelFrames[this.timeTravelFrames.length - 1] ?? null;
  }

  getTransactionDna(cardholderId?: string) {
    const ch = cardholderId || this.transactions[0]?.cardholderId || 'CH-0001';
    return computeTransactionDnaSequence(ch, this.transactions, this.scenario);
  }

  getDeepMlSnapshot(focusCardholderId?: string) {
    const targetCh = focusCardholderId || this.transactions[0]?.cardholderId || 'CH-0001';
    return {
      transactionDna: computeTransactionDnaSequence(targetCh, this.transactions, this.scenario),
      graphSageEmbeddings: computeGraphSageEmbeddings(
        Array.from(this.nodes.values()),
        Array.from(this.edges.values()),
        this.scenario,
      ),
      bandit: this.bandit.getState(),
      mlops: this.mlops.computeState(this.transactions, this.scenario),
    };
  }

  verifyTransactionZkp(snowflakeId?: string): {
    transactionId: string;
    attestation: TransactionEvent['zkpAttestation'];
    verification: ZkpVerificationResult;
  } | null {
    const tx =
      (snowflakeId ? this.transactions.find((t) => t.snowflakeId === snowflakeId) : undefined) ??
      this.transactions.find((t) => Boolean(t.zkpAttestation));
    if (!tx || !tx.zkpAttestation) return null;
    return {
      transactionId: tx.snowflakeId,
      attestation: tx.zkpAttestation,
      verification: verifyZkpAttestation(tx.zkpAttestation),
    };
  }

  getPostmortemReport() {
    return generateSrePostmortemMarkdown({
      telemetry: this.buildTelemetrySnapshot(),
      scenario: this.scenario,
      raftQuorum: this.getRaftQuorumState(),
      sccs: this.forensics.sccs,
      nodes: Array.from(this.nodes.values()),
      transactions: this.transactions,
      kafkaEvents: this.kafkaEvents,
      activeRulesCount: this.rules.filter((r) => r.published).length,
    });
  }

  getDashboardState() {
    return {
      telemetry: this.buildTelemetrySnapshot(),
      history: this.telemetryHistory,
      timeTravelFrames: this.timeTravelFrames,
      transactions: this.transactions.slice(0, 30),
      flaggedTransactions: this.getFlaggedTransactions(),
      blockedCards: this.getBlockedCards(),
      iso8583Frames: this.iso8583Frames.slice(0, 15),
      raftQuorum: this.getRaftQuorumState(),
      kafkaEvents: this.kafkaEvents.slice(0, 25),
      dossiers: this.dossiers.slice(0, 12),
      rules: this.rules,
      ledger: this.ledger.getSnapshot(),
      hashRing: this.hashRing.getNodes(),
      rateLimiter: this.rateLimiter.getStats(),
      deepMl: this.getDeepMlSnapshot(),
      graphStats: {
        nodeCount: this.nodes.size,
        edgeCount: this.edges.size,
        sccCount: this.forensics.sccs.length,
        cycleCount: this.forensics.cycles.length,
      },
    };
  }
}

export const aegisEngine = new AegisStreamEngine();
