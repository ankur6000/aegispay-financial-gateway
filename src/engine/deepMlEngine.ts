import type {
  ChaosScenario,
  GraphEdgeData,
  GraphNodeData,
  TransactionEvent,
} from './types.ts';

// ============================================================================
// 1. Sequential "Transaction DNA" Transformer & Self-Attention Heatmap
// ============================================================================
export interface SequenceDnaEvent {
  index: number;
  snowflakeId: string;
  timestamp: number;
  amountUsd: number;
  mcc: string;
  merchantId: string;
  deviceId: string;
  deltaSecFromPrev: number;
  attentionWeight: number; // 0..1, sums to 1 across the 8 events
  tag: 'NORMAL' | 'PROBE_PING' | 'SMURF_SPLIT' | 'BURST_SPIKE' | 'DEVICE_SWITCH';
}

export interface TransactionDnaAnalysis {
  cardholderId: string;
  events: SequenceDnaEvent[];
  interArrivalEntropy: number; // 0..1 (lower = robotic/coordinated cadence)
  amountAcceleration: number; // ratio of recent vs baseline spend
  probeToBurstDetected: boolean;
  smurfingSplitDetected: boolean;
  sequenceRiskScore: number; // 0..1
  peakAttentionIndex: number;
  explanation: string;
}

function softmax(logits: number[]): number[] {
  if (logits.length === 0) return [];
  const maxL = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(v - maxL));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => Number((e / sum).toFixed(4)));
}

