import test from 'node:test';
import assert from 'node:assert/strict';
import { SnowflakeGenerator } from './snowflake';
import { HybridRateLimiter } from './rateLimiter';
import { ConsistentHashRing } from './consistentHash';
import {
  computePersonalizedPageRank,
  detectLouvainCommunities,
  findShortestPath,
  findTarjanSCCs,
} from './graphForensics';
import { scoreTransactionRisk } from './mlScorer';
import { AcidLedgerSimulator } from './ledgerSimulator';
import { arbitrateBoundedAutonomy, runAgenticDisputePipeline } from './agenticWarRoom';

test('SnowflakeGenerator produces monotonic unique 64-bit IDs and decodes fields', () => {
  const gen = new SnowflakeGenerator(3, 7);
  const fixedTs = 1765000000000;
  const id1 = gen.nextId(fixedTs);
  const id2 = gen.nextId(fixedTs);
  assert.ok(BigInt(id2) > BigInt(id1));
  const decoded = SnowflakeGenerator.decode(id2);
  assert.equal(decoded.datacenterId, 3);
  assert.equal(decoded.workerId, 7);
  assert.equal(decoded.sequence, 1);
  assert.equal(decoded.timestampMs, fixedTs);
});

test('HybridRateLimiter enforces Token Bucket and Sliding Window Log thresholds', () => {
  const limiter = new HybridRateLimiter({
    capacity: 3,
    refillPerSec: 1,
    windowMs: 10_000,
    windowMaxRequests: 5,
  });
  const now = 100_000;
  assert.equal(limiter.check('ip-1', now).allowed, true);
  assert.equal(limiter.check('ip-1', now + 10).allowed, true);
  assert.equal(limiter.check('ip-1', now + 20).allowed, true);
  const blocked = limiter.check('ip-1', now + 30);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.strategy, 'TOKEN_BUCKET');
});

test('ConsistentHashRing routes deterministically and fails over when shard goes down', () => {
  const ring = new ConsistentHashRing(32);
  const first = ring.routeKey('CH-0001:M-APEX-CLOUD');
  const second = ring.routeKey('CH-0001:M-APEX-CLOUD');
  assert.equal(first.node.id, second.node.id);

  ring.setNodeHealth(first.node.id, false);
  const failover = ring.routeKey('CH-0001:M-APEX-CLOUD');
  assert.notEqual(failover.node.id, first.node.id);
  assert.equal(failover.node.healthy, true);
});

test('Graph Forensics detects Tarjan SCC wash ring, propagates PageRank, and finds shortest path', () => {
  const nodes = ['A', 'B', 'C', 'D', 'E'];
  const edges = [
    { source: 'A', target: 'B' },
    { source: 'B', target: 'C' },
    { source: 'C', target: 'A' },
    { source: 'C', target: 'D' },
    { source: 'D', target: 'E' },
  ];
  const sccs = findTarjanSCCs(nodes, edges);
  assert.equal(sccs.length, 1);
  assert.deepEqual(new Set(sccs[0]), new Set(['A', 'B', 'C']));

  const pr = computePersonalizedPageRank(nodes, edges, new Map([['A', 1.0]]));
  assert.ok((pr.get('B') ?? 0) > (pr.get('E') ?? 0));

  const communities = detectLouvainCommunities(nodes, edges);
  assert.equal(communities.size, 5);

  const path = findShortestPath(edges, 'A', 'E');
  assert.deepEqual(path, ['A', 'C', 'D', 'E']);
});

test('ML Anomaly Scorer computes calibrated ensemble risk and SHAP drivers', () => {
  const clean = scoreTransactionRisk({
    amountUsd: 42,
    deviceVelocity1h: 1,
    geoDistanceKm: 10,
    timeDeltaHours: 12,
    sharedDevicesCount: 1,
    mccRiskPrior: 0.15,
    cardTestingBurstScore: 0.05,
    inFraudRing: false,
  });
  const risky = scoreTransactionRisk({
    amountUsd: 4800,
    deviceVelocity1h: 12,
    geoDistanceKm: 7400,
    timeDeltaHours: 0.4,
    sharedDevicesCount: 5,
    mccRiskPrior: 0.8,
    cardTestingBurstScore: 0.1,
    inFraudRing: true,
  });
  assert.ok(risky.ensembleRiskScore > 0.8);
  assert.ok(clean.ensembleRiskScore < 0.45);
  assert.equal(risky.shapDrivers.length, 4);
});

