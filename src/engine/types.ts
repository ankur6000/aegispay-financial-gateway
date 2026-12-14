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

export interface Iso8583DecodedField {
  de: number;
  name: string;
  format: string;
  rawValue: string;
  decoded: string;
}

export interface Iso8583Frame {
  mti: '0200' | '0210';
  mtiDescription: string;
  primaryBitmapHex: string;
  secondaryBitmapHex: string;
  activeBits: number[];
  rawHex: string;
  byteLength: number;
  hexDump: Array<{ offset: string; hex: string; ascii: string }>;
  fields: Iso8583DecodedField[];
}

export interface Iso8583WirePair {
  snowflakeId: string;
  timestamp: number;
  cardholderId: string;
  merchantId: string;
  status: TransactionEvent['status'];
  crossBorder: boolean;
  request0200: Iso8583Frame;
  response0210: Iso8583Frame;
  jsonPayload: Record<string, unknown>;
}

export interface ZkpAttestation {
  scheme: string;
  circuitId: string;
  verifierKeyId: string;
  proofHash: string;
  commitment: string;
  nullifierHash: string;
  publicSignals: {
    jurisdictionPassed: boolean;
    sanctionsCleared: boolean;
    amountTierValid: boolean;
    originCountry: string;
    destinationCountry: string;
    regulatoryFramework: string;
  };
  proofPoints: {
    pi_a: string;
    pi_b: string;
    pi_c: string;
  };
  redactedPiiFields: string[];
  verified: boolean;
  verificationTimeMs: number;
  attestedAt: number;
}

export interface ZkpVerificationResult {
  valid: boolean;
  proofBindingOk: boolean;
  pairingCheckOk: boolean;
  complianceOk: boolean;
  nullifierWellFormed: boolean;
  piiExposed: boolean;
  elapsedMs: number;
  checks: Array<{ label: string; passed: boolean; detail: string }>;
}

export interface RaftQuorumState {
  partitionActive: boolean;
  partitionedShardIds: string[];
  majorityCount: number;
  minorityCount: number;
  totalNodes: number;
  quorumMaintained: boolean;
  term: number;
  leaderShard: string;
  minorityWritesHaltedCount: number;
}

export interface BlockedCardRecord {
  cardholderId: string;
  cardholderName: string;
  maskedCardNumber: string;
  blockedAt: number;
  reason: string;
  triggerSnowflakeId: string;
  triggerAmountCents: number;
  riskScore: number;
  flaggedCount: number;
  blockedAttemptsAfterFreeze: number;
  status: 'AUTO_BLOCKED' | 'MANUALLY_BLOCKED';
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
  destinationCountry?: string;
  crossBorder?: boolean;
  lat: number;
  lng: number;
  shardId: number;
  shardNode: string;
  latencyMs: number;
  status:
    | 'SETTLED'
    | 'CHALLENGE_3DS'
    | 'ESCROW_HOLD'
    | 'BLOCKED'
    | 'CARD_BLOCKED'
    | 'IDEMPOTENT_REPLAY'
    | 'PARTITION_HALTED';
  risk: MlScoreResult;
  inFraudRing: boolean;
  flagged: boolean;
  flagSeverity?: 'CRITICAL' | 'HIGH' | 'MEDIUM' | null;
  flagReason?: string | null;
  cardAutoBlocked?: boolean;
  maskedCardNumber?: string;
  reasonCode: string;
  timestamp: number;
  iso8583?: Iso8583WirePair;
  zkpAttestation?: ZkpAttestation | null;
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
  networkPartitionActive?: boolean;
  partitionedShardIds?: string[];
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
  blockedCardsCount: number;
  flaggedTransactionsCount: number;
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