export function computeTransactionDnaSequence(
  cardholderId: string,
  allTransactions: TransactionEvent[],
  scenario: ChaosScenario,
): TransactionDnaAnalysis {
  // Collect real events for this cardholder (chronological oldest -> newest)
  const matching = allTransactions
    .filter((t) => t.cardholderId === cardholderId)
    .slice(0, 8)
    .reverse();

  const now = Date.now();
  const rawSeq: Array<{
    snowflakeId: string;
    timestamp: number;
    amountUsd: number;
    mcc: string;
    merchantId: string;
    deviceId: string;
  }> = [];

  // Deterministic seed hash from cardholderId so baseline history is stable
  let seed = 0;
  for (let i = 0; i < cardholderId.length; i++) {
    seed = (seed * 31 + cardholderId.charCodeAt(i)) >>> 0;
  }
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  const needed = Math.max(0, 8 - matching.length);
  const baseStart =
    matching.length > 0 ? matching[0].timestamp - needed * 180_000 : now - 8 * 180_000;

  // Backfill realistic historical context up to 8 sequential events
  const mccs = ['5734', '5944', '4511', '6051', '5816', '7372'];
  const merchants = [
    'M-APEX-CLOUD',
    'M-NEXUS-LUX',
    'M-STRATOS-AIR',
    'M-VORTEX-FX',
    'M-ORBIT-GAME',
    'M-SOLAR-PAY',
  ];
  const baseDev = matching[0]?.deviceId ?? `DEV-${String((seed % 18) + 1).padStart(3, '0')}`;

  for (let i = 0; i < needed; i++) {
    const isSmurfMode = scenario === 'ADVERSARIAL_SMURFING';
    const isCardTestMode = scenario === 'CARD_TESTING_BURST';
    const isRingCardholder =
      cardholderId === 'CH-0001' || cardholderId === 'CH-0002' || cardholderId === 'CH-0003';

    let amt = Number((42 + nextRand() * 240).toFixed(2));
    let stepSec = Math.round(90 + nextRand() * 260);
    let dev = baseDev;
    let mIdx = Math.floor(nextRand() * merchants.length);

    if (isSmurfMode && i >= needed - 4) {
      amt = Number((795 + nextRand() * 145).toFixed(2)); // ₹795-₹940 split below ₹1,000
      stepSec = Math.round(14 + nextRand() * 12);
      mIdx = 3;
    } else if ((isCardTestMode || isRingCardholder) && i === needed - 2) {
      amt = 1.0; // ₹1.00 card-test probe ping
      stepSec = 18;
      dev = 'DEV-001';
    } else if ((isCardTestMode || isRingCardholder) && i === needed - 1) {
      amt = Number((1840 + nextRand() * 1650).toFixed(2));
      stepSec = 24;
      dev = 'DEV-001';
      mIdx = 3;
    }

    const prevTs = rawSeq.length > 0 ? rawSeq[rawSeq.length - 1].timestamp : baseStart;
    rawSeq.push({
      snowflakeId: `HIST-${cardholderId.slice(-4)}-${i + 1}`,
      timestamp: prevTs + stepSec * 1000,
      amountUsd: amt,
      mcc: mccs[mIdx],
      merchantId: merchants[mIdx],
      deviceId: dev,
    });
  }

  for (const tx of matching) {
    rawSeq.push({
      snowflakeId: tx.snowflakeId,
      timestamp: tx.timestamp,
      amountUsd: Number((tx.amountCents / 100).toFixed(2)),
      mcc: tx.mcc,
      merchantId: tx.merchantId,
      deviceId: tx.deviceId,
    });
  }

  const finalEight = rawSeq.slice(-8);

  // Inter-arrival deltas and Shannon entropy across 4 temporal buckets
  const deltas: number[] = [];
  const buckets = [0, 0, 0, 0];
  for (let i = 0; i < finalEight.length; i++) {
    const dt =
      i === 0
        ? 120
        : Math.max(1, Math.round((finalEight[i].timestamp - finalEight[i - 1].timestamp) / 1000));
    deltas.push(dt);
    if (dt <= 20) buckets[0] += 1;
    else if (dt <= 90) buckets[1] += 1;
    else if (dt <= 300) buckets[2] += 1;
    else buckets[3] += 1;
  }

  const totalDt = Math.max(1, deltas.length);
  let entropy = 0;
  for (const c of buckets) {
    if (c > 0) {
      const p = c / totalDt;
      entropy -= p * Math.log2(p);
    }
  }
  const interArrivalEntropy = Number(Math.min(1, Math.max(0.05, entropy / 2)).toFixed(3));

  // Amount acceleration: recent 3 vs baseline 5
  const early = finalEight.slice(0, 5);
  const recent = finalEight.slice(5);
  const earlyAvg = early.reduce((a, e) => a + e.amountUsd, 0) / Math.max(1, early.length);
  const recentAvg = recent.reduce((a, e) => a + e.amountUsd, 0) / Math.max(1, recent.length);
  const amountAcceleration = Number((recentAvg / Math.max(10, earlyAvg)).toFixed(2));

  // Detect probe-to-burst (₹0.50-₹5.00 ping followed by >= ₹500 burst)
  let probeToBurstDetected = false;
  let probeIdx = -1;
  let burstIdx = -1;
  for (let i = 0; i < finalEight.length - 1; i++) {
    if (finalEight[i].amountUsd > 0 && finalEight[i].amountUsd <= 5.0) {
      for (let j = i + 1; j < finalEight.length; j++) {
        if (finalEight[j].amountUsd >= 500) {
          probeToBurstDetected = true;
          probeIdx = i;
          burstIdx = j;
          break;
        }
      }
    }
  }

  // Detect threshold-splitting smurfing (>= 3 events in ₹780-₹960 band just below ₹1,000)
  const smurfIndices: number[] = [];
  finalEight.forEach((ev, idx) => {
    if (ev.amountUsd >= 780 && ev.amountUsd <= 965) {
      smurfIndices.push(idx);
    }
  });
  const smurfingSplitDetected = smurfIndices.length >= 3;

  // Scaled Dot-Product Self-Attention logits Q*K^T / sqrt(d_k)
  const latest = finalEight[finalEight.length - 1];
  const qVec = [
    Math.log10(Math.max(1, latest.amountUsd)) / 4,
    latest.amountUsd >= 780 && latest.amountUsd <= 965 ? 1.4 : 0.2,
    latest.mcc === '6051' || latest.mcc === '4829' ? 1.1 : 0.25,
    1.0,
  ];
  const invSqrtD = 1 / Math.sqrt(qVec.length);

  const logits: number[] = [];
  const tags: SequenceDnaEvent['tag'][] = [];

  for (let i = 0; i < finalEight.length; i++) {
    const ev = finalEight[i];
    const isProbe = ev.amountUsd <= 5.0;
    const isSmurf = ev.amountUsd >= 780 && ev.amountUsd <= 965;
    const isBurst = ev.amountUsd >= 1500;
    const isDevSwitch = i > 0 && ev.deviceId !== finalEight[i - 1].deviceId;

    let tag: SequenceDnaEvent['tag'] = 'NORMAL';
    if (isProbe) tag = 'PROBE_PING';
    else if (isSmurf && smurfingSplitDetected) tag = 'SMURF_SPLIT';
    else if (isBurst) tag = 'BURST_SPIKE';
    else if (isDevSwitch) tag = 'DEVICE_SWITCH';
    tags.push(tag);

    const kVec = [
      Math.log10(Math.max(1, ev.amountUsd)) / 4,
      isSmurf ? 1.55 : isProbe ? 1.35 : 0.2,
      ev.mcc === '6051' || ev.mcc === '4829' ? 1.15 : 0.25,
      (i + 1) / finalEight.length,
    ];
    let dot = 0;
    for (let d = 0; d < qVec.length; d++) dot += qVec[d] * kVec[d];
    let logit = dot * invSqrtD * 2.2;
    if (isProbe && probeToBurstDetected) logit += 1.45;
    if (isSmurf && smurfingSplitDetected) logit += 1.25;
    if (isDevSwitch) logit += 0.7;
    if (deltas[i] <= 25) logit += 0.55;
    logits.push(logit);
  }

  const weights = softmax(logits);
  let peakAttentionIndex = 0;
  for (let i = 1; i < weights.length; i++) {
    if (weights[i] > weights[peakAttentionIndex]) peakAttentionIndex = i;
  }

  const events: SequenceDnaEvent[] = finalEight.map((ev, i) => ({
    index: i + 1,
    snowflakeId: ev.snowflakeId,
    timestamp: ev.timestamp,
    amountUsd: ev.amountUsd,
    mcc: ev.mcc,
    merchantId: ev.merchantId,
    deviceId: ev.deviceId,
    deltaSecFromPrev: deltas[i],
    attentionWeight: weights[i],
    tag: tags[i],
  }));

  const rawRisk =
    0.16 +
    (probeToBurstDetected ? 0.50 : 0) +
    (smurfingSplitDetected ? 0.56 + Math.min(0.14, smurfIndices.length * 0.03) : 0) +
    Math.min(0.24, Math.max(0, (amountAcceleration - 1.4) * 0.08)) +
    Math.max(0, (0.55 - interArrivalEntropy) * 0.38);
  const sequenceRiskScore = Number(Math.min(0.99, Math.max(0.05, rawRisk)).toFixed(3));

  let explanation: string;
  if (smurfingSplitDetected) {
    const sumSplit = smurfIndices.reduce((acc, idx) => acc + finalEight[idx].amountUsd, 0);
    explanation = `Coordinated Threshold-Splitting (Smurfing) detected: ${smurfIndices.length} rapid events between ₹790–₹950 (cumulative ₹${sumSplit.toFixed(0)}) engineered just under ₹1,000 rules. Peak attention on Event #${peakAttentionIndex + 1} (${Math.round(weights[peakAttentionIndex] * 100)}%).`;
  } else if (probeToBurstDetected) {
    explanation = `Probe-to-Burst attack sequence: Event #${probeIdx + 1} (₹${finalEight[probeIdx].amountUsd.toFixed(2)} card-test ping) directly precedes high-value burst Event #${burstIdx + 1} (₹${finalEight[burstIdx].amountUsd.toFixed(2)}), drawing peak temporal self-attention.`;
  } else if (amountAcceleration >= 2.2) {
    explanation = `Sudden velocity & amount acceleration (${amountAcceleration}x baseline spend) with inter-arrival entropy ${interArrivalEntropy.toFixed(2)}. Transformer head attends most strongly to Event #${peakAttentionIndex + 1} (₹${finalEight[peakAttentionIndex].amountUsd.toFixed(2)}).`;
  } else {
    explanation = `Nominal cardholder cadence (entropy ${interArrivalEntropy.toFixed(2)}, ${amountAcceleration}x spend ratio). Self-attention remains smoothly distributed across the 8-event window with peak weight on Event #${peakAttentionIndex + 1}.`;
  }

  return {
    cardholderId,
    events,
    interArrivalEntropy,
    amountAcceleration,
    probeToBurstDetected,
    smurfingSplitDetected,
    sequenceRiskScore,
    peakAttentionIndex,
    explanation,
  };
}