test('AcidLedgerSimulator maintains SUM(debits) == SUM(credits) and idempotency replay', () => {
  const ledger = new AcidLedgerSimulator();
  const r1 = ledger.postTransaction({
    snowflakeId: '100001',
    idempotencyKey: 'idem-abc-123',
    merchantId: 'M-APEX-CLOUD',
    cardholderId: 'CH-0010',
    amountCents: 10_000,
    status: 'SETTLED',
    riskScore: 0.12,
    shardId: 0,
  });
  assert.equal(r1.replayed, false);
  assert.equal(r1.status, 201);

  const r2 = ledger.postTransaction({
    snowflakeId: '100002',
    idempotencyKey: 'idem-abc-123',
    merchantId: 'M-APEX-CLOUD',
    cardholderId: 'CH-0010',
    amountCents: 10_000,
    status: 'SETTLED',
    riskScore: 0.12,
    shardId: 0,
  });
  assert.equal(r2.replayed, true);
  assert.equal(r2.conflict, false);

  const r3 = ledger.postTransaction({
    snowflakeId: '100003',
    idempotencyKey: 'idem-abc-123',
    merchantId: 'M-APEX-CLOUD',
    cardholderId: 'CH-0010',
    amountCents: 25_000,
    status: 'SETTLED',
    riskScore: 0.12,
    shardId: 0,
  });
  assert.equal(r3.conflict, true);
  assert.equal(r3.status, 409);

  const snap = ledger.getSnapshot();
  assert.equal(snap.invariant.balanced, true);
  assert.equal(snap.invariant.totalDebitsCents, 10_000);
  assert.equal(snap.invariant.totalCreditsCents, 10_000);
  assert.equal(snap.invariant.merkleValid, true);
  assert.equal(snap.invariant.merkleRootHash.length, 64);

  // Simulate 50 concurrent identical requests under one Idempotency-Key
  let commits = 0;
  let replays = 0;
  for (let i = 0; i < 50; i++) {
    const out = ledger.postTransaction({
      snowflakeId: String(200000 + i),
      idempotencyKey: 'storm-key-50x',
      merchantId: 'M-APEX-CLOUD',
      cardholderId: 'CH-0010',
      amountCents: 5_000,
      status: 'SETTLED',
      riskScore: 0.1,
      shardId: 1,
    });
    if (out.replayed) replays += 1;
    else commits += 1;
  }
  assert.equal(commits, 1);
  assert.equal(replays, 49);
  assert.equal(ledger.totalDebitsCents, 15_000);
  assert.equal(ledger.verifyMerkleChain(), true);
});

test('Bounded Autonomy Arbitrator enforces invariant rules over high-risk transactions', () => {
  const escrow = arbitrateBoundedAutonomy({
    ensembleRiskScore: 0.91,
    isolationForestScore: 0.88,
    xgboostScore: 0.93,
    inFraudRing: true,
    amountCents: 240_000,
    geoVelocityKmh: 120,
  });
  assert.equal(escrow.action, 'DETERMINISTIC_ESCROW_HOLD');

  const dossier = runAgenticDisputePipeline(
    {
      snowflakeId: '9988776655',
      idempotencyKey: 'idem-test',
      cardholderId: 'CH-0001',
      merchantId: 'M-VORTEX-FX',
      deviceId: 'DEV-001',
      ipSubnet: 'IP-104.21.0/24',
      amountCents: 450_000,
      currency: 'USD',
      mcc: '6051',
      country: 'SG',
      lat: 1.35,
      lng: 103.81,
      shardId: 0,
      shardNode: 'shard-pg-01',
      latencyMs: 18,
      status: 'ESCROW_HOLD',
      risk: scoreTransactionRisk({
        amountUsd: 4500,
        deviceVelocity1h: 9,
        geoDistanceKm: 120,
        timeDeltaHours: 2,
        sharedDevicesCount: 4,
        mccRiskPrior: 0.78,
        cardTestingBurstScore: 0.1,
        inFraudRing: true,
      }),
      inFraudRing: true,
      flagged: true,
      flagSeverity: 'CRITICAL',
      flagReason: 'High risk escrow hold test',
      cardAutoBlocked: true,
      maskedCardNumber: '4532 •••• •••• 0001',
      reasonCode: 'MC-4837',
      timestamp: Date.now(),
    },
    { sccCount: 1, pageRankRisk: 0.92, communityId: 2, sharedAccountsOnDevice: 4 },
  );
  assert.equal(dossier.steps.length, 5);
  assert.equal(dossier.finalDecision, 'DETERMINISTIC_ESCROW_HOLD');
});
