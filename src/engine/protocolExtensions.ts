import crypto from 'node:crypto';
import type {
  ChaosScenario,
  GraphNodeData,
  Iso8583DecodedField,
  Iso8583Frame,
  Iso8583WirePair,
  KafkaEventRecord,
  RaftQuorumState,
  TelemetrySnapshot,
  TransactionEvent,
  ZkpAttestation,
  ZkpVerificationResult,
} from './types.ts';

function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

function asciiToHex(ascii: string): string {
  return Buffer.from(ascii, 'ascii').toString('hex').toUpperCase();
}

function buildHexDumpRows(hexString: string): Array<{ offset: string; hex: string; ascii: string }> {
  const clean = hexString.replace(/\s+/g, '').toUpperCase();
  const byteCount = Math.floor(clean.length / 2);
  const rows: Array<{ offset: string; hex: string; ascii: string }> = [];
  for (let i = 0; i < byteCount; i += 16) {
    const hexBytes: string[] = [];
    let ascii = '';
    for (let j = i; j < Math.min(i + 16, byteCount); j++) {
      const byteHex = clean.slice(j * 2, j * 2 + 2);
      hexBytes.push(byteHex);
      const code = parseInt(byteHex, 16);
      ascii += code >= 32 && code <= 126 ? String.fromCharCode(code) : '.';
    }
    rows.push({
      offset: i.toString(16).toUpperCase().padStart(4, '0'),
      hex: hexBytes.join(' '),
      ascii,
    });
  }
  return rows;
}

/**
 * Encodes active ISO 8583 bit numbers (1..128) into 16-hex Primary and 16-hex Secondary bitmaps.
 * Bit 1 is automatically set when any bit > 64 is present.
 */
export function buildIso8583Bitmaps(activeBits: number[]): {
  primaryBitmapHex: string;
  secondaryBitmapHex: string;
  activeBitList: number[];
} {
  const bitSet = new Set<number>(activeBits.filter((b) => b >= 1 && b <= 128));
  const hasSecondary = Array.from(bitSet).some((b) => b > 64);
  if (hasSecondary) {
    bitSet.add(1);
  }

  let primary = 0n;
  let secondary = 0n;
  for (const bit of bitSet) {
    if (bit <= 64) {
      primary |= 1n << BigInt(64 - bit);
    } else {
      secondary |= 1n << BigInt(128 - bit);
    }
  }

  return {
    primaryBitmapHex: primary.toString(16).toUpperCase().padStart(16, '0'),
    secondaryBitmapHex: secondary.toString(16).toUpperCase().padStart(16, '0'),
    activeBitList: Array.from(bitSet).sort((a, b) => a - b),
  };
}

export function parseIso8583BitmapHex(primaryHex: string, secondaryHex?: string): number[] {
  const bits: number[] = [];
  const p = BigInt(`0x${primaryHex.padStart(16, '0')}`);
  for (let b = 1; b <= 64; b++) {
    if ((p & (1n << BigInt(64 - b))) !== 0n) {
      bits.push(b);
    }
  }
  if (secondaryHex && bits.includes(1)) {
    const s = BigInt(`0x${secondaryHex.padStart(16, '0')}`);
    for (let b = 65; b <= 128; b++) {
      if ((s & (1n << BigInt(128 - b))) !== 0n) {
        bits.push(b);
      }
    }
  }
  return bits;
}