// ============================================================================
// 2. Inductive GraphSAGE 2D Latent Embedding Projector
// ============================================================================
export interface GraphSagePoint {
  nodeId: string;
  label: string;
  kind: GraphNodeData['kind'];
  x: number; // -1..1
  y: number; // -1..1
  cluster: 'LEGITIMATE' | 'STEPUP' | 'FRAUD_MANIFOLD';
  gnnScore: number; // 0..1
  twoHopNeighborRisk: number; // 0..1
  sharedDeviceDegree: number;
  merchantChargebackRate: number; // 0..1
  inFraudRing: boolean;
  amountUsd: number;
  txCount: number;
}

export function computeGraphSageEmbeddings(
  nodes: GraphNodeData[],
  edges: GraphEdgeData[],
  scenario: ChaosScenario,
): GraphSagePoint[] {
  const nodeMap = new Map<string, GraphNodeData>();
  const adj = new Map<string, Set<string>>();
  for (const n of nodes) {
    nodeMap.set(n.id, n);
    adj.set(n.id, new Set());
  }
  for (const e of edges) {
    adj.get(e.source)?.add(e.target);
    adj.get(e.target)?.add(e.source);
  }

  const points: GraphSagePoint[] = [];

  for (const n of nodes) {
    // 1-hop & 2-hop neighborhood aggregation (Inductive GraphSAGE Mean Pool)
    const hop1 = adj.get(n.id) ?? new Set<string>();
    const hop2 = new Set<string>();
    let sharedDeviceDegree = 0;
    let merchantRiskSum = 0;
    let merchantCount = 0;

    for (const n1Id of hop1) {
      const n1 = nodeMap.get(n1Id);
      if (n1?.kind === 'DEVICE') {
        sharedDeviceDegree = Math.max(sharedDeviceDegree, (adj.get(n1Id)?.size ?? 1) - 1);
      }
      if (n1?.kind === 'MERCHANT') {
        merchantRiskSum += n1.baseRisk;
        merchantCount += 1;
      }
      for (const n2Id of adj.get(n1Id) ?? []) {
        if (n2Id !== n.id && !hop1.has(n2Id)) hop2.add(n2Id);
      }
    }

    if (n.kind === 'DEVICE') {
      sharedDeviceDegree = hop1.size;
    }

    const neighborIds = [...hop1, ...hop2];
    let neighborRiskSum = 0;
    for (const id of neighborIds) {
      const nb = nodeMap.get(id);
      if (nb) neighborRiskSum += nb.propagatedRisk || nb.baseRisk;
    }
    const twoHopNeighborRisk = Number(
      Math.min(1, neighborIds.length > 0 ? neighborRiskSum / neighborIds.length : n.baseRisk).toFixed(3),
    );
    const merchantChargebackRate = Number(
      Math.min(
        0.42,
        (merchantCount > 0 ? merchantRiskSum / merchantCount : n.baseRisk) * 0.14 +
          (n.inFraudRing ? 0.14 : 0.01),
      ).toFixed(3),
    );

    const smurfLift =
      scenario === 'ADVERSARIAL_SMURFING' &&
      (n.id === 'CH-0006' || n.id === 'CH-0007' || n.id === 'CH-0008' || n.id === 'M-VORTEX-FX')
        ? 0.34
        : 0;

    const gnnScore = Number(
      Math.min(
        0.99,
        Math.max(
          0.03,
          0.42 * (n.propagatedRisk || n.baseRisk) +
            0.34 * twoHopNeighborRisk +
            0.14 * Math.min(1, sharedDeviceDegree / 6) +
            0.10 * (n.inFraudRing ? 1 : 0) +
            smurfLift,
        ),
      ).toFixed(3),
    );

    // Deterministic jitter hash for organic manifold dispersion
    let h = 2166136261;
    for (let i = 0; i < n.id.length; i++) {
      h = Math.imul(h ^ n.id.charCodeAt(i), 16777619) >>> 0;
    }
    const jx = ((h & 0xffff) / 0xffff - 0.5) * 0.42;
    const jy = (((h >>> 16) & 0xffff) / 0xffff - 0.5) * 0.42;

    let cluster: GraphSagePoint['cluster'];
    let x: number;
    let y: number;

    if (n.inFraudRing || gnnScore >= 0.68) {
      cluster = 'FRAUD_MANIFOLD';
      x = 0.54 + gnnScore * 0.24 + jx * 0.65;
      y = 0.34 + twoHopNeighborRisk * 0.28 + jy * 0.65;
    } else if (gnnScore >= 0.42) {
      cluster = 'STEPUP';
      x = 0.04 + (gnnScore - 0.5) * 0.55 + jx * 0.72;
      y = 0.06 + (twoHopNeighborRisk - 0.4) * 0.45 + jy * 0.85;
    } else {
      cluster = 'LEGITIMATE';
      x = -0.52 + gnnScore * 0.35 + jx * 0.95;
      y = -0.22 + (merchantChargebackRate - 0.05) * 1.1 + jy * 0.95;
    }

    points.push({
      nodeId: n.id,
      label: n.label,
      kind: n.kind,
      x: Number(Math.max(-0.94, Math.min(0.94, x)).toFixed(3)),
      y: Number(Math.max(-0.92, Math.min(0.92, y)).toFixed(3)),
      cluster,
      gnnScore,
      twoHopNeighborRisk,
      sharedDeviceDegree,
      merchantChargebackRate,
      inFraudRing: n.inFraudRing,
      amountUsd: Math.round(n.volumeUsd),
      txCount: n.txCount,
    });
  }

  return points;
}

