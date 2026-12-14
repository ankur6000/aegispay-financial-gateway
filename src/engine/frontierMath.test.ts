import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CausalDagEngine,
  MlDsaLatticeEngine,
  NashWarGameEngine,
  SpectralSonarEngine,
  computeOllivierRicciGraph,
  computeRadix2FFT,
} from './frontierMath.ts';
import type { GraphEdgeData, GraphNodeData } from './types.ts';

test('Ollivier-Ricci curvature distinguishes dense clusters (+) from mule bridges (-)', () => {
  const mkNode = (id: string, inFraudRing = false): GraphNodeData => ({
    id,
    label: id,
    kind: 'CARDHOLDER',
    volumeUsd: 1000,
    txCount: 5,
    baseRisk: inFraudRing ? 0.9 : 0.1,
    propagatedRisk: inFraudRing ? 0.9 : 0.1,
    communityId: 1,
    inFraudRing,
    sccId: inFraudRing ? 1 : null,
    country: 'IN',
    lat: 19.076,
    lng: 72.8777,
    x: 0,
    y: 0,
  });

  const nodes: GraphNodeData[] = [
    mkNode('A'),
    mkNode('B'),
    mkNode('C'),
    mkNode('M1', true),
    mkNode('M2', true),
  ];

  const edges: GraphEdgeData[] = [
    { id: 'eAB', source: 'A', target: 'B', amountUsd: 500, txCount: 1, riskScore: 0.05, inFraudRing: false, edgeType: 'PAYMENT', timestamp: 1 },
    { id: 'eBC', source: 'B', target: 'C', amountUsd: 500, txCount: 1, riskScore: 0.05, inFraudRing: false, edgeType: 'PAYMENT', timestamp: 2 },
    { id: 'eAC', source: 'A', target: 'C', amountUsd: 500, txCount: 1, riskScore: 0.05, inFraudRing: false, edgeType: 'PAYMENT', timestamp: 3 },
    { id: 'eBridge', source: 'C', target: 'M1', amountUsd: 42000, txCount: 1, riskScore: 0.92, inFraudRing: true, edgeType: 'PAYMENT', timestamp: 4 },
    { id: 'eMule', source: 'M1', target: 'M2', amountUsd: 42000, txCount: 1, riskScore: 0.95, inFraudRing: true, edgeType: 'PAYMENT', timestamp: 5 },
  ];

  const summary = computeOllivierRicciGraph(nodes, edges);
  const clusterCurv = summary.edges.get('eAB')!.curvature;
  const bridgeCurv = summary.edges.get('eBridge')!.curvature;

  assert.ok(clusterCurv >= 0.15 && clusterCurv <= 0.85, `Expected positive cluster κ, got ${clusterCurv}`);
  assert.ok(bridgeCurv <= -0.2 && bridgeCurv >= -0.95, `Expected negative bridge κ, got ${bridgeCurv}`);
  assert.equal(summary.edges.get('eBridge')!.isBottleneck, true);
  assert.ok(summary.bottleneckCount >= 1);
});

test('NashWarGameEngine maintains probability simplex & responds to red-team perturbation', () => {
  const nash = new NashWarGameEngine();
  const initial = nash.getSnapshot();
  const sumR = initial.redProbs.reduce((a, b) => a + b, 0);
  const sumB = initial.blueProbs.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sumR - 1) < 1e-6);
  assert.ok(Math.abs(sumB - 1) < 1e-6);

  const shocked = nash.perturbRedTeam('CARD_TESTING_BURST');
  assert.equal(shocked.perturbationEnergy, 1);
  assert.ok(shocked.redProbs[1] > 0.6);

  let latest = shocked;
  for (let i = 0; i < 40; i++) {
    latest = nash.step();
  }
  assert.ok(latest.perturbationEnergy < shocked.perturbationEnergy);
  assert.ok(latest.iteration > shocked.iteration);
});

test('SpectralSonarEngine & Radix-2 FFT detect injected 4 Hz periodic botnet harmonic', () => {
  const sonar = new SpectralSonarEngine();
  const baseline = sonar.pushTick();
  assert.equal(baseline.bins.length, 64);

  sonar.injectBotnetPulse(128);
  let spiked = baseline;
  for (let i = 0; i < 96; i++) {
    spiked = sonar.pushTick();
  }

  assert.equal(spiked.botnetHarmonicDetected, true);
  assert.ok(spiked.dominantHz >= 3.5 && spiked.dominantHz <= 4.5, `Expected ~4 Hz dominant frequency, got ${spiked.dominantHz}`);

  // Direct pure sine at 4 Hz (32 Hz sample rate => 8 samples/period)
  const samples = Array.from({ length: 128 }, (_, n) => Math.sin((2 * Math.PI * 4 * n) / 32));
  const fft = computeRadix2FFT(samples);
  assert.ok(fft[16] > 0.5, `Expected strong bin 16 (4 Hz) magnitude, got ${fft[16]}`);
});

test('CausalDagEngine severs incoming confounder edges under Pearl do(X) operator', () => {
  const dag = new CausalDagEngine();
  const baseEval = dag.evaluate();
  assert.equal(baseEval.severedEdges.size, 0);

  const doEval = dag.setIntervention('Foreign_IP_Subnet', 'HIGH');
  assert.equal(doEval.severedEdges.has('VIP_Travel_History->Foreign_IP_Subnet'), true);
  assert.notEqual(doEval.observationalFraudProb, doEval.interventionalFraudProb);
  assert.ok(doEval.nodeValues.Foreign_IP_Subnet > 0.9);
});

test('MlDsaLatticeEngine emits NIST Level 3 receipt and notifies shockwave listeners', () => {
  const lattice = new MlDsaLatticeEngine();
  lattice.setHybridMode(true);
  let receivedId = '';
  const unsubscribe = lattice.onShockwave((receipt) => {
    receivedId = receipt.id;
  });

  const receipt = lattice.signHighValueSettlement({
    snowflakeId: 'TX-90001-INR',
    amountRs: 185000,
  });

  assert.equal(receipt.latticeDim, '256x5');
  assert.equal(receipt.quantumSecurity, 'NIST Level 3');
  assert.ok(receipt.verifyTimeMs >= 0.35 && receipt.verifyTimeMs <= 0.50);
  assert.equal(receivedId, receipt.id);
  unsubscribe();
});
