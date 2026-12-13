export type EntityKind = 'CARDHOLDER' | 'MERCHANT' | 'DEVICE' | 'IP_SUBNET';

export type PaymentAction =
  | 'AUTO_SETTLE'
  | 'TRIGGER_3DS_CHALLENGE'
  | 'DETERMINISTIC_ESCROW_HOLD'
  | 'ESCALATE_TO_HUMAN_ANALYST';

export type ChaosScenario =
  | 'NORMAL_TRAFFIC'
  | 'DUPLICATE_RETRY_STORM'
  | 'COLLUSION_FRAUD_RING'
  | 'CARD_TESTING_BURST'
  | 'POSTGRES_REPLICA_FAILOVER'
  | 'ADVERSARIAL_SMURFING';

export interface GraphNodeData {
  id: string;
  label: string;
  kind: EntityKind;
  volumeUsd: number;
  txCount: number;
  baseRisk: number;
  propagatedRisk: number;
  communityId: number;
  inFraudRing: boolean;
  sccId: number | null;
  country: string;
  lat: number;
  lng: number;
  x?: number;
  y?: number;
}

export interface GraphEdgeData {
  id: string;
  source: string;
  target: string;
  amountUsd: number;
  txCount: number;
  riskScore: number;
  inFraudRing: boolean;
  edgeType: 'PAYMENT' | 'DEVICE_LINK' | 'IP_LINK';
  timestamp: number;
}

export interface ShapDriver {
  feature: string;
  label: string;
  contribution: number; // signed contribution to risk score
  rawValue: string;
}

export interface MlScoreResult {
  isolationForestScore: number;
  xgboostScore: number;
  ensembleRiskScore: number;
  shapDrivers: ShapDriver[];
  geoVelocityKmh: number;
}

export interface TransactionEvent {
  snowflakeId: string;
  idempotencyKey: string;
  cardholderId: string;
  merchantId: string;
  deviceId: string;
  ipSubnet: string;
  amountCents: number;
  currency: string;
  mcc: string;
  country: string;
  lat: number;
  lng: number;
  shardId: number;
  shardNode: string;
  latencyMs: number;
  status: 'SETTLED' | 'CHALLENGE_3DS' | 'ESCROW_HOLD' | 'BLOCKED' | 'IDEMPOTENT_REPLAY';
  risk: MlScoreResult;
  inFraudRing: boolean;
  reasonCode: string;
  timestamp: number;
}

export interface AgentStepTrace {
  node:
    | 'SupervisorTriage'
    | 'GraphForensicsAgent'
    | 'BehavioralShapAgent'
    | 'PolicyComplianceRagAgent'
    | 'DeterministicSettlementArbitrator';
  status: 'COMPLETED' | 'ACTIVE' | 'SKIPPED';
  durationMs: number;
  summary: string;
  evidence: Record<string, string | number | boolean | string[]>;
}

export interface ChargebackDossier {
  disputeRef: string;
  snowflakeId: string;
  reasonCode: string;
  policyCitation: string;
  recommendedAction: PaymentAction;
  finalDecision: PaymentAction;
  hitlOverride: boolean;
  confidence: number;
  signatureHash: string;
  steps: AgentStepTrace[];
  narrativeSummary: string;
  createdAt: number;
}

export interface KafkaEventRecord {
  id: string;
  topic:
    | 'payments.authorized'
    | 'risk.evaluated'
    | 'fraud.ring.detected'
    | 'disputes.arbitrated'
    | 'dlq.retries';
  partition: number;
  offset: number;
  key: string;
  payloadSummary: string;
  timestamp: number;
}

export interface TelemetrySnapshot {
  timestamp: number;
  scenario: ChaosScenario;
  liveTps: number;
  errorRatePct: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  p99LatencyMs: number;
  cacheHitRatePct: number;
  preventedFraudUsd: number;
  activeAgents: number;
  kafkaLag: number;
  rateLimitedCount: number;
  replicaFailoverActive: boolean;
  totalDebitsCents: number;
  totalCreditsCents: number;
  ledgerBalanced: boolean;
  sccRingCount: number;
  merkleRootHash: string;
  merkleValid: boolean;
  activePublishedRules: number;
  cpuUsagePct: number;
  gpuUsagePct: number;
  memoryUsedPct: number;
  cpuCores: number;
  gpuRenderMs: number;
}

export interface TimeTravelFrame {
  index: number;
  timestamp: number;
  scenario: ChaosScenario;
  liveTps: number;
  p99LatencyMs: number;
  cacheHitRatePct: number;
  preventedFraudUsd: number;
  kafkaOffset: number;
  merkleRootHash: string;
  totalDebitsCents: number;
  totalCreditsCents: number;
  sccRingCount: number;
  topTxSummary: string;
}