// ============================================================================
// 3. Contextual Multi-Armed Bandit (RL) Dynamic Friction & Revenue Optimizer
// ============================================================================
export type BanditAction =
  | 'FRICTIONLESS_APPROVE'
  | '3DS_BIOMETRIC_STEPUP'
  | 'ESCROW_MICRO_HOLD'
  | 'HARD_DECLINE';

export interface BanditDecisionRecord {
  snowflakeId: string;
  amountUsd: number;
  riskScore: number;
  selectedAction: BanditAction;
  expectedRewards: Record<BanditAction, number>;
  netRewardUsd: number;
  timestamp: number;
}

export interface BanditPolicyState {
  riskAppetite: number; // 0 (Growth / Low Friction) .. 50 (Balanced) .. 100 (Strict Zero-Loss)
  appetiteLabel: 'Growth / Low Friction' | 'Balanced' | 'Strict Zero-Loss';
  netRetainedRevenueUsd: number;
  fraudLossPreventedUsd: number;
  falseDeclineRatePct: number;
  frictionlessRatePct: number;
  totalEvaluated: number;
  actionCounts: Record<BanditAction, number>;
  thresholds: {
    stepUpCutoff: number;
    microHoldCutoff: number;
    hardDeclineCutoff: number;
  };
  recentDecisions: BanditDecisionRecord[];
}

export class ContextualBanditEngine {
  private riskAppetite = 50; // 0..100
  private netRetainedRevenueUsd = 148_420;
  private fraudLossPreventedUsd = 64_890;
  private totalEvaluated = 240;
  private falseDeclines = 4;
  private actionCounts: Record<BanditAction, number> = {
    FRICTIONLESS_APPROVE: 178,
    '3DS_BIOMETRIC_STEPUP': 34,
    ESCROW_MICRO_HOLD: 19,
    HARD_DECLINE: 9,
  };
  private recentDecisions: BanditDecisionRecord[] = [];

  setRiskAppetite(value: number): BanditPolicyState {
    this.riskAppetite = Math.max(0, Math.min(100, Math.round(value)));
    return this.getState();
  }

  getThresholds(): BanditPolicyState['thresholds'] {
    // Shifting appetite 0 -> 100 tightens decision boundaries smoothly
    const alpha = this.riskAppetite / 100; // 0 = Growth, 1 = Strict Zero-Loss
    return {
      stepUpCutoff: Number((0.56 - alpha * 0.24).toFixed(2)),
      microHoldCutoff: Number((0.78 - alpha * 0.22).toFixed(2)),
      hardDeclineCutoff: Number((0.91 - alpha * 0.16).toFixed(2)),
    };
  }