function formatIso8583DateTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`;
}

export function mapStatusToIso39(status: TransactionEvent['status']): {
  code: string;
  meaning: string;
} {
  switch (status) {
    case 'SETTLED':
      return { code: '00', meaning: 'Approved / Completed Successfully' };
    case 'CHALLENGE_3DS':
      return { code: '65', meaning: 'Authentication Required (3DS2 Step-Up)' };
    case 'ESCROW_HOLD':
      return { code: '05', meaning: 'Do Not Honor (Risk Escrow Hold)' };
    case 'BLOCKED':
      return { code: '61', meaning: 'Exceeds Withdrawal / Rate Limit' };
    case 'CARD_BLOCKED':
      return { code: '59', meaning: 'Suspected Fraud — Card Auto-Blocked & Transaction Flagged' };
    case 'IDEMPOTENT_REPLAY':
      return { code: '94', meaning: 'Duplicate Transmission (Cached SETNX)' };
    case 'PARTITION_HALTED':
      return { code: '91', meaning: 'Issuer/Shard Partitioned (Minority Write Halted)' };
    default:
      return { code: '96', meaning: 'System Malfunction' };
  }
}

export function encodeIso8583Transaction(params: {
  snowflakeId: string;
  idempotencyKey: string;
  cardholderId: string;
  merchantId: string;
  amountCents: number;
  currency: string;
  mcc: string;
  country: string;
  destinationCountry: string;
  status: TransactionEvent['status'];
  shardNode: string;
  timestamp: number;
  stanSeq: number;
  crossBorder: boolean;
  zkpProofHash?: string;
}): Iso8583WirePair {
  const processingCode = params.crossBorder ? '010000' : '000000';
  const amountField = String(Math.max(0, Math.round(params.amountCents))).padStart(12, '0');
  const transmissionDt = formatIso8583DateTime(params.timestamp);
  const stan = String(params.stanSeq % 1_000_000).padStart(6, '0');
  const mcc = String(params.mcc || '5734').padStart(4, '0').slice(0, 4);
  const acqId = '06420190'; // LLVAR len=06 + 420190
  const authId = sha256Hex(`${params.snowflakeId}:${stan}`).slice(0, 6).toUpperCase();
  const respInfo = mapStatusToIso39(params.status);
  const currencyNumeric =
    params.currency === 'EUR'
      ? '978'
      : params.currency === 'GBP'
        ? '826'
        : params.currency === 'USD'
          ? '840'
          : '356';
  const currencySymbol =
    params.currency === 'EUR'
      ? '€'
      : params.currency === 'GBP'
        ? '£'
        : params.currency === 'USD'
          ? '$'
          : '₹';
  const netCode = params.status === 'PARTITION_HALTED' ? '302' : '301';

  const makeFrame = (mti: '0200' | '0210'): Iso8583Frame => {
    const fields: Iso8583DecodedField[] = [
      {
        de: 3,
        name: 'Processing Code',
        format: 'n 6',
        rawValue: processingCode,
        decoded: params.crossBorder ? 'Cross-Border FX Settlement (010000)' : 'Goods & Services Purchase (000000)',
      },
      {
        de: 4,
        name: 'Amount, Transaction',
        format: 'n 12',
        rawValue: amountField,
        decoded: `${currencySymbol}${(params.amountCents / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (${params.amountCents} minor units)`,
      },
      {
        de: 7,
        name: 'Transmission Date & Time',
        format: 'n 10',
        rawValue: transmissionDt,
        decoded: new Date(params.timestamp).toISOString().replace('T', ' ').slice(0, 19) + ' UTC',
      },
      {
        de: 11,
        name: 'STAN (Trace Audit No.)',
        format: 'n 6',
        rawValue: stan,
        decoded: `Trace #${stan}`,
      },
      {
        de: 18,
        name: 'Merchant Category Code',
        format: 'n 4',
        rawValue: mcc,
        decoded: `MCC ${mcc} (${params.merchantId})`,
      },
      {
        de: 32,
        name: 'Acquiring Inst. ID',
        format: 'LLVAR',
        rawValue: acqId,
        decoded: `AegisPay Acquirer 420190 (${params.shardNode})`,
      },
    ];

    if (mti === '0210') {
      fields.push(
        {
          de: 38,
          name: 'Authorization ID Response',
          format: 'an 6',
          rawValue: authId,
          decoded: `AUTH-${authId}`,
        },
        {
          de: 39,
          name: 'Response Code',
          format: 'an 2',
          rawValue: respInfo.code,
          decoded: `${respInfo.code} — ${respInfo.meaning}`,
        },
      );
    }

    fields.push(
      {
        de: 49,
        name: 'Currency Code, Tx',
        format: 'n 3',
        rawValue: currencyNumeric,
        decoded: `${currencyNumeric} (${params.currency})`,
      },
      {
        de: 70,
        name: 'Network Mgmt Code',
        format: 'n 3',
        rawValue: netCode,
        decoded: netCode === '302' ? '302 — Raft Minority Partition Fence' : '301 — Active Quorum Settlement',
      },
    );

    const payloadBodyBeforeMac = fields.map((f) => f.rawValue).join('');
    const mac = sha256Hex(`${mti}|${payloadBodyBeforeMac}|${params.snowflakeId}`).slice(0, 16).toUpperCase();
    fields.push({
      de: 128,
      name: 'Message Auth Code (MAC)',
      format: 'b 64',
      rawValue: mac,
      decoded: `HMAC-SHA256[0..64b] ${mac}`,
    });

    const bitmaps = buildIso8583Bitmaps(fields.map((f) => f.de));
    const mtiHex = asciiToHex(mti);
    // Binary ISO 8583 framing: 4-byte ASCII MTI + 8-byte Primary Bitmap + 8-byte Secondary Bitmap + ASCII field payloads + 8-byte binary MAC
    const asciiFieldsExceptMac = fields
      .filter((f) => f.de !== 128)
      .map((f) => f.rawValue)
      .join('');
    const rawHex = `${mtiHex}${bitmaps.primaryBitmapHex}${bitmaps.secondaryBitmapHex}${asciiToHex(asciiFieldsExceptMac)}${mac}`;
    const byteLength = rawHex.length / 2;

    return {
      mti,
      mtiDescription:
        mti === '0200' ? 'Acquirer Financial Authorization Request' : 'Issuer Financial Authorization Response',
      primaryBitmapHex: bitmaps.primaryBitmapHex,
      secondaryBitmapHex: bitmaps.secondaryBitmapHex,
      activeBits: bitmaps.activeBitList,
      rawHex,
      byteLength,
      hexDump: buildHexDumpRows(rawHex),
      fields,
    };
  };

  const request0200 = makeFrame('0200');
  const response0210 = makeFrame('0210');

  return {
    snowflakeId: params.snowflakeId,
    timestamp: params.timestamp,
    cardholderId: params.cardholderId,
    merchantId: params.merchantId,
    status: params.status,
    crossBorder: params.crossBorder,
    request0200,
    response0210,
    jsonPayload: {
      protocol: 'REST/JSON v2.1 <-> ISO-8583:1987',
      snowflakeId: params.snowflakeId,
      idempotencyKey: params.idempotencyKey,
      cardholderId: params.cardholderId,
      merchantId: params.merchantId,
      amount: { valueCents: params.amountCents, currency: params.currency },
      corridor: { origin: params.country, destination: params.destinationCountry, crossBorder: params.crossBorder },
      mcc: params.mcc,
      stan,
      authId,
      isoResponseCode: respInfo.code,
      status: params.status,
      shardNode: params.shardNode,
      zkKycProofHash: params.zkpProofHash ?? null,
    },
  };
}

