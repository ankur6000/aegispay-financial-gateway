import type { PaymentAction } from './types.ts';
import { scoreTransactionRisk, type ScoringFeatures } from './mlScorer.ts';

export type RuleField =
  | 'amountUsd'
  | 'deviceVelocity1h'
  | 'geoVelocityKmh'
  | 'mccRiskPrior'
  | 'sharedDevicesCount'
  | 'inFraudRing'
  | 'ensembleRiskScore';

export type RuleOperator = '>' | '>=' | '<' | '<=' | '==' | '!=';

export interface RuleCondition {
  field: RuleField;
  operator: RuleOperator;
  value: number | boolean;
}

export interface HistoricalEventRecord {
  id: string;
  amountUsd: number;
  deviceVelocity1h: number;
  geoVelocityKmh: number;
  mccRiskPrior: number;
  sharedDevicesCount: number;
  inFraudRing: boolean;
  ensembleRiskScore: number;
  isActualFraud: boolean;
  merchantMcc: string;
  country: string;
}

export interface RuleBacktestReport {
  evaluatedCount: number;
  matchedCount: number;
  caughtFraudCount: number;
  caughtFraudUsd: number;
  totalFraudUsd: number;
  falsePositiveCount: number;
  falsePositivePct: number;
  precisionPct: number;
  recallPct: number;
  sampleMatches: Array<{
    id: string;
    amountUsd: number;
    geoVelocityKmh: number;
    isActualFraud: boolean;
  }>;
}

export interface CompiledPolicyRule {
  id: string;
  name: string;
  naturalLanguage: string;
  combinator: 'AND' | 'OR';
  conditions: RuleCondition[];
  action: PaymentAction;
  rationale: string;
  compiledBy: 'gemini' | 'symbolic-compiler';
  published: boolean;
  liveHits: number;
  createdAt: number;
  backtest: RuleBacktestReport;
}

/**
 * Deterministic 5,000-event historical payment corpus for instant rule backtesting.
 */
export function generateHistoricalDataset(count = 5000): HistoricalEventRecord[] {
  let seed = 42019;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  const mccs = [
    { mcc: '5734', prior: 0.22 },
    { mcc: '5944', prior: 0.48 },
    { mcc: '6051', prior: 0.78 },
    { mcc: '4829', prior: 0.72 },
    { mcc: '5816', prior: 0.56 },
    { mcc: '7372', prior: 0.16 },
  ];
  const countries = ['SG', 'US-NY', 'UK', 'DE', 'JP', 'US-SF'];

  const records: HistoricalEventRecord[] = [];
  for (let i = 0; i < count; i++) {
    const roll = rand();
    const isFraud = roll < 0.068; // ~6.8% fraud prevalence in historical dispute archive
    const mccEntry = isFraud
      ? mccs[2 + Math.floor(rand() * 3)]
      : mccs[Math.floor(rand() * mccs.length)];

    const inFraudRing = isFraud ? rand() < 0.44 : rand() < 0.004;
    const deviceVelocity1h = isFraud
      ? 4 + Math.floor(rand() * 14)
      : 1 + Math.floor(rand() * 4);
    const geoVelocityKmh = isFraud
      ? Math.round(650 + rand() * 5200)
      : Math.round(10 + rand() * 380);
    const sharedDevicesCount = inFraudRing
      ? 3 + Math.floor(rand() * 5)
      : isFraud
        ? 1 + Math.floor(rand() * 4)
        : 1;
    const amountUsd = isFraud
      ? Number((650 + rand() * 6800).toFixed(2))
      : Number((18 + rand() * 1650).toFixed(2));

    const scored = scoreTransactionRisk({
      amountUsd,
      deviceVelocity1h,
      geoDistanceKm: geoVelocityKmh * 0.5,
      timeDeltaHours: 0.5,
      sharedDevicesCount,
      mccRiskPrior: mccEntry.prior,
      cardTestingBurstScore: isFraud && amountUsd < 50 ? 0.9 : 0.1,
      inFraudRing,
    });

    records.push({
      id: `HIST-${String(i + 1).padStart(5, '0')}`,
      amountUsd,
      deviceVelocity1h,
      geoVelocityKmh,
      mccRiskPrior: mccEntry.prior,
      sharedDevicesCount,
      inFraudRing,
      ensembleRiskScore: scored.ensembleRiskScore,
      isActualFraud: isFraud,
      merchantMcc: mccEntry.mcc,
      country: countries[i % countries.length],
    });
  }
  return records;
}

export function evaluateCondition(
  cond: RuleCondition,
  record: Record<RuleField, number | boolean>,
): boolean {
  const actual = record[cond.field];
  if (typeof cond.value === 'boolean' || typeof actual === 'boolean') {
    const aBool = Boolean(actual);
    const vBool = Boolean(cond.value);
    return cond.operator === '!=' ? aBool !== vBool : aBool === vBool;
  }
  const aNum = Number(actual);
  const vNum = Number(cond.value);
  switch (cond.operator) {
    case '>':
      return aNum > vNum;
    case '>=':
      return aNum >= vNum;
    case '<':
      return aNum < vNum;
    case '<=':
      return aNum <= vNum;
    case '==':
      return Math.abs(aNum - vNum) < 1e-6;
    case '!=':
      return Math.abs(aNum - vNum) >= 1e-6;
    default:
      return false;
  }
}