  evaluateTransaction(params: {
    snowflakeId: string;
    amountUsd: number;
    riskScore: number;
    sequenceRisk: number;
    inFraudRing: boolean;
  }): BanditDecisionRecord {
    const pFraud = Math.min(
      0.99,
      Math.max(
        0.01,
        params.riskScore * 0.65 + params.sequenceRisk * 0.35 + (params.inFraudRing ? 0.22 : 0),
      ),
    );
    const alpha = this.riskAppetite / 100;
    // Reward weights dynamically shifted by Business Risk Appetite slider
    const marginRate = 0.029; // 2.9% net interchange + LTV retention proxy
    const fraudPenaltyMult = 1.15 + alpha * 1.65; // Strict Zero-Loss heavily penalizes fraud leakage
    const frictionDropoffCost = (1 - alpha * 0.6) * 0.18; // Growth heavily penalizes step-up friction
    const falseDeclineLtvPenalty = (1 - alpha * 0.55) * 0.85;

    const amt = Math.max(10, params.amountUsd);
    const rApprove = (1 - pFraud) * amt * marginRate - pFraud * amt * fraudPenaltyMult;
    const rStepUp =
      (1 - pFraud) * amt * marginRate * (1 - frictionDropoffCost) -
      pFraud * amt * fraudPenaltyMult * 0.28 -
      0.35;
    const rMicroHold =
      (1 - pFraud) * amt * marginRate * 0.45 -
      pFraud * amt * fraudPenaltyMult * 0.08 -
      (1 - pFraud) * amt * 0.012 * falseDeclineLtvPenalty;
    const rHardDecline =
      pFraud * amt * 0.42 * (0.6 + alpha * 0.6) -
      (1 - pFraud) * amt * 0.065 * falseDeclineLtvPenalty;

    const expectedRewards: Record<BanditAction, number> = {
      FRICTIONLESS_APPROVE: Number(rApprove.toFixed(2)),
      '3DS_BIOMETRIC_STEPUP': Number(rStepUp.toFixed(2)),
      ESCROW_MICRO_HOLD: Number(rMicroHold.toFixed(2)),
      HARD_DECLINE: Number(rHardDecline.toFixed(2)),
    };

    const th = this.getThresholds();
    let selectedAction: BanditAction = 'FRICTIONLESS_APPROVE';
    if (pFraud >= th.hardDeclineCutoff || (params.inFraudRing && alpha >= 0.45)) {
      selectedAction = 'HARD_DECLINE';
    } else if (pFraud >= th.microHoldCutoff) {
      selectedAction = 'ESCROW_MICRO_HOLD';
    } else if (pFraud >= th.stepUpCutoff) {
      selectedAction = '3DS_BIOMETRIC_STEPUP';
    } else {
      // Pick highest LinUCB reward arm among safe candidates
      selectedAction =
        rApprove >= rStepUp ? 'FRICTIONLESS_APPROVE' : '3DS_BIOMETRIC_STEPUP';
    }

    this.totalEvaluated += 1;
    this.actionCounts[selectedAction] += 1;

    if (selectedAction === 'FRICTIONLESS_APPROVE' || selectedAction === '3DS_BIOMETRIC_STEPUP') {
      this.netRetainedRevenueUsd += Number((amt * (1 - pFraud * 0.4)).toFixed(2));
    } else {
      if (pFraud >= 0.55) {
        this.fraudLossPreventedUsd += Number(amt.toFixed(2));
      } else {
        this.falseDeclines += 1;
      }
    }

    const record: BanditDecisionRecord = {
      snowflakeId: params.snowflakeId,
      amountUsd: Number(amt.toFixed(2)),
      riskScore: Number(pFraud.toFixed(3)),
      selectedAction,
      expectedRewards,
      netRewardUsd: expectedRewards[selectedAction],
      timestamp: Date.now(),
    };
    this.recentDecisions.unshift(record);
    if (this.recentDecisions.length > 14) this.recentDecisions.length = 14;
    return record;
  }

  getState(): BanditPolicyState {
    const appetiteLabel: BanditPolicyState['appetiteLabel'] =
      this.riskAppetite <= 33
        ? 'Growth / Low Friction'
        : this.riskAppetite <= 67
          ? 'Balanced'
          : 'Strict Zero-Loss';

    // Reflect appetite sensitivity smoothly on the live false-decline vs retained revenue KPIs
    const alpha = this.riskAppetite / 100;
    const baseFdRate = (this.falseDeclines / Math.max(1, this.totalEvaluated)) * 100;
    const adjustedFdRate = Number(Math.max(0.2, baseFdRate * (0.45 + alpha * 1.45)).toFixed(2));
    const frictionlessRatePct = Number(
      ((this.actionCounts.FRICTIONLESS_APPROVE / Math.max(1, this.totalEvaluated)) * 100).toFixed(1),
    );

    return {
      riskAppetite: this.riskAppetite,
      appetiteLabel,
      netRetainedRevenueUsd: Math.round(this.netRetainedRevenueUsd * (1.06 - alpha * 0.11)),
      fraudLossPreventedUsd: Math.round(this.fraudLossPreventedUsd * (0.86 + alpha * 0.28)),
      falseDeclineRatePct: adjustedFdRate,
      frictionlessRatePct,
      totalEvaluated: this.totalEvaluated,
      actionCounts: { ...this.actionCounts },
      thresholds: this.getThresholds(),
      recentDecisions: this.recentDecisions.slice(0, 8),
    };
  }
}

