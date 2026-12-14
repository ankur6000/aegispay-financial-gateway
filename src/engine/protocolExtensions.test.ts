import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildIso8583Bitmaps,
  decodeIso8583HexHeader,
  encodeIso8583Transaction,
  generateZkpAttestation,
  verifyZkpAttestation,
} from './protocolExtensions.ts';
import { AegisStreamEngine } from './streamEngine.ts';

test('ISO 8583 bitmap encoder sets bit 1 and encodes primary + secondary bitmaps accurately', () => {
  const { primaryBitmapHex, secondaryBitmapHex, activeBitList } = buildIso8583Bitmaps([
    3, 4, 7, 11, 18, 32, 38, 39, 49, 70, 128,
  ]);
  assert.equal(primaryBitmapHex.length, 16);
  assert.equal(secondaryBitmapHex.length, 16);
  assert.ok(activeBitList.includes(1), 'Bit 1 must be set when secondary bitmap bits > 64 exist');
  assert.ok(activeBitList.includes(3) && activeBitList.includes(4) && activeBitList.includes(39));
  assert.ok(activeBitList.includes(70) && activeBitList.includes(128));
});

test('ISO 8583 MTI 0200 and 0210 wire frames encode and decode cleanly alongside JSON payload', () => {
  const pair = encodeIso8583Transaction({
    snowflakeId: '9876543210123456',
    idempotencyKey: 'idem-iso-test-01',
    cardholderId: 'CH-0008',
    merchantId: 'M-APEX-CLOUD',
    amountCents: 24950,
    currency: 'USD',
    mcc: '5734',
    country: 'UK',
    destinationCountry: 'SG',
    status: 'SETTLED',
    shardNode: 'shard-pg-01',
    timestamp: Date.UTC(2026, 5, 15, 14, 30, 45),
    stanSeq: 123456,
    crossBorder: true,
    zkpProofHash: '0xabc123',
  });

  const decodedReq = decodeIso8583HexHeader(pair.request0200.rawHex);
  const decodedResp = decodeIso8583HexHeader(pair.response0210.rawHex);
  assert.equal(decodedReq.mti, '0200');
  assert.equal(decodedResp.mti, '0210');
  assert.equal(decodedResp.primaryBitmapHex, pair.response0210.primaryBitmapHex);
  assert.equal(decodedResp.secondaryBitmapHex, pair.response0210.secondaryBitmapHex);
  assert.ok(decodedResp.activeBits.includes(38), '0210 must include DE-38 Auth ID');
  assert.ok(decodedResp.activeBits.includes(39), '0210 must include DE-39 Response Code');

  const de4 = pair.response0210.fields.find((f) => f.de === 4);
  const de39 = pair.response0210.fields.find((f) => f.de === 39);
  assert.equal(de4?.rawValue, '000000024950');
  assert.equal(de39?.rawValue, '00');
  assert.equal(pair.jsonPayload['isoResponseCode'], '00');
});

test('ZK-KYC Groth16 attestation verifies mathematically and rejects tampering with zero PII exposed', () => {
  const att = generateZkpAttestation({
    snowflakeId: '112233445566',
    cardholderId: 'CH-0009',
    originCountry: 'DE',
    destinationCountry: 'SG',
    amountCents: 18500,
    inFraudRing: false,
    timestamp: Date.now(),
  });

  const verified = verifyZkpAttestation(att);
  assert.equal(verified.valid, true);
  assert.equal(verified.piiExposed, false);
  assert.equal(verified.proofBindingOk, true);
  assert.equal(verified.pairingCheckOk, true);

  const tampered = { ...att, commitment: '0x' + 'f'.repeat(64) };
  const tamperedRes = verifyZkpAttestation(tampered);
  assert.equal(tamperedRes.valid, false);
  assert.equal(tamperedRes.proofBindingOk, false);
});

test('Split-Brain Network Partition halts minority shard writes while majority maintains Raft quorum and ACID balance', () => {
  const engine = new AegisStreamEngine();
  const quorum = engine.setNetworkPartition(true);
  assert.equal(quorum.partitionActive, true);
  assert.equal(quorum.majorityCount, 4);
  assert.equal(quorum.minorityCount, 2);
  assert.equal(quorum.quorumMaintained, true);

  for (let i = 0; i < 24; i++) {
    engine.stepSimulation(false);
  }
  const afterQuorum = engine.getRaftQuorumState();
  assert.ok(afterQuorum.minorityWritesHaltedCount > 0, 'Minority partition must safely halt writes');
  const ledgerSnap = engine.ledger.getSnapshot();
  assert.equal(ledgerSnap.invariant.balanced, true, 'SUM(DEBITS) === SUM(CREDITS) must hold during partition');
  assert.equal(ledgerSnap.invariant.merkleValid, true);

  const healed = engine.setNetworkPartition(false);
  assert.equal(healed.partitionActive, false);
  assert.equal(healed.majorityCount, 6);
});

test('Live Redis Hit & Kafka Lag telemetry genuinely vary across ticks and SRE postmortem renders complete Markdown', () => {
  const engine = new AegisStreamEngine();
  const cacheVals = new Set<number>();
  const lagVals = new Set<number>();

  for (let i = 0; i < 12; i++) {
    const snap = engine.stepSimulation(false);
    cacheVals.add(snap.cacheHitRatePct);
    lagVals.add(snap.kafkaLag);
  }

  assert.ok(cacheVals.size >= 3, `Expected Redis Hit ratio to move dynamically, got ${Array.from(cacheVals).join(',')}`);
  assert.ok(lagVals.size >= 3, `Expected Kafka Lag to move dynamically, got ${Array.from(lagVals).join(',')}`);

  const report = engine.getPostmortemReport();
  assert.ok(report.filename.endsWith('.md'));
  assert.ok(report.markdown.includes('AegisPay — Automated SRE Incident Postmortem'));
  assert.ok(report.markdown.includes('SHA-256 Merkle Chain Integrity'));
  assert.ok(report.markdown.includes('Zero-Knowledge Compliance Attestations'));
});