export function matchesRule(
  rule: Pick<CompiledPolicyRule, 'combinator' | 'conditions'>,
  record: Record<RuleField, number | boolean>,
): boolean {
  if (rule.conditions.length === 0) return false;
  if (rule.combinator === 'OR') {
    return rule.conditions.some((c) => evaluateCondition(c, record));
  }
  return rule.conditions.every((c) => evaluateCondition(c, record));
}

export function backtestRuleOnDataset(
  rule: Pick<CompiledPolicyRule, 'combinator' | 'conditions'>,
  dataset: HistoricalEventRecord[],
): RuleBacktestReport {
  let matchedCount = 0;
  let caughtFraudCount = 0;
  let caughtFraudUsd = 0;
  let totalFraudCount = 0;
  let totalFraudUsd = 0;
  let totalLegitCount = 0;
  let falsePositiveCount = 0;
  const sampleMatches: RuleBacktestReport['sampleMatches'] = [];

  for (const row of dataset) {
    if (row.isActualFraud) {
      totalFraudCount += 1;
      totalFraudUsd += row.amountUsd;
    } else {
      totalLegitCount += 1;
    }

    if (matchesRule(rule, row)) {
      matchedCount += 1;
      if (sampleMatches.length < 6) {
        sampleMatches.push({
          id: row.id,
          amountUsd: row.amountUsd,
          geoVelocityKmh: row.geoVelocityKmh,
          isActualFraud: row.isActualFraud,
        });
      }
      if (row.isActualFraud) {
        caughtFraudCount += 1;
        caughtFraudUsd += row.amountUsd;
      } else {
        falsePositiveCount += 1;
      }
    }
  }

  const falsePositivePct =
    totalLegitCount > 0 ? Number(((falsePositiveCount / totalLegitCount) * 100).toFixed(2)) : 0;
  const precisionPct =
    matchedCount > 0 ? Number(((caughtFraudCount / matchedCount) * 100).toFixed(1)) : 0;
  const recallPct =
    totalFraudCount > 0 ? Number(((caughtFraudCount / totalFraudCount) * 100).toFixed(1)) : 0;

  return {
    evaluatedCount: dataset.length,
    matchedCount,
    caughtFraudCount,
    caughtFraudUsd: Math.round(caughtFraudUsd),
    totalFraudUsd: Math.round(totalFraudUsd),
    falsePositiveCount,
    falsePositivePct,
    precisionPct,
    recallPct,
    sampleMatches,
  };
}

/**
 * Deterministic symbolic fallback parser for natural-language risk policies.
 */
export function parsePolicyLocally(naturalLanguage: string): {
  name: string;
  combinator: 'AND' | 'OR';
  conditions: RuleCondition[];
  action: PaymentAction;
  rationale: string;
} {
  const text = naturalLanguage.trim();
  const lower = text.toLowerCase();
  const conditions: RuleCondition[] = [];

  const amtMatch =
    lower.match(/[₹$]\s*([\d,]+(?:\.\d+)?)/) ||
    lower.match(/(?:above|over|exceeds|>=?)\s*([\d,]+)\s*(?:inr|rupees?|rs\.?|usd|dollars?)?/);
  if (amtMatch) {
    const val = Number(amtMatch[1].replace(/,/g, ''));
    if (Number.isFinite(val) && val > 0) {
      conditions.push({ field: 'amountUsd', operator: '>=', value: val });
    }
  }

  const geoMatch = lower.match(/(\d{3,5})\s*(?:km\/h|kmh|kph)/);
  if (geoMatch || lower.includes('geo') || lower.includes('impossible travel')) {
    conditions.push({
      field: 'geoVelocityKmh',
      operator: '>=',
      value: geoMatch ? Number(geoMatch[1]) : 900,
    });
  }

  const velMatch = lower.match(/(\d{1,2})\s*(?:tx\/hr|tx\/h|velocity|attempts)/);
  if (velMatch || lower.includes('velocity') || lower.includes('burst')) {
    conditions.push({
      field: 'deviceVelocity1h',
      operator: '>=',
      value: velMatch ? Number(velMatch[1]) : 6,
    });
  }

  if (lower.includes('ring') || lower.includes('scc') || lower.includes('collusion') || lower.includes('wash')) {
    conditions.push({ field: 'inFraudRing', operator: '==', value: true });
  }

  if (lower.includes('shared device') || lower.includes('synthetic')) {
    conditions.push({ field: 'sharedDevicesCount', operator: '>=', value: 3 });
  }

  if (lower.includes('crypto') || lower.includes('mcc') || lower.includes('high-risk') || lower.includes('digital asset')) {
    conditions.push({ field: 'mccRiskPrior', operator: '>=', value: 0.65 });
  }

  if (conditions.length === 0) {
    conditions.push({ field: 'ensembleRiskScore', operator: '>=', value: 0.72 });
  }

  const combinator: 'AND' | 'OR' =
    lower.includes(' or ') && !lower.includes(' and ') ? 'OR' : 'AND';

  let action: PaymentAction = 'DETERMINISTIC_ESCROW_HOLD';
  if (lower.includes('3ds') || lower.includes('challenge') || lower.includes('step-up')) {
    action = 'TRIGGER_3DS_CHALLENGE';
  } else if (lower.includes('escalate') || lower.includes('analyst') || lower.includes('review')) {
    action = 'ESCALATE_TO_HUMAN_ANALYST';
  } else if (lower.includes('settle') || lower.includes('allow')) {
    action = 'AUTO_SETTLE';
  }

  const shortName =
    text.length > 42 ? `${text.slice(0, 40).trim()}…` : text || 'Custom Risk Policy';

  return {
    name: `Policy: ${shortName}`,
    combinator,
    conditions,
    action,
    rationale: `Compiled ${conditions.length} predicate(s) with ${combinator} logic enforcing ${action}.`,
  };
}