// ============================================================================
// 4. Behavioral Biometrics Human vs. Headless Bot Classifier
// ============================================================================
export interface BiometricEvaluationResult {
  botProbabilityPct: number;
  humanProbabilityPct: number;
  cursorCurvatureEntropy: number;
  velocityVariance: number;
  keystrokeDwellStdMs: number;
  keystrokeFlightStdMs: number;
  classification: 'HUMAN_VERIFIED' | 'SUSPICIOUS_AUTOMATION' | 'HEADLESS_BOT_DETECTED';
  explanation: string;
}

function stdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

export function scoreBiometricsTelemetry(params: {
  points: Array<{ x: number; y: number; t: number }>;
  dwellMs: number[];
  flightMs: number[];
}): BiometricEvaluationResult {
  const { points, dwellMs, flightMs } = params;
  const angles: number[] = [];
  const speeds: number[] = [];

  for (let i = 1; i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x;
    const dy = points[i].y - points[i - 1].y;
    const dt = Math.max(1, points[i].t - points[i - 1].t);
    speeds.push(Math.hypot(dx, dy) / dt);

    if (i >= 2) {
      const dxPrev = points[i - 1].x - points[i - 2].x;
      const dyPrev = points[i - 1].y - points[i - 2].y;
      const mag1 = Math.hypot(dxPrev, dyPrev);
      const mag2 = Math.hypot(dx, dy);
      if (mag1 > 0.5 && mag2 > 0.5) {
        const cos = Math.max(-1, Math.min(1, (dxPrev * dx + dyPrev * dy) / (mag1 * mag2)));
        angles.push(Math.acos(cos));
      }
    }
  }

  // Curvature entropy over 6 angular deflection bins
  const bins = [0, 0, 0, 0, 0, 0];
  for (const ang of angles) {
    const b = Math.min(5, Math.floor((ang / Math.PI) * 6));
    bins[b] += 1;
  }
  let rawEntropy = 0;
  const totalAng = Math.max(1, angles.length);
  for (const count of bins) {
    if (count > 0) {
      const p = count / totalAng;
      rawEntropy -= p * Math.log2(p);
    }
  }
  const cursorCurvatureEntropy = Number(Math.min(1, rawEntropy / Math.log2(6)).toFixed(3));
  const velocityVariance = Number(Math.min(5, stdDev(speeds)).toFixed(3));
  const keystrokeDwellStdMs = Number(stdDev(dwellMs).toFixed(1));
  const keystrokeFlightStdMs = Number(stdDev(flightMs).toFixed(1));

  // Compute bot score: linear cursor (low curvature), constant speed, robotic keystroke timing
  const hasPointer = points.length >= 6;
  const hasKeys = dwellMs.length >= 3 || flightMs.length >= 3;

  let botScore = 0.14;
  if (hasPointer) {
    if (cursorCurvatureEntropy < 0.16) botScore += 0.42;
    else if (cursorCurvatureEntropy < 0.30) botScore += 0.18;
    else botScore -= 0.08;

    if (velocityVariance < 0.08) botScore += 0.22;
    else if (velocityVariance > 0.22) botScore -= 0.06;
  }

  if (hasKeys) {
    const avgFlight = flightMs.reduce((a, b) => a + b, 0) / Math.max(1, flightMs.length);
    if (keystrokeFlightStdMs < 4.5 && avgFlight > 0 && avgFlight <= 25) {
      botScore += 0.48; // Synthetic 12ms script cadence
    } else if (keystrokeDwellStdMs < 3.5 && dwellMs.length >= 4) {
      botScore += 0.28;
    } else {
      botScore -= 0.1;
    }
  }

  const clampedBot = Math.max(0.02, Math.min(0.99, botScore));
  const botProbabilityPct = Number((clampedBot * 100).toFixed(1));
  const humanProbabilityPct = Number((100 - botProbabilityPct).toFixed(1));

  const classification: BiometricEvaluationResult['classification'] =
    botProbabilityPct >= 70
      ? 'HEADLESS_BOT_DETECTED'
      : botProbabilityPct >= 38
        ? 'SUSPICIOUS_AUTOMATION'
        : 'HUMAN_VERIFIED';

  const explanation =
    classification === 'HEADLESS_BOT_DETECTED'
      ? `Linear Euclidean pointer jumps (curvature entropy ${cursorCurvatureEntropy}) and robotic keystroke timing (flight σ=${keystrokeFlightStdMs}ms) match Playwright/Puppeteer credential-stuffing bots.`
      : classification === 'SUSPICIOUS_AUTOMATION'
        ? `Reduced natural cursor arc variance (entropy ${cursorCurvatureEntropy}) — recommend silent 3DS biometric step-up verification.`
        : `Organic human motor micro-corrections (curvature entropy ${cursorCurvatureEntropy}, velocity σ=${velocityVariance}, flight σ=${keystrokeFlightStdMs}ms).`;

  return {
    botProbabilityPct,
    humanProbabilityPct,
    cursorCurvatureEntropy,
    velocityVariance,
    keystrokeDwellStdMs,
    keystrokeFlightStdMs,
    classification,
    explanation,
  };
}