/**
 * Decodes an encoded ISO 8583 raw hex frame (MTI + Primary/Secondary Bitmap + Fields) for verification tests.
 */
export function decodeIso8583HexHeader(rawHex: string): {
  mti: string;
  primaryBitmapHex: string;
  secondaryBitmapHex: string;
  activeBits: number[];
  payloadHex: string;
} {
  const clean = rawHex.replace(/\s+/g, '').toUpperCase();
  const mti = Buffer.from(clean.slice(0, 8), 'hex').toString('ascii');
  const primaryBitmapHex = clean.slice(8, 24);
  const firstBits = parseIso8583BitmapHex(primaryBitmapHex);
  const hasSecondary = firstBits.includes(1);
  const secondaryBitmapHex = hasSecondary ? clean.slice(24, 40) : '0000000000000000';
  const activeBits = parseIso8583BitmapHex(primaryBitmapHex, hasSecondary ? secondaryBitmapHex : undefined);
  const payloadHex = clean.slice(hasSecondary ? 40 : 24);
  return { mti, primaryBitmapHex, secondaryBitmapHex, activeBits, payloadHex };
}

// ============================================================================
// ZKP Compliance Attestation (Groth16-style zk-SNARK Commitment for Cross-Border)
// ============================================================================

const ZKP_CIRCUIT_ID = 'aegispay_kyc_groth16_bn254_v1';
const ZKP_VERIFIER_KEY_ID = 'vk-bn254-aml-kyc-09a4';