export interface CounterfactualResult {
  currentScore: number;
  currentDecision: 'AUTO_SETTLE' | 'TRIGGER_3DS_CHALLENGE' | 'DETERMINISTIC_ESCROW_HOLD';
  flipSummary: string;
  distanceToBoundary: number;
  targetThreshold: number;
}

/**
 * Computes live counterfactual decision boundary for interactive "What-If" sliders.
 */
export function computeCounterfactualBoundary(features: ScoringFeatures): CounterfactualResult {
  const scored = scoreTransactionRisk(features);
  const currentScore = scored.ensembleRiskScore;
  const currentDecision: CounterfactualResult['currentDecision'] =
    currentScore >= 0.72
      ? 'DETERMINISTIC_ESCROW_HOLD'
      : currentScore >= 0.45
        ? 'TRIGGER_3DS_CHALLENGE'
        : 'AUTO_SETTLE';

  const targetThreshold = currentScore >= 0.72 ? 0.72 : 0.45;
  const distanceToBoundary = Number(Math.abs(currentScore - targetThreshold).toFixed(3));

  if (currentDecision === 'AUTO_SETTLE') {
    // Find minimum device velocity or geo distance that flips AUTO_SETTLE -> CHALLENGE
    let velNeeded: number | null = null;
    for (let v = features.deviceVelocity1h + 1; v <= 20; v++) {
      if (scoreTransactionRisk({ ...features, deviceVelocity1h: v }).ensembleRiskScore >= 0.45) {
        velNeeded = v;
        break;
      }
    }
    const flipSummary =
      velNeeded !== null
        ? `Increasing Device Velocity to ≥ ${velNeeded} tx/hr flips AUTO_SETTLE → TRIGGER_3DS_CHALLENGE.`
        : `Raising MCC risk or adding a shared-device link crosses the 0.45 challenge boundary.`;
    return { currentScore, currentDecision, flipSummary, distanceToBoundary, targetThreshold };
  }

  // High or medium risk: find minimal single-feature reduction to drop decision tier
  const targetGoal = currentDecision === 'DETERMINISTIC_ESCROW_HOLD' ? 0.719 : 0.449;
  const nextLabel =
    currentDecision === 'DETERMINISTIC_ESCROW_HOLD' ? 'TRIGGER_3DS_CHALLENGE' : 'AUTO_SETTLE';

  for (let v = Math.max(0, features.deviceVelocity1h - 1); v >= 0; v--) {
    if (scoreTransactionRisk({ ...features, deviceVelocity1h: v }).ensembleRiskScore <= targetGoal) {
      return {
        currentScore,
        currentDecision,
        flipSummary: `Reduce Device Velocity to ≤ ${v} tx/hr to flip ${currentDecision} → ${nextLabel}.`,
        distanceToBoundary,
        targetThreshold,
      };
    }
  }

  for (let km = Math.max(0, Math.round(features.geoDistanceKm) - 200); km >= 0; km -= 200) {
    if (scoreTransactionRisk({ ...features, geoDistanceKm: km }).ensembleRiskScore <= targetGoal) {
      return {
        currentScore,
        currentDecision,
        flipSummary: `Reduce Geo-Travel Distance to ≤ ${km.toLocaleString()} km to flip ${currentDecision} → ${nextLabel}.`,
        distanceToBoundary,
        targetThreshold,
      };
    }
  }

  return {
    currentScore,
    currentDecision,
    flipSummary: `Requires lowering both Device Velocity (< 3 tx/hr) and Geo-Distance (< 500 km) to cross below ${targetThreshold.toFixed(2)}.`,
    distanceToBoundary,
    targetThreshold,
  };
}