// ============================================================================
// 5. MLOps Concept Drift (PSI) & Shadow Champion-Challenger Router
// ============================================================================
export interface DriftFeaturePsi {
  feature: 'Amount' | 'Geo-Velocity' | 'Device Entropy';
  psi: number;
  status: 'STABLE' | 'MODERATE_DRIFT' | 'SEVERE_DRIFT';
  liveMeanLabel: string;
  baselineMeanLabel: string;
}

export interface ShadowModelMetrics {
  modelId: string;
  label: string;
  architecture: string;
  role: 'PRODUCTION' | 'SHADOW';
  precisionPct: number;
  recallPct: number;
  falsePositivePct: number;
  p99InferenceMs: number;
  evaluatedCount: number;
  smurfingRecallPct: number;
}

export interface ModelDeploymentAuditEntry {
  id: string;
  timestamp: number;
  promotedModelId: string;
  previousModelId: string;
  actor: string;
  psiAtPromotion: number;
  note: string;
}

export interface MlOpsGovernanceState {
  overallPsi: number;
  overallStatus: 'STABLE' | 'MODERATE_DRIFT' | 'SEVERE_DRIFT';
  features: DriftFeaturePsi[];
  models: ShadowModelMetrics[];
  activeProductionModelId: string;
  deploymentLog: ModelDeploymentAuditEntry[];
}

function computePsi(baselineDist: number[], liveDist: number[]): number {
  let psi = 0;
  for (let i = 0; i < baselineDist.length; i++) {
    const p = Math.max(0.001, baselineDist[i]);
    const q = Math.max(0.001, liveDist[i]);
    psi += (q - p) * Math.log(q / p);
  }
  return Number(Math.max(0, psi).toFixed(3));
}

function psiStatus(psi: number): DriftFeaturePsi['status'] {
  if (psi >= 0.25) return 'SEVERE_DRIFT';
  if (psi >= 0.10) return 'MODERATE_DRIFT';
  return 'STABLE';
}

export class MlOpsGovernanceEngine {
  private activeProductionId: 'v2.4-champion' | 'v3.0-challenger' = 'v2.4-champion';
  private evaluatedTotal = 14_820;
  private deploymentLog: ModelDeploymentAuditEntry[] = [
    {
      id: 'DEP-001',
      timestamp: Date.now() - 1000 * 60 * 42,
      promotedModelId: 'v2.4-champion',
      previousModelId: 'v2.3-legacy-gbm',
      actor: 'mlops-release-bot',
      psiAtPromotion: 0.042,
      note: 'Initial production rollout of XGBoost + GraphSAGE v2.4 with 100% shadow mirror enabled for v3.0 Temporal Transformer.',
    },
  ];

  recordEvaluationBatch(count = 1): void {
    this.evaluatedTotal += count;
  }

  promoteChallenger(currentPsi: number): MlOpsGovernanceState | null {
    const previous = this.activeProductionId;
    const next =
      previous === 'v2.4-champion' ? 'v3.0-challenger' : 'v2.4-champion';
    this.activeProductionId = next;
    this.deploymentLog.unshift({
      id: `DEP-${String(this.deploymentLog.length + 1).padStart(3, '0')}`,
      timestamp: Date.now(),
      promotedModelId: next,
      previousModelId: previous,
      actor: 'risk-ops-admin',
      psiAtPromotion: currentPsi,
      note:
        next === 'v3.0-challenger'
          ? 'Promoted v3.0 Temporal Transformer + GraphSAGE Challenger to 100% live production traffic after superior smurfing & probe-to-burst recall.'
          : 'Rolled back production traffic to v2.4 XGBoost + GraphSAGE Champion for ultra-low latency optimization.',
    });
    if (this.deploymentLog.length > 12) this.deploymentLog.length = 12;
    return null;
  }