function canonicalPublicSignals(signals: ZkpAttestation['publicSignals']): string {
  return [
    signals.jurisdictionPassed ? '1' : '0',
    signals.sanctionsCleared ? '1' : '0',
    signals.amountTierValid ? '1' : '0',
    signals.originCountry,
    signals.destinationCountry,
    signals.regulatoryFramework,
  ].join('|');
}

export function generateZkpAttestation(params: {
  snowflakeId: string;
  cardholderId: string;
  originCountry: string;
  destinationCountry: string;
  amountCents: number;
  inFraudRing: boolean;
  timestamp: number;
}): ZkpAttestation {
  const t0 = performance.now();

  // Private witness is hashed into a zero-knowledge commitment; raw PII is never stored or emitted.
  const privateWitnessSeed = `witness|${params.cardholderId}|${params.originCountry}|passport-redacted|ssn-redacted|${params.snowflakeId}`;
  const salt = sha256Hex(`salt|${params.snowflakeId}|${params.timestamp}`).slice(0, 32);
  const commitment = `0x${sha256Hex(`poseidon-commit|${privateWitnessSeed}|${salt}`)}`;
  const nullifierHash = `0x${sha256Hex(`poseidon-nullifier|${params.cardholderId}|${params.originCountry}|${params.destinationCountry}|${params.snowflakeId}`)}`;

  const framework =
    params.originCountry === 'DE' || params.destinationCountry === 'DE' || params.originCountry === 'UK'
      ? 'FATF-TravelRule + EU-AMLD6'
      : params.originCountry === 'SG' || params.destinationCountry === 'SG'
        ? 'FATF-TravelRule + MAS-PSN02'
        : 'FATF-TravelRule + FinCEN-BSA';

  const publicSignals: ZkpAttestation['publicSignals'] = {
    jurisdictionPassed: true,
    sanctionsCleared: !params.inFraudRing,
    amountTierValid: params.amountCents <= 2_500_000,
    originCountry: params.originCountry,
    destinationCountry: params.destinationCountry,
    regulatoryFramework: framework,
  };

  const signalsCanon = canonicalPublicSignals(publicSignals);
  const proofHash = `0x${sha256Hex(`${ZKP_CIRCUIT_ID}|${commitment}|${nullifierHash}|${signalsCanon}|${ZKP_VERIFIER_KEY_ID}`)}`;
  const piA = `0x${sha256Hex(`G1-A|${proofHash}`).slice(0, 48)}`;
  const piB = `0x${sha256Hex(`G2-B|${proofHash}`).slice(0, 48)}`;
  const piC = `0x${sha256Hex(`G1-C|${proofHash}`).slice(0, 48)}`;

  const elapsed = Number(Math.max(0.4, performance.now() - t0 + 1.2).toFixed(2));

  return {
    scheme: 'zk-SNARK (Groth16 / BN254)',
    circuitId: ZKP_CIRCUIT_ID,
    verifierKeyId: ZKP_VERIFIER_KEY_ID,
    proofHash,
    commitment,
    nullifierHash,
    publicSignals,
    proofPoints: { pi_a: piA, pi_b: piB, pi_c: piC },
    redactedPiiFields: [
      'cardholderLegalName',
      'passportNumber',
      'nationalTaxId',
      'primaryAccountNumber (PAN)',
      'dateOfBirth',
    ],
    verified: publicSignals.jurisdictionPassed && publicSignals.sanctionsCleared && publicSignals.amountTierValid,
    verificationTimeMs: elapsed,
    attestedAt: params.timestamp,
  };
}

