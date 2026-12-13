import assert from 'node:assert/strict';
import test from 'node:test';
import {
  backtestRuleOnDataset,
  computeCounterfactualBoundary,
  generateHistoricalDataset,
  parsePolicyLocally,
} from './ruleEngine.ts';

test('generateHistoricalDataset builds deterministic 5,000-event dataset with realistic fraud prevalence', () => {
  const ds = generateHistoricalDataset(5000);
  assert.equal(ds.length, 5000);
  const fraudCount = ds.filter((r) => r.isActualFraud).length;
  assert.ok(fraudCount > 150 && fraudCount < 600, `Unexpected fraud count: ${fraudCount}`);
});

test('parsePolicyLocally + backtestRuleOnDataset evaluates Caught Fraud ($) and False Positive (%) accurately', () => {
  const ds = generateHistoricalDataset(5000);
  const parsed = parsePolicyLocally(
    'Hold payments above $1,500 when geo velocity exceeds 900 km/h',
  );
  assert.equal(parsed.action, 'DETERMINISTIC_ESCROW_HOLD');
  assert.ok(parsed.conditions.length >= 2);

  const report = backtestRuleOnDataset(parsed, ds);
  assert.equal(report.evaluatedCount, 5000);
  assert.ok(report.caughtFraudUsd > 50_000, `Expected significant caught fraud USD, got ${report.caughtFraudUsd}`);
  assert.ok(report.falsePositivePct < 5, `Expected low false positive rate, got ${report.falsePositivePct}%`);
  assert.ok(report.precisionPct > 80, `Expected high precision, got ${report.precisionPct}%`);
});

test('computeCounterfactualBoundary identifies decision tier and actionable flip boundary', () => {
  const highRisk = computeCounterfactualBoundary({
    amountUsd: 4200,
    deviceVelocity1h: 10,
    geoDistanceKm: 4800,
    timeDeltaHours: 0.5,
    sharedDevicesCount: 4,
    mccRiskPrior: 0.78,
    cardTestingBurstScore: 0.1,
    inFraudRing: false,
  });
  assert.equal(highRisk.currentDecision, 'DETERMINISTIC_ESCROW_HOLD');
  assert.ok(highRisk.flipSummary.includes('flip') || highRisk.flipSummary.includes('cross'));

  const lowRisk = computeCounterfactualBoundary({
    amountUsd: 120,
    deviceVelocity1h: 1,
    geoDistanceKm: 15,
    timeDeltaHours: 4,
    sharedDevicesCount: 1,
    mccRiskPrior: 0.16,
    cardTestingBurstScore: 0.05,
    inFraudRing: false,
  });
  assert.equal(lowRisk.currentDecision, 'AUTO_SETTLE');
  assert.ok(lowRisk.currentScore < 0.45);
});