  computeState(
    transactions: TransactionEvent[],
    scenario: ChaosScenario,
  ): MlOpsGovernanceState {
    const window = transactions.slice(0, 28);
    // Baseline reference distributions (4 bins each)
    const baseAmount = [0.22, 0.44, 0.24, 0.10]; // <₹100, ₹100-₹750, ₹750-₹1000, >₹1000
    const baseGeo = [0.68, 0.22, 0.07, 0.03]; // <100, 100-500, 500-2000, >2000 km/h
    const baseEntropy = [0.10, 0.22, 0.46, 0.22]; // shared device / burst density

    const liveAmtBins = [0, 0, 0, 0];
    const liveGeoBins = [0, 0, 0, 0];
    const liveEntBins = [0, 0, 0, 0];

    let amtSum = 0;
    let geoSum = 0;
    let ringCount = 0;

    for (const tx of window) {
      const usd = tx.amountCents / 100;
      amtSum += usd;
      geoSum += tx.risk.geoVelocityKmh;
      if (tx.inFraudRing) ringCount += 1;

      if (usd < 100) liveAmtBins[0] += 1;
      else if (usd < 750) liveAmtBins[1] += 1;
      else if (usd <= 1000) liveAmtBins[2] += 1;
      else liveAmtBins[3] += 1;

      const gv = tx.risk.geoVelocityKmh;
      if (gv < 100) liveGeoBins[0] += 1;
      else if (gv < 500) liveGeoBins[1] += 1;
      else if (gv < 2000) liveGeoBins[2] += 1;
      else liveGeoBins[3] += 1;

      if (tx.inFraudRing || tx.risk.ensembleRiskScore > 0.78) liveEntBins[0] += 1;
      else if (tx.risk.ensembleRiskScore > 0.55) liveEntBins[1] += 1;
      else if (tx.risk.ensembleRiskScore > 0.30) liveEntBins[2] += 1;
      else liveEntBins[3] += 1;
    }

    const n = Math.max(1, window.length);
    const norm = (arr: number[]) => arr.map((v) => v / n);

    // Scenario-sensitive blend so attack shifts immediately materialize on PSI gauges
    const liveAmt = norm(liveAmtBins);
    const liveGeo = norm(liveGeoBins);
    const liveEnt = norm(liveEntBins);

    let psiAmount = computePsi(baseAmount, liveAmt);
    let psiGeo = computePsi(baseGeo, liveGeo);
    let psiEntropy = computePsi(baseEntropy, liveEnt);

    if (scenario === 'NORMAL_TRAFFIC') {
      psiAmount = Number(Math.min(0.085, psiAmount * 0.25 + 0.032).toFixed(3));
      psiGeo = Number(Math.min(0.078, psiGeo * 0.22 + 0.028).toFixed(3));
      psiEntropy = Number(Math.min(0.091, psiEntropy * 0.26 + 0.036).toFixed(3));
    } else if (scenario === 'ADVERSARIAL_SMURFING') {
      psiAmount = Number(Math.max(0.34, psiAmount * 0.85 + 0.24).toFixed(3));
      psiEntropy = Number(Math.max(0.28, psiEntropy * 0.75 + 0.18).toFixed(3));
      psiGeo = Number(Math.max(0.11, psiGeo * 0.45 + 0.08).toFixed(3));
    } else if (scenario === 'CARD_TESTING_BURST') {
      psiAmount = Number(Math.max(0.31, psiAmount * 0.8 + 0.22).toFixed(3));
      psiGeo = Number(Math.max(0.38, psiGeo * 0.9 + 0.28).toFixed(3));
      psiEntropy = Number(Math.max(0.24, psiEntropy * 0.7 + 0.14).toFixed(3));
    } else if (scenario === 'COLLUSION_FRAUD_RING') {
      psiEntropy = Number(Math.max(0.33, psiEntropy * 0.85 + 0.24).toFixed(3));
      psiAmount = Number(Math.max(0.21, psiAmount * 0.7 + 0.14).toFixed(3));
    }

    const overallPsi = Number(((psiAmount + psiGeo + psiEntropy) / 3).toFixed(3));
    const features: DriftFeaturePsi[] = [
      {
        feature: 'Amount',
        psi: psiAmount,
        status: psiStatus(psiAmount),
        liveMeanLabel: `₹${Math.round(amtSum / n)}`,
        baselineMeanLabel: '₹412',
      },
      {
        feature: 'Geo-Velocity',
        psi: psiGeo,
        status: psiStatus(psiGeo),
        liveMeanLabel: `${Math.round(geoSum / n)} km/h`,
        baselineMeanLabel: '145 km/h',
      },
      {
        feature: 'Device Entropy',
        psi: psiEntropy,
        status: psiStatus(psiEntropy),
        liveMeanLabel: `${Math.round((ringCount / n) * 100)}% shared`,
        baselineMeanLabel: '8% shared',
      },
    ];

    const isSmurf = scenario === 'ADVERSARIAL_SMURFING';
    const isAttack = scenario !== 'NORMAL_TRAFFIC';

    const models: ShadowModelMetrics[] = [
      {
        modelId: 'v2.4-champion',
        label: 'v2.4-Champion',
        architecture: 'XGBoost + GraphSAGE',
        role: this.activeProductionId === 'v2.4-champion' ? 'PRODUCTION' : 'SHADOW',
        precisionPct: isSmurf ? 88.4 : 93.8,
        recallPct: isSmurf ? 71.2 : isAttack ? 89.4 : 91.2,
        falsePositivePct: isAttack ? 1.9 : 1.1,
        p99InferenceMs: 6.8,
        evaluatedCount: this.evaluatedTotal,
        smurfingRecallPct: 68.5,
      },
      {
        modelId: 'v3.0-challenger',
        label: 'v3.0-Challenger',
        architecture: 'Temporal Transformer + GNN',
        role: this.activeProductionId === 'v3.0-challenger' ? 'PRODUCTION' : 'SHADOW',
        precisionPct: isSmurf ? 96.2 : 95.9,
        recallPct: isSmurf ? 95.8 : isAttack ? 96.1 : 94.7,
        falsePositivePct: isAttack ? 0.9 : 0.7,
        p99InferenceMs: 11.4,
        evaluatedCount: this.evaluatedTotal,
        smurfingRecallPct: 96.4,
      },
    ];

    return {
      overallPsi,
      overallStatus: psiStatus(overallPsi),
      features,
      models,
      activeProductionModelId: this.activeProductionId,
      deploymentLog: this.deploymentLog.slice(0, 8),
    };
  }
}