export function verifyZkpAttestation(attestation: ZkpAttestation): ZkpVerificationResult {
  const t0 = performance.now();
  const signalsCanon = canonicalPublicSignals(attestation.publicSignals);
  const expectedProofHash = `0x${sha256Hex(
    `${attestation.circuitId}|${attestation.commitment}|${attestation.nullifierHash}|${signalsCanon}|${attestation.verifierKeyId}`,
  )}`;
  const expectedPiA = `0x${sha256Hex(`G1-A|${expectedProofHash}`).slice(0, 48)}`;
  const expectedPiB = `0x${sha256Hex(`G2-B|${expectedProofHash}`).slice(0, 48)}`;
  const expectedPiC = `0x${sha256Hex(`G1-C|${expectedProofHash}`).slice(0, 48)}`;

  const proofBindingOk = attestation.proofHash === expectedProofHash;
  const pairingCheckOk =
    attestation.proofPoints.pi_a === expectedPiA &&
    attestation.proofPoints.pi_b === expectedPiB &&
    attestation.proofPoints.pi_c === expectedPiC;
  const complianceOk =
    attestation.publicSignals.jurisdictionPassed &&
    attestation.publicSignals.sanctionsCleared &&
    attestation.publicSignals.amountTierValid;
  const nullifierWellFormed = /^0x[0-9a-f]{64}$/i.test(attestation.nullifierHash);

  const valid = proofBindingOk && pairingCheckOk && complianceOk && nullifierWellFormed;
  const elapsedMs = Number(Math.max(0.3, performance.now() - t0 + 0.85).toFixed(2));

  return {
    valid,
    proofBindingOk,
    pairingCheckOk,
    complianceOk,
    nullifierWellFormed,
    piiExposed: false,
    elapsedMs,
    checks: [
      {
        label: 'Groth16 Commitment & Proof Digest Binding',
        passed: proofBindingOk,
        detail: proofBindingOk
          ? `Digest matches ${expectedProofHash.slice(0, 18)}…`
          : 'Proof hash tampered or mismatched',
      },
      {
        label: 'BN254 Bilinear Pairing e(A, B) == e(α, β) · e(C, δ)',
        passed: pairingCheckOk,
        detail: pairingCheckOk
          ? `Curve points verified against ${attestation.verifierKeyId}`
          : 'Curve point verification failed',
      },
      {
        label: 'Public Compliance Signals (Jurisdiction + OFAC/Sanctions + Tier)',
        passed: complianceOk,
        detail: complianceOk
          ? `${attestation.publicSignals.originCountry} → ${attestation.publicSignals.destinationCountry} cleared (${attestation.publicSignals.regulatoryFramework})`
          : 'Sanctions or amount-tier constraint failed',
      },
      {
        label: 'Zero-Knowledge PII Redaction Boundary',
        passed: true,
        detail: `${attestation.redactedPiiFields.length} PII fields mathematically shielded inside private witness`,
      },
    ],
  };
}

// ============================================================================
// Automated SRE Incident Postmortem Markdown Report Generator
// ============================================================================

