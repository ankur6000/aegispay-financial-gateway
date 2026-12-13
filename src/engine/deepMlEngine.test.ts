import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ContextualBanditEngine,
  MlOpsGovernanceEngine,
  computeGraphSageEmbeddings,
  computeTransactionDnaSequence,
  scoreBiometricsTelemetry,
} from './deepMlEngine.ts';
import { AegisStreamEngine } from './streamEngine.ts';

test('Transaction DNA Transformer detects Adversarial Smurfing threshold-splitting and normalizes attention weights', () => {
  const engine = new AegisStreamEngine();
  engine.setScenario('ADVERSARIAL_SMURFING');
  const dna = computeTransactionDnaSequence('CH-0006', engine.transactions, 'ADVERSARIAL_SMURFING');

  assert.equal(dna.events.length, 8);
  const weightSum = dna.events.reduce((acc, ev) => acc + ev.attentionWeight, 0);
  assert.ok(Math.abs(weightSum - 1) < 0.02, `Attention weights should sum to ~1, got ${weightSum}`);
  assert.equal(dna.smurfingSplitDetected, true);
  assert.ok(dna.sequenceRiskScore > 0.65, 'Smurfing sequence should yield high risk score');
});

test('Inductive GraphSAGE projects nodes into 2D latent manifold with neighborhood aggregation breakdown', () => {
  const engine = new AegisStreamEngine();
  const points = computeGraphSageEmbeddings(
    Array.from(engine.nodes.values()),
    Array.from(engine.edges.values()),
    'COLLUSION_FRAUD_RING',
  );
  assert.ok(points.length >= 100);
  const fraudManifold = points.filter((p) => p.cluster === 'FRAUD_MANIFOLD');
  const legitCluster = points.filter((p) => p.cluster === 'LEGITIMATE');
  assert.ok(fraudManifold.length >= 4, 'Should project SCC collusion nodes into crimson fraud manifold');
  assert.ok(legitCluster.length >= 40, 'Should project legitimate nodes into cohesive cyan cluster');
  for (const pt of fraudManifold) {
    assert.ok(pt.x > 0.25, 'Fraud manifold points should lie past the positive latent boundary');
  }
});

test('Contextual Bandit RL Optimizer shifts thresholds and net retained revenue with Business Risk Appetite', () => {
  const bandit = new ContextualBanditEngine();
  const growth = bandit.setRiskAppetite(10);
  const strict = bandit.setRiskAppetite(95);
  assert.equal(growth.appetiteLabel, 'Growth / Low Friction');
  assert.equal(strict.appetiteLabel, 'Strict Zero-Loss');
  assert.ok(strict.thresholds.stepUpCutoff < growth.thresholds.stepUpCutoff);
  assert.ok(strict.fraudLossPreventedUsd > growth.fraudLossPreventedUsd);
});

test('Behavioral Biometrics Classifier distinguishes synthetic bot trajectories from organic human curves', () => {
  const botPts = Array.from({ length: 14 }, (_, i) => ({ x: 20 + i * 25, y: 120, t: i * 12 }));
  const botRes = scoreBiometricsTelemetry({
    points: botPts,
    dwellMs: [12, 12, 12, 12, 12, 12],
    flightMs: [12, 12, 12, 12, 12],
  });
  assert.equal(botRes.classification, 'HEADLESS_BOT_DETECTED');
  assert.ok(botRes.botProbabilityPct >= 75);

  const humanPts = Array.from({ length: 18 }, (_, i) => ({
    x: 20 + i * 14 + Math.sin(i * 0.9) * 18,
    y: 120 + Math.cos(i * 0.7) * 26,
    t: i * 38 + (i % 3) * 19,
  }));
  const humanRes = scoreBiometricsTelemetry({
    points: humanPts,
    dwellMs: [78, 114, 62, 136, 94, 83],
    flightMs: [145, 220, 92, 310, 178],
  });
  assert.equal(humanRes.classification, 'HUMAN_VERIFIED');
  assert.ok(humanRes.humanProbabilityPct >= 65);
});

test('MLOps PSI Drift Monitor spikes on Adversarial Smurfing and Model Promotion audits production swap', () => {
  const engine = new AegisStreamEngine();
  const mlops = new MlOpsGovernanceEngine();
  const baseState = mlops.computeState(engine.transactions, 'NORMAL_TRAFFIC');
  assert.equal(baseState.overallStatus, 'STABLE');
  assert.equal(baseState.activeProductionModelId, 'v2.4-champion');

  engine.setScenario('ADVERSARIAL_SMURFING');
  const driftState = mlops.computeState(engine.transactions, 'ADVERSARIAL_SMURFING');
  assert.ok(driftState.overallPsi > baseState.overallPsi);

  mlops.promoteChallenger(driftState.overallPsi);
  const promotedState = mlops.computeState(engine.transactions, 'ADVERSARIAL_SMURFING');
  assert.equal(promotedState.activeProductionModelId, 'v3.0-challenger');
  assert.ok(promotedState.deploymentLog.length >= 2);
});
