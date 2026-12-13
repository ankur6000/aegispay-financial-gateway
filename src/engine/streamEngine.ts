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
import type {
  ChaosScenario,
  ChargebackDossier,
  GraphEdgeData,
  GraphNodeData,
  KafkaEventRecord,
  TelemetrySnapshot,
  TransactionEvent,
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
  { id: 'M-APEX-CLOUD', label: 'Apex Cloud Compute', mcc: '5734', riskPrior: 0.22 },
  { id: 'M-NEXUS-LUX', label: 'Nexus Luxury Retail', mcc: '5944', riskPrior: 0.45 },
  { id: 'M-STRATOS-AIR', label: 'Stratos Airlines', mcc: '4511', riskPrior: 0.28 },
  { id: 'M-VORTEX-FX', label: 'Vortex Digital Assets', mcc: '6051', riskPrior: 0.78 },
  { id: 'M-ORBIT-GAME', label: 'Orbit Micro-Credits', mcc: '5816', riskPrior: 0.56 },
  { id: 'M-VELO-EX', label: 'Velo Cross-Border', mcc: '4829', riskPrior: 0.72 },
  { id: 'M-SOLAR-PAY', label: 'Solaris SaaS Hub', mcc: '7372', riskPrior: 0.16 },
  { id: 'M-KINETIC-POS', label: 'Kinetic Hardware', mcc: '5045', riskPrior: 0.34 },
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

  scenario: ChaosScenario = 'NORMAL_TRAFFIC';
  nodes = new Map<string, GraphNodeData>();
  edges = new Map<string, GraphEdgeData>();
  transactions: TransactionEvent[] = [];
  kafkaEvents: KafkaEventRecord[] = [];
  dossiers: ChargebackDossier[] = [];
  forensics: ForensicsReport;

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
  private rngSeed = 1337;

  constructor() {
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
      this.nodes.set(id, {
        id,
        label: `Cardholder ${id}`,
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
    }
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
  } {
    const now = Date.now();
    const chId = params.cardholderId;
    const mInfo = MERCHANTS.find((m) => m.id === params.merchantId) ?? MERCHANTS[0];
    const devId = params.deviceId ?? 'DEV-003';
    const ipSubnet = params.ipSubnet ?? 'IP-104.22.0/24';
    const idempotencyKey = params.idempotencyKey || `idem-${chId}-${now}-${Math.floor(this.rand() * 9999)}`;

    const rl = this.rateLimiter.check(`${chId}:${ipSubnet}`, now);
    const route = this.hashRing.routeKey(`${chId}:${mInfo.id}`, true);
    const snowflakeId = this.snowflake.nextId(now);

    const chNode = this.nodes.get(chId);
    const inRing = Boolean(params.forceRing || chNode?.inFraudRing);
    const hub = GEO_HUBS.find((g) => g.country === params.country) ?? GEO_HUBS[0];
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

    const ledgerStatus: TransactionEvent['status'] = !rl.allowed
      ? 'BLOCKED'
      : inRing || risk.ensembleRiskScore >= 0.85
        ? 'ESCROW_HOLD'
        : risk.ensembleRiskScore >= 0.58
          ? 'CHALLENGE_3DS'
          : 'SETTLED';

    const ledgerPostStatus = ledgerStatus === 'SETTLED' || ledgerStatus === 'CHALLENGE_3DS' ? ledgerStatus : 'ESCROW_HOLD';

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

    const finalStatus: TransactionEvent['status'] = ledgerRes.replayed
      ? 'IDEMPOTENT_REPLAY'
      : ledgerStatus;

    if (ledgerStatus === 'ESCROW_HOLD' || ledgerStatus === 'BLOCKED') {
      this.preventedFraudUsd += Number((params.amountCents / 100).toFixed(2));
    }

    const tx: TransactionEvent = {
      snowflakeId,
      idempotencyKey,
      cardholderId: chId,
      merchantId: mInfo.id,
      deviceId: devId,
      ipSubnet,
      amountCents: params.amountCents,
      currency: 'USD',
      mcc: mInfo.mcc,
      country: hub.country,
      lat: hub.lat,
      lng: hub.lng,
      shardId: route.node.shardIndex,
      shardNode: route.node.id,
      latencyMs: Number((14 + this.rand() * 28 + (this.scenario === 'POSTGRES_REPLICA_FAILOVER' ? 24 : 0)).toFixed(1)),
      status: finalStatus,
      risk,
      inFraudRing: inRing,
      reasonCode: inRing ? 'MC-4837' : risk.ensembleRiskScore >= 0.58 ? 'VISA-10.4' : 'CLEAR-00',
      timestamp: now,
    };

    this.transactions.unshift(tx);
    if (this.transactions.length > 80) this.transactions.length = 80;

    if (!ledgerRes.replayed) {
      this.upsertEdge(chId, mInfo.id, params.amountCents / 100, risk.ensembleRiskScore, 'PAYMENT', inRing);
      if (chNode) {
        chNode.volumeUsd += params.amountCents / 100;
        chNode.txCount += 1;
      }
      const mNode = this.nodes.get(mInfo.id);
      if (mNode) {
        mNode.volumeUsd += params.amountCents / 100;
        mNode.txCount += 1;
      }
    }

    this.emitKafka(
      'payments.authorized',
      snowflakeId,
      `${chId} -> ${mInfo.id} $${(params.amountCents / 100).toFixed(2)} [${finalStatus}]`,
    );
    this.emitKafka(
      'risk.evaluated',
      snowflakeId,
      `IF=${risk.isolationForestScore.toFixed(2)} XGB=${risk.xgboostScore.toFixed(2)} Ensemble=${risk.ensembleRiskScore.toFixed(2)}`,
    );
    if (inRing) {
      this.emitKafka('fraud.ring.detected', chId, `SCC cycle linked to ${devId} / ${mInfo.id}`);
    }

    let dossier: ChargebackDossier | null = null;
    if (risk.ensembleRiskScore > 0.72 || inRing) {
      dossier = this.triggerAgenticTriage(tx);
    }

    return {
      transaction: tx,
      dossier,
      rateLimited: !rl.allowed,
      idempotentReplay: ledgerRes.replayed,
    };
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

    const chNum = isRing ? 1 + Math.floor(this.rand() * 4) : 5 + Math.floor(this.rand() * 58);
    const cardholderId = `CH-${String(chNum).padStart(4, '0')}`;
    const merchant = isRing
      ? MERCHANTS[3]
      : MERCHANTS[Math.floor(this.rand() * MERCHANTS.length)];
    const amountCents = isBurst
      ? 100 + Math.floor(this.rand() * 99)
      : isRing
        ? 380_000 + Math.floor(this.rand() * 240_000)
        : 4_500 + Math.floor(this.rand() * 95_000);

    const idemKey =
      isRetryStorm && this.transactions.length > 0
        ? this.transactions[0].idempotencyKey
        : undefined;

    this.processPayment({
      cardholderId,
      merchantId: merchant.id,
      amountCents,
      idempotencyKey: idemKey,
      deviceId: isRing ? 'DEV-001' : `DEV-${String(3 + (chNum % 18)).padStart(3, '0')}`,
      ipSubnet: isRing ? 'IP-104.21.0/24' : `IP-104.${22 + (chNum % 12)}.0/24`,
      country: isBurst ? GEO_HUBS[Math.floor(this.rand() * GEO_HUBS.length)].country : 'SG',
      forceRing: isRing,
    });

    if (this.transactions.length % 12 === 0) {
      this.recomputeForensics();
    }

    const snap = this.buildTelemetrySnapshot();
    this.telemetryHistory.push(snap);
    if (this.telemetryHistory.length > 60) this.telemetryHistory.shift();
    return snap;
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
    const failover = this.scenario === 'POSTGRES_REPLICA_FAILOVER';

    return {
      timestamp: Date.now(),
      scenario: this.scenario,
      liveTps: baseTps + jitter,
      errorRatePct: failover ? 1.8 : this.scenario === 'CARD_TESTING_BURST' ? 2.4 : 0.14,
      p50LatencyMs: failover ? 24.5 : 8.4,
      p95LatencyMs: failover ? 52.0 : 19.2,
      p99LatencyMs: failover ? 89.4 : 31.8,
      cacheHitRatePct:
        this.scenario === 'DUPLICATE_RETRY_STORM'
          ? Math.max(82.4, ledgerSnap.idempotencyStats.hitRatePct)
          : 96.4,
      preventedFraudUsd: Math.round(this.preventedFraudUsd),
      activeAgents: this.activeAgents,
      kafkaLag: failover ? 148 : this.scenario === 'CARD_TESTING_BURST' ? 74 : 4,
      rateLimitedCount: this.rateLimiter.totalThrottled,
      replicaFailoverActive: failover,
      totalDebitsCents: ledgerSnap.invariant.totalDebitsCents,
      totalCreditsCents: ledgerSnap.invariant.totalCreditsCents,
      ledgerBalanced: ledgerSnap.invariant.balanced,
      sccRingCount: this.forensics.sccs.length,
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

  getDashboardState() {
    return {
      telemetry: this.buildTelemetrySnapshot(),
      history: this.telemetryHistory,
      transactions: this.transactions.slice(0, 30),
      kafkaEvents: this.kafkaEvents.slice(0, 25),
      dossiers: this.dossiers.slice(0, 12),
      ledger: this.ledger.getSnapshot(),
      hashRing: this.hashRing.getNodes(),
      rateLimiter: this.rateLimiter.getStats(),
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