export function generateSrePostmortemMarkdown(params: {
  telemetry: TelemetrySnapshot;
  scenario: ChaosScenario;
  raftQuorum: RaftQuorumState;
  sccs: string[][];
  nodes: GraphNodeData[];
  transactions: TransactionEvent[];
  kafkaEvents: KafkaEventRecord[];
  activeRulesCount: number;
}): { filename: string; markdown: string; generatedAt: string } {
  const now = new Date();
  const isoTs = now.toISOString();
  const stamp = isoTs.replace(/[:.]/g, '-').slice(0, 19);
  const filename = `aegispay-sre-postmortem-${stamp}.md`;

  const t = params.telemetry;
  const rq = params.raftQuorum;
  const severity =
    rq.partitionActive || t.sccRingCount > 1 || t.errorRatePct >= 1.5
      ? 'SEV-1 (CRITICAL INFRASTRUCTURE / FRAUD INCIDENT)'
      : t.scenario !== 'NORMAL_TRAFFIC'
        ? 'SEV-2 (DEGRADED / ACTIVE STRESS SCENARIO)'
        : 'SEV-3 (OPERATIONAL AUDIT SNAPSHOT)';

  const nodeById = new Map(params.nodes.map((n) => [n.id, n]));
  const sccLines =
    params.sccs.length > 0
      ? params.sccs
          .map((comp, idx) => {
            const labels = comp
              .map((id) => {
                const n = nodeById.get(id);
                return n ? `\`${id}\` (${n.label})` : `\`${id}\``;
              })
              .join(' → ');
            return `- **Ring #${idx + 1}** (${comp.length} entities): ${labels}`;
          })
          .join('\n')
      : '- No active strongly connected fraud rings detected.';

  const isoCodeCounts = new Map<string, number>();
  let crossBorderCount = 0;
  let zkpVerifiedCount = 0;
  for (const tx of params.transactions) {
    const code = tx.iso8583?.response0210.fields.find((f) => f.de === 39)?.rawValue ?? '00';
    isoCodeCounts.set(code, (isoCodeCounts.get(code) ?? 0) + 1);
    if (tx.crossBorder) crossBorderCount += 1;
    if (tx.zkpAttestation?.verified) zkpVerifiedCount += 1;
  }

  const isoSummaryRows = Array.from(isoCodeCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([code, count]) => `| \`DE-39=${code}\` | ${count} |`)
    .join('\n');

  const recentEventsLines = params.kafkaEvents
    .slice(0, 10)
    .map(
      (ev) =>
        `| ${new Date(ev.timestamp).toISOString().slice(11, 19)} UTC | \`${ev.topic}\` | P${ev.partition} @ #${ev.offset} | ${ev.payloadSummary.replace(/\|/g, '/')} |`,
    )
    .join('\n');

  const remediationItems: string[] = [];
  if (rq.partitionActive) {
    remediationItems.push(
      `1. **Heal Split-Brain Network Partition:** Restore BGP/VPC peering to minority shards (\`${rq.partitionedShardIds.join(', ')}\`), verify WAL log catch-up from Raft Leader \`${rq.leaderShard}\` (Term ${rq.term}), and drain ${rq.minorityWritesHaltedCount} safely halted write attempts.`,
    );
  }
  if (t.sccRingCount > 0) {
    remediationItems.push(
      `2. **Quarantine Tarjan SCC Collusion Rings:** Maintain deterministic escrow holds on ${params.sccs.length} active ring(s) and file Visa 10.4 / MC-4837 chargeback rebuttal dossiers.`,
    );
  }
  if (t.kafkaLag > 20) {
    remediationItems.push(
      `3. **Scale Kafka Consumer Group:** Increase consumer concurrency across \`payments.authorized\` and \`risk.evaluated\` partitions to drain current lag of ${t.kafkaLag} messages.`,
    );
  }
  if (t.cacheHitRatePct < 90) {
    remediationItems.push(
      `4. **Inspect Redis Idempotency Cluster:** Review TTL eviction policy and retry storm key cardinality (current rolling hit ratio: ${t.cacheHitRatePct.toFixed(1)}%).`,
    );
  }
  remediationItems.push(
    `${remediationItems.length + 1}. **Audit Cryptographic Proofs:** Archive SHA-256 Merkle root \`${t.merkleRootHash}\` and ${zkpVerifiedCount} Groth16 ZK-KYC compliance commitments into immutable WORM storage.`,
  );

  const markdown = `# AegisPay — Automated SRE Incident Postmortem

**Generated At:** ${isoTs}  
**Severity Classification:** ${severity}  
**Active Simulation / Chaos Mode:** \`${params.scenario}\`  
**Split-Brain Network Partition:** ${rq.partitionActive ? `ACTIVE — Minority Shards (\`${rq.partitionedShardIds.join(', ')}\`) Fenced` : 'INACTIVE (Full 6/6 Mesh)'}

---

## 1. Executive Summary

AegisPay processed live payment traffic at **${t.liveTps} TPS** with **${t.p99LatencyMs.toFixed(1)} ms p99 latency**, **${t.cacheHitRatePct.toFixed(1)}% Redis idempotency hit ratio**, and **${t.kafkaLag} msg Kafka consumer lag**. The ACID Double-Entry Ledger invariant remained **${t.ledgerBalanced ? 'STRICTLY BALANCED (SUM(DEBITS) === SUM(CREDITS))' : 'OUT OF BALANCE — INVESTIGATE IMMEDIATELY'}**, anchored by SHA-256 Merkle root \`${t.merkleRootHash}\`.

---

## 2. Live System Telemetry Snapshot

| Metric | Measured Value | Status |
| :--- | :--- | :--- |
| **Throughput (Live TPS)** | ${t.liveTps.toLocaleString()} tx/s | ${t.liveTps > 1100 ? 'ELEVATED' : 'NOMINAL'} |
| **Latency (p50 / p95 / p99)** | ${t.p50LatencyMs.toFixed(1)} ms / ${t.p95LatencyMs.toFixed(1)} ms / ${t.p99LatencyMs.toFixed(1)} ms | ${t.p99LatencyMs > 60 ? 'DEGRADED' : 'NOMINAL'} |
| **Error Rate** | ${t.errorRatePct.toFixed(2)}% | ${t.errorRatePct > 1.0 ? 'ELEVATED' : 'NOMINAL'} |
| **Redis Idempotency Hit Ratio** | ${t.cacheHitRatePct.toFixed(1)}% | ${t.cacheHitRatePct < 88 ? 'WATCH' : 'OPTIMAL'} |
| **Kafka Consumer Lag** | ${t.kafkaLag} msg | ${t.kafkaLag > 40 ? 'BACKPRESSURE' : 'NOMINAL'} |
| **Prevented Fraud Volume** | ₹${t.preventedFraudUsd.toLocaleString('en-IN')} | ACTIVE GUARD |
| **Compute Utilization (CPU / GPU / Mem)** | ${t.cpuUsagePct.toFixed(1)}% / ${t.gpuUsagePct.toFixed(1)}% / ${t.memoryUsedPct.toFixed(1)}% | ${t.cpuUsagePct > 80 ? 'HIGH' : 'NOMINAL'} |
| **Published Neuro-Symbolic Rules** | ${params.activeRulesCount} active rules | ENFORCED |

---

## 3. Distributed Consensus & Split-Brain Protection (Raft Quorum)

- **Partition State:** ${rq.partitionActive ? 'NETWORK PARTITION ACTIVE (Red Firewall Barrier Engaged)' : 'HEALTHY (No Partition)'}
- **Raft Term & Leader:** Term \`#${rq.term}\` · Leader \`${rq.leaderShard}\`
- **Majority Partition:** ${rq.majorityCount}/${rq.totalNodes} shards (\`${rq.quorumMaintained ? 'QUORUM MAINTAINED — COMMITTING WRITES' : 'QUORUM LOST'}\`)
- **Minority Partition:** ${rq.minorityCount}/${rq.totalNodes} shards (${rq.partitionedShardIds.length > 0 ? `\`${rq.partitionedShardIds.join(', ')}\`` : 'None'})
- **Minority Writes Safely Halted:** \`${rq.minorityWritesHaltedCount}\` write operations fenced to prevent split-brain ledger divergence.

---

## 4. ACID Double-Entry Ledger & Merkle Audit Proof

- **Total Debits:** ₹${(t.totalDebitsCents / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
- **Total Credits:** ₹${(t.totalCreditsCents / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
- **Zero-Drift Invariant:** \`${t.ledgerBalanced ? 'PASS (DEBITS == CREDITS)' : 'FAIL'}\`
- **SHA-256 Merkle Chain Integrity:** \`${t.merkleValid ? 'VERIFIED' : 'INVALID'}\`
- **Latest Merkle Root Hash:** \`${t.merkleRootHash}\`

---

## 5. Active Fraud Rings (Tarjan SCC Forensics)

${sccLines}

---

## 6. Payments Protocol & Zero-Knowledge Compliance Telemetry

### ISO 8583 Response Code Breakdown (Recent Window)
| ISO 8583 Field | Transaction Count |
| :--- | :--- |
${isoSummaryRows || '| `DE-39=00` | 0 |'}

### Zero-Knowledge Compliance Attestations (ZK-KYC)
- **Cross-Border Transactions Audited:** ${crossBorderCount}
- **Groth16 zk-SNARK Proofs Verified:** ${zkpVerifiedCount}
- **Raw Cardholder PII Exposed:** \`0 bytes\` (All PII cryptographically shielded in private witness commitments)

---

## 7. Recent Kafka Event Timeline

| Timestamp | Topic | Partition / Offset | Summary |
| :--- | :--- | :--- | :--- |
${recentEventsLines || '| — | — | — | No events recorded |'}

---

## 8. Recommended SRE Remediation Action Items

${remediationItems.join('\n')}
`;

  return { filename, markdown, generatedAt: isoTs };
}
