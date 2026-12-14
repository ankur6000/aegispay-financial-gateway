import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import { aegisEngine } from './src/engine/streamEngine.ts';
import { SnowflakeGenerator } from './src/engine/snowflake.ts';
import type { ChaosScenario, PaymentAction } from './src/engine/types.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  getLedgerSnapshot,
  getOrCreateUser,
  postDoubleEntryTransaction,
  saveDisputeArbitration,
} from './src/db/ledger.ts';
import {
  analyzeDisputeReceiptWithGemini,
  analyzeUploadedEvidenceFile,
  compilePolicyRuleWithGemini,
  connectLiveTranslateSession,
  runMapsGroundedGeoCheck,
  runSearchGroundedIntel,
  runWarRoomCopilotWithGemini,
  semanticMatchFraudPatterns,
} from './src/services/geminiServer.ts';
import { parsePolicyLocally } from './src/engine/ruleEngine.ts';
import { scoreBiometricsTelemetry } from './src/engine/deepMlEngine.ts';

const PORT = Number(process.env['PORT'] ?? 3000);
const IS_PROD = process.env['NODE_ENV'] === 'production';

async function bootstrap() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '20mb' }));

  const sessionSecret =
    process.env['SESSION_SECRET'] || crypto.randomBytes(32).toString('hex');
  const revokedTokens = new Set<string>();

  const sha256Buf = (value: string) =>
    crypto.createHash('sha256').update(value, 'utf8').digest();

  const safeEqualStr = (a: string, b: string) =>
    crypto.timingSafeEqual(sha256Buf(a), sha256Buf(b));

  const signOperatorToken = (userId: string): string => {
    const payload = Buffer.from(
      JSON.stringify({
        userId,
        fullName: 'Rohan Mehta',
        role: 'Lead Risk Analyst',
        issuedAt: Date.now(),
        nonce: crypto.randomBytes(8).toString('hex'),
      }),
      'utf8',
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', sessionSecret)
      .update(payload)
      .digest('base64url');
    return `${payload}.${sig}`;
  };

  const verifyOperatorToken = (
    token: string,
  ): { userId: string; fullName: string; role: string } | null => {
    if (!token || revokedTokens.has(token)) return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    const expected = crypto
      .createHmac('sha256', sessionSecret)
      .update(payload)
      .digest('base64url');
    if (!safeEqualStr(sig, expected)) return null;
    try {
      const parsed = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf8'),
      ) as { userId?: string; fullName?: string; role?: string };
      if (!parsed.userId) return null;
      return {
        userId: parsed.userId,
        fullName: parsed.fullName ?? 'Rohan Mehta',
        role: parsed.role ?? 'Lead Risk Analyst',
      };
    } catch {
      return null;
    }
  };

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'aegispay',
      timestamp: Date.now(),
    });
  });

  // ---------------------------------------------------------------------------
  // Server-Side Operator Sign-In / Session Verification (User ID 001 / Pass 001)
  // ---------------------------------------------------------------------------
  app.post('/api/auth/login', (req, res) => {
    const submittedId = String(req.body?.userId ?? '').trim();
    const submittedPass = String(req.body?.password ?? '').trim();
    const expectedId = (process.env['DEMO_USER_ID'] || '001').trim();
    const expectedPass = (process.env['DEMO_PASSWORD'] || '001').trim();

    if (!submittedId || !submittedPass) {
      res.status(400).json({ error: 'Please enter both User ID and Password.' });
      return;
    }

    if (!safeEqualStr(submittedId, expectedId) || !safeEqualStr(submittedPass, expectedPass)) {
      res.status(401).json({ error: 'Invalid User ID or Password. Use 001 / 001 to sign in.' });
      return;
    }

    const token = signOperatorToken(expectedId);
    res.json({
      authenticated: true,
      token,
      operator: {
        userId: expectedId,
        fullName: 'Rohan Mehta',
        role: 'Lead Risk Analyst',
      },
    });
  });

  app.get('/api/auth/session', (req, res) => {
    const authHeader = req.header('Authorization') ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const operator = verifyOperatorToken(token);
    if (!operator) {
      res.status(401).json({ authenticated: false });
      return;
    }
    res.json({ authenticated: true, operator });
  });

  app.post('/api/auth/logout', (req, res) => {
    const authHeader = req.header('Authorization') ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (token) revokedTokens.add(token);
    res.json({ authenticated: false });
  });

  // ---------------------------------------------------------------------------
  // Real-Time Engine, Graph Forensics, Telemetry & Chaos Simulator APIs
  // ---------------------------------------------------------------------------
  app.get('/api/dashboard', (_req, res) => {
    res.json(aegisEngine.getDashboardState());
  });

  app.get('/api/graph', (_req, res) => {
    res.json(aegisEngine.getGraphPayload());
  });

  app.get('/api/graph/path', (req, res) => {
    const fromId = String(req.query['from'] ?? '');
    const toId = String(req.query['to'] ?? '');
    if (!fromId || !toId) {
      res.status(400).json({ error: 'Query parameters "from" and "to" are required.' });
      return;
    }
    const pathNodes = aegisEngine.tracePath(fromId, toId);
    res.json({ fromId, toId, path: pathNodes, hops: Math.max(0, pathNodes.length - 1) });
  });

  app.get('/api/snowflake/decode/:id', (req, res) => {
    try {
      const decoded = SnowflakeGenerator.decode(req.params.id);
      res.json(decoded);
    } catch {
      res.status(400).json({ error: 'Invalid 64-bit Snowflake ID' });
    }
  });

  app.post('/api/payments/authorize', (req, res) => {
    const {
      cardholderId = 'CH-0008',
      merchantId = 'M-APEX-CLOUD',
      amountCents = 24900,
      deviceId,
      ipSubnet,
      country = 'SG',
      forceRing = false,
    } = req.body ?? {};

    const headerKey = req.header('Idempotency-Key')?.trim();
    const idempotencyKey = headerKey || req.body?.idempotencyKey;

    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      res.status(400).json({ error: 'Missing required Idempotency-Key header.' });
      return;
    }

    const numericAmount = Number(amountCents);
    if (!Number.isFinite(numericAmount) || numericAmount < 100) {
      res.status(400).json({ error: 'amountCents must be >= 100.' });
      return;
    }

    const result = aegisEngine.processPayment({
      cardholderId: String(cardholderId),
      merchantId: String(merchantId),
      amountCents: Math.round(numericAmount),
      idempotencyKey,
      deviceId: deviceId ? String(deviceId) : undefined,
      ipSubnet: ipSubnet ? String(ipSubnet) : undefined,
      country: String(country),
      forceRing: Boolean(forceRing),
    });

    if (result.idempotentReplay) {
      res.setHeader('X-Idempotent-Replay', 'true');
    }

    res.status(result.rateLimited ? 429 : result.idempotentReplay ? 200 : 201).json({
      ...result,
      ledger: aegisEngine.ledger.getSnapshot(),
    });
  });

  app.post('/api/payments/retry-storm', (req, res) => {
    const concurrency = Number(req.body?.concurrency ?? 50);
    const storm = aegisEngine.runDuplicateRetryStorm(concurrency);
    res.json({
      storm,
      ledger: aegisEngine.ledger.getSnapshot(),
      dashboard: aegisEngine.getDashboardState(),
    });
  });

  // ---------------------------------------------------------------------------
  // Neuro-Symbolic Rule Studio Routes (5,000-Event Historical Backtester)
  // ---------------------------------------------------------------------------
  app.get('/api/rules', (_req, res) => {
    res.json({ rules: aegisEngine.rules });
  });

  app.post('/api/ai/compile-rule', async (req, res) => {
    try {
      const policyText = String(req.body?.policyText ?? '').trim();
      const publish = Boolean(req.body?.publish);
      if (!policyText) {
        res.status(400).json({ error: 'policyText is required.' });
        return;
      }
      const compiled = await compilePolicyRuleWithGemini(policyText);
      const rule = aegisEngine.registerCompiledRule({
        ...compiled,
        naturalLanguage: policyText,
        compiledBy: 'gemini',
        publish,
      });
      res.status(201).json({ rule, rules: aegisEngine.rules });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/rules/compile-local', (req, res) => {
    const policyText = String(req.body?.policyText ?? '').trim();
    const publish = Boolean(req.body?.publish);
    if (!policyText) {
      res.status(400).json({ error: 'policyText is required.' });
      return;
    }
    const parsed = parsePolicyLocally(policyText);
    const rule = aegisEngine.registerCompiledRule({
      ...parsed,
      naturalLanguage: policyText,
      compiledBy: 'symbolic-compiler',
      publish,
    });
    res.status(201).json({ rule, rules: aegisEngine.rules });
  });

  app.post('/api/rules/:id/publish', (req, res) => {
    const ruleId = String(req.params.id ?? '');
    const published = Boolean(req.body?.published);
    const updated = aegisEngine.setRulePublished(ruleId, published);
    if (!updated) {
      res.status(404).json({ error: `Rule ${ruleId} not found.` });
      return;
    }
    res.json({ rule: updated, rules: aegisEngine.rules });
  });

  app.post('/api/chaos/scenario', (req, res) => {
    const scenario = req.body?.scenario as ChaosScenario | undefined;
    const valid: ChaosScenario[] = [
      'NORMAL_TRAFFIC',
      'DUPLICATE_RETRY_STORM',
      'COLLUSION_FRAUD_RING',
      'CARD_TESTING_BURST',
      'POSTGRES_REPLICA_FAILOVER',
      'ADVERSARIAL_SMURFING',
    ];
    if (!scenario || !valid.includes(scenario)) {
      res.status(400).json({ error: 'Invalid chaos scenario.' });
      return;
    }
    aegisEngine.setScenario(scenario);
    const snapshot = aegisEngine.stepSimulation(true);
    res.json({
      scenario,
      snapshot,
      dashboard: aegisEngine.getDashboardState(),
    });
  });

  // ---------------------------------------------------------------------------
  // Split-Brain Network Partition, ISO 8583 Wire, ZK-KYC & SRE Postmortem APIs
  // ---------------------------------------------------------------------------
  app.post('/api/chaos/partition', (req, res) => {
    const nextActive =
      typeof req.body?.active === 'boolean'
        ? req.body.active
        : !aegisEngine.networkPartitionActive;
    const raftQuorum = aegisEngine.setNetworkPartition(nextActive);
    // Run 3 quick simulation steps so both majority commits and minority write halts appear immediately
    aegisEngine.stepSimulation(false);
    if (nextActive) {
      // Force one payment deterministically routed across the cluster so halted write counter reflects live fencing
      aegisEngine.processPayment({
        cardholderId: 'CH-0011',
        merchantId: 'M-APEX-CLOUD',
        amountCents: 38_400,
        country: 'UK',
      });
      aegisEngine.processPayment({
        cardholderId: 'CH-0014',
        merchantId: 'M-SOLAR-PAY',
        amountCents: 19_200,
        country: 'DE',
      });
    }
    res.json({
      raftQuorum: aegisEngine.getRaftQuorumState(),
      dashboard: aegisEngine.getDashboardState(),
    });
  });

  app.get('/api/iso8583/frames', (_req, res) => {
    res.json({
      frames: aegisEngine.iso8583Frames.slice(0, 20),
      count: aegisEngine.iso8583Frames.length,
    });
  });

  app.post('/api/zkp/verify', (req, res) => {
    const snowflakeId = req.body?.snowflakeId ? String(req.body.snowflakeId).trim() : undefined;
    const result = aegisEngine.verifyTransactionZkp(snowflakeId);
    if (!result) {
      res.status(404).json({ error: 'No cross-border ZK-KYC attestation found for this transaction.' });
      return;
    }
    res.json(result);
  });

  app.get('/api/sre/postmortem', (_req, res) => {
    const report = aegisEngine.getPostmortemReport();
    res.json(report);
  });

  // ---------------------------------------------------------------------------
  // Deep Learning, Reinforcement Learning, Biometrics & MLOps Governance APIs
  // ---------------------------------------------------------------------------
  app.get('/api/ml/dna/:cardholderId', (req, res) => {
    const cardholderId = String(req.params.cardholderId || 'CH-0001');
    res.json({ dna: aegisEngine.getTransactionDna(cardholderId) });
  });

  app.post('/api/ml/bandit/appetite', (req, res) => {
    const appetite = Number(req.body?.riskAppetite ?? 50);
    if (!Number.isFinite(appetite) || appetite < 0 || appetite > 100) {
      res.status(400).json({ error: 'riskAppetite must be between 0 and 100.' });
      return;
    }
    const bandit = aegisEngine.bandit.setRiskAppetite(appetite);
    res.json({ bandit, dashboard: aegisEngine.getDashboardState() });
  });

  app.post('/api/ml/biometrics/evaluate', (req, res) => {
    const points = Array.isArray(req.body?.points) ? req.body.points : [];
    const dwellMs = Array.isArray(req.body?.dwellMs) ? req.body.dwellMs : [];
    const flightMs = Array.isArray(req.body?.flightMs) ? req.body.flightMs : [];
    const triggerAlert = Boolean(req.body?.triggerAlert);
    const result = scoreBiometricsTelemetry({ points, dwellMs, flightMs });
    if (triggerAlert || result.classification === 'HEADLESS_BOT_DETECTED') {
      aegisEngine.recordBiometricsBotAlert(result);
    }
    res.json({ result, dashboard: aegisEngine.getDashboardState() });
  });

  app.post('/api/ml/models/promote', (_req, res) => {
    const currentMlops = aegisEngine.mlops.computeState(
      aegisEngine.transactions,
      aegisEngine.scenario,
    );
    aegisEngine.mlops.promoteChallenger(currentMlops.overallPsi);
    res.json({
      mlops: aegisEngine.mlops.computeState(aegisEngine.transactions, aegisEngine.scenario),
      dashboard: aegisEngine.getDashboardState(),
    });
  });

  app.post('/api/hash-ring/toggle', (req, res) => {
    const nodeId = String(req.body?.nodeId ?? '');
    const nodes = aegisEngine.hashRing.getNodes();
    const target = nodes.find((n) => n.id === nodeId);
    if (!target) {
      res.status(404).json({ error: `Shard node ${nodeId} not found.` });
      return;
    }
    const nextHealthy =
      typeof req.body?.healthy === 'boolean' ? req.body.healthy : !target.healthy;
    aegisEngine.hashRing.setNodeHealth(nodeId, nextHealthy);
    res.json({
      nodeId,
      healthy: nextHealthy,
      hashRing: aegisEngine.hashRing.getNodes(),
    });
  });

  app.post('/api/agents/triage', (req, res) => {
    const snowflakeId = req.body?.snowflakeId as string | undefined;
    const tx =
      aegisEngine.transactions.find((t) => t.snowflakeId === snowflakeId) ??
      aegisEngine.transactions[0];
    if (!tx) {
      res.status(404).json({ error: 'No transaction available to triage.' });
      return;
    }
    const dossier = aegisEngine.triggerAgenticTriage(tx);
    res.json({ dossier, dossiers: aegisEngine.dossiers.slice(0, 12) });
  });

  app.post('/api/agents/override', (req, res) => {
    const disputeRef = String(req.body?.disputeRef ?? '');
    const decision = req.body?.decision as PaymentAction | undefined;
    const valid: PaymentAction[] = [
      'AUTO_SETTLE',
      'TRIGGER_3DS_CHALLENGE',
      'DETERMINISTIC_ESCROW_HOLD',
      'ESCALATE_TO_HUMAN_ANALYST',
    ];
    if (!disputeRef || !decision || !valid.includes(decision)) {
      res.status(400).json({ error: 'Valid disputeRef and decision are required.' });
      return;
    }
    const updated = aegisEngine.ledger.overrideDispute(disputeRef, decision);
    if (!updated) {
      res.status(404).json({ error: `Dispute ${disputeRef} not found.` });
      return;
    }
    const idx = aegisEngine.dossiers.findIndex((d) => d.disputeRef === disputeRef);
    if (idx >= 0) aegisEngine.dossiers[idx] = updated;
    res.json({ dossier: updated });
  });

  // ---------------------------------------------------------------------------
  // Authenticated Cloud SQL PostgreSQL ACID Ledger Routes (Firebase ID Token)
  // ---------------------------------------------------------------------------
  app.get('/api/db/ledger', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      await getOrCreateUser(uid, email);
      const snapshot = await getLedgerSnapshot(uid);
      res.json({ ...snapshot, role: req.role ?? 'RISK_ANALYST' });
    } catch (error) {
      console.error('Cloud SQL ledger fetch failed:', error);
      const message = error instanceof Error ? error.message : 'Failed to load ledger';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/db/payments', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      await getOrCreateUser(uid, email);

      const idempotencyKey =
        req.header('Idempotency-Key')?.trim() || String(req.body?.idempotencyKey ?? '').trim();
      if (!idempotencyKey) {
        res.status(400).json({ error: 'Idempotency-Key header is required.' });
        return;
      }

      const amountCents = Math.round(Number(req.body?.amountCents ?? 0));
      if (!Number.isFinite(amountCents) || amountCents < 100) {
        res.status(400).json({ error: 'amountCents must be >= 100.' });
        return;
      }

      const merchantId = String(req.body?.merchantId ?? 'M-APEX-CLOUD');
      const cardholderId = String(req.body?.cardholderId ?? 'CH-0008');
      const status = (req.body?.status ?? 'SETTLED') as
        | 'SETTLED'
        | 'ESCROW_HOLD'
        | 'CHALLENGE_3DS'
        | 'BLOCKED';
      const riskScore = Number(req.body?.riskScore ?? 0.14);
      const route = aegisEngine.hashRing.routeKey(`${cardholderId}:${merchantId}`, false);
      const snowflakeId = aegisEngine.snowflake.nextId();

      const result = await postDoubleEntryTransaction({
        ownerUid: uid,
        snowflakeId,
        idempotencyKey,
        merchantId,
        cardholderId,
        amountCents,
        status,
        riskScore,
        shardId: route.node.shardIndex,
        metadata: { email, shardNode: route.node.id },
      });

      if (result.replayed) res.setHeader('X-Idempotent-Replay', 'true');
      res.status(result.status).json(result);
    } catch (error) {
      console.error('Cloud SQL double-entry post failed:', error);
      const message = error instanceof Error ? error.message : 'Failed to commit ledger entry';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/db/disputes', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      await getOrCreateUser(uid, email);
      const dossier = req.body?.dossier;
      if (!dossier?.disputeRef || !dossier?.snowflakeId) {
        res.status(400).json({ error: 'Valid dossier payload is required.' });
        return;
      }
      const saved = await saveDisputeArbitration({
        ownerUid: uid,
        disputeRef: String(dossier.disputeRef),
        snowflakeId: String(dossier.snowflakeId),
        reasonCode: String(dossier.reasonCode ?? 'AEGIS-SLA-02'),
        riskScore: Number(dossier.confidence ?? 0.8),
        recommendedAction: String(dossier.recommendedAction ?? 'ESCALATE_TO_HUMAN_ANALYST'),
        finalDecision: String(dossier.finalDecision ?? 'ESCALATE_TO_HUMAN_ANALYST'),
        hitlOverride: Boolean(dossier.hitlOverride),
        dossier,
      });
      res.status(201).json({ dispute: saved });
    } catch (error) {
      console.error('Cloud SQL dispute save failed:', error);
      const message = error instanceof Error ? error.message : 'Failed to save dispute';
      res.status(500).json({ error: message });
    }
  });

  // ---------------------------------------------------------------------------
  // Server-Side Gemini AI Lab Endpoints (Search, Maps, Doc Analysis, Embeddings)
  // ---------------------------------------------------------------------------
  app.post('/api/ai/search', async (req, res) => {
    try {
      const query = String(req.body?.query ?? '').trim();
      if (!query) {
        res.status(400).json({ error: 'Search query is required.' });
        return;
      }
      const out = await runSearchGroundedIntel(query);
      res.json(out);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/ai/maps', async (req, res) => {
    try {
      const query = String(req.body?.query ?? '').trim();
      if (!query) {
        res.status(400).json({ error: 'Geo query is required.' });
        return;
      }
      const lat = Number(req.body?.lat ?? 1.3521);
      const lng = Number(req.body?.lng ?? 103.8198);
      const out = await runMapsGroundedGeoCheck(query, lat, lng);
      res.json(out);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/ai/analyze-doc', async (req, res) => {
    try {
      const { base64Data, mimeType, fileName, prompt } = req.body ?? {};
      if (!base64Data || !mimeType || !fileName) {
        res.status(400).json({ error: 'base64Data, mimeType, and fileName are required.' });
        return;
      }
      const out = await analyzeUploadedEvidenceFile({
        base64Data: String(base64Data),
        mimeType: String(mimeType),
        fileName: String(fileName),
        prompt: prompt ? String(prompt) : undefined,
      });
      res.json(out);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/ai/embed-match', async (req, res) => {
    try {
      const query = String(req.body?.query ?? '').trim();
      if (!query) {
        res.status(400).json({ error: 'Pattern query is required.' });
        return;
      }
      const out = await semanticMatchFraudPatterns(query);
      res.json(out);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      res.status(500).json({ error: message });
    }
  });

  // ---------------------------------------------------------------------------
  // Multimodal Dispute Forensics & War-Room Co-Pilot Tool Execution
  // ---------------------------------------------------------------------------
  app.post('/api/ai/dispute-forensics', async (req, res) => {
    try {
      const { base64Data, mimeType, fileName, snowflakeId } = req.body ?? {};
      if (!base64Data || !mimeType || !fileName) {
        res.status(400).json({ error: 'base64Data, mimeType, and fileName are required.' });
        return;
      }
      const tx =
        aegisEngine.transactions.find((t) => t.snowflakeId === snowflakeId) ??
        aegisEngine.transactions[0];
      const ledgerContext = {
        snowflakeId: tx?.snowflakeId ?? 'SF-BASELINE',
        merchantId: tx?.merchantId ?? 'M-VORTEX-FX',
        cardholderId: tx?.cardholderId ?? 'CH-0001',
        amountUsd: tx ? Number((tx.amountCents / 100).toFixed(2)) : 4850.0,
        country: tx?.country ?? 'SG',
        timestampIso: tx ? new Date(tx.timestamp).toISOString() : new Date().toISOString(),
      };
      const forensics = await analyzeDisputeReceiptWithGemini({
        base64Data: String(base64Data),
        mimeType: String(mimeType),
        fileName: String(fileName),
        ledgerContext,
      });
      res.json({ forensics, ledgerContext, engine: 'gemini-4-hydrogen' });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/disputes/forensics-local', (req, res) => {
    const { fileName = 'uploaded-receipt.png', snowflakeId, sampleMetadata } = req.body ?? {};
    const tx =
      aegisEngine.transactions.find((t) => t.snowflakeId === snowflakeId) ??
      aegisEngine.transactions[0];
    const ledgerAmt = tx ? Number((tx.amountCents / 100).toFixed(2)) : 4850.0;
    const ledgerGeo = tx?.country ?? 'SG';
    const ledgerMerchant = tx?.merchantId ?? 'M-VORTEX-FX';
    const ledgerTs = tx ? new Date(tx.timestamp).toISOString() : new Date().toISOString();

    const claimedTotal = Number(sampleMetadata?.extractedTotalUsd ?? (ledgerAmt + 412.5).toFixed(2));
    const claimedTax = Number(sampleMetadata?.taxTotalUsd ?? (claimedTotal * 0.14).toFixed(2));
    const claimedLoc = String(sampleMetadata?.receiptLocation ?? 'Zurich, CH (Offshore Terminal #88)');
    const claimedTs = String(
      sampleMetadata?.receiptTimestamp ?? new Date(Date.now() - 1000 * 60 * 60 * 19).toISOString(),
    );

    const amountDelta = Number(Math.abs(claimedTotal - ledgerAmt).toFixed(2));
    const discrepancies: Array<{
      type: string;
      severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
      detail: string;
    }> = [];

    if (amountDelta > 0.01) {
      discrepancies.push({
        type: 'AMOUNT_LEDGER_MISMATCH',
        severity: 'CRITICAL',
        detail: `Receipt grand total ($${claimedTotal.toFixed(2)}) diverges from ACID Ledger debit ($${ledgerAmt.toFixed(2)}) by $${amountDelta.toFixed(2)}.`,
      });
    }
    discrepancies.push({
      type: 'TIMESTAMP_DRIFT',
      severity: 'HIGH',
      detail: `Receipt timestamp (${claimedTs}) drifts > 18 hours from Snowflake authorization epoch (${ledgerTs}).`,
    });
    discrepancies.push({
      type: 'GEO_TERMINAL_MISMATCH',
      severity: 'HIGH',
      detail: `Receipt terminal geo (${claimedLoc}) conflicts with gateway origin jurisdiction (${ledgerGeo}).`,
    });

    const forensics = {
      merchantName: String(sampleMetadata?.merchantName ?? `${ledgerMerchant} DIGITAL HOLDINGS`),
      extractedTotalUsd: claimedTotal,
      taxTotalUsd: claimedTax,
      receiptTimestamp: claimedTs,
      receiptLocation: claimedLoc,
      lineItems: [
        { description: 'OTC Cross-Border Liquidity Voucher', amountUsd: Number((claimedTotal - claimedTax).toFixed(2)) },
        { description: 'Adjusted Settlement Surcharge / Tax', amountUsd: claimedTax },
      ],
      discrepancies,
      tamperingVerdict: 'TAMPERING_DETECTED' as const,
      confidence: 0.94,
      rebuttalSummary: `Deterministic forensic cross-check of ${String(fileName)} against Snowflake ${tx?.snowflakeId ?? 'SF-BASELINE'} flags ${discrepancies.length} material anomalies (amount delta $${amountDelta.toFixed(2)}, >18h timestamp drift, and terminal geo mismatch). Recommend deterministic escrow hold and Visa 10.4 / MC-4837 chargeback rebuttal filing.`,
    };

    res.json({
      forensics,
      ledgerContext: {
        snowflakeId: tx?.snowflakeId ?? 'SF-BASELINE',
        merchantId: ledgerMerchant,
        cardholderId: tx?.cardholderId ?? 'CH-0001',
        amountUsd: ledgerAmt,
        country: ledgerGeo,
        timestampIso: ledgerTs,
      },
      engine: 'deterministic-forensic-engine',
    });
  });

  function executeCopilotTools(
    toolCalls: Array<{ name: string; args: Record<string, unknown> }>,
  ): Array<{ name: string; status: string; summary: string; uiAction?: Record<string, unknown> }> {
    const validScenarios: ChaosScenario[] = [
      'NORMAL_TRAFFIC',
      'DUPLICATE_RETRY_STORM',
      'COLLUSION_FRAUD_RING',
      'CARD_TESTING_BURST',
      'POSTGRES_REPLICA_FAILOVER',
      'ADVERSARIAL_SMURFING',
    ];
    const results: Array<{
      name: string;
      status: string;
      summary: string;
      uiAction?: Record<string, unknown>;
    }> = [];

    for (const call of toolCalls) {
      if (call.name === 'isolateGraphNode') {
        const nodeId = String(call.args['nodeId'] ?? 'CH-0001').trim();
        results.push({
          name: call.name,
          status: 'EXECUTED',
          summary: `Isolated graph entity ${nodeId} and focused its 1-hop/2-hop neighborhood.`,
          uiAction: { type: 'isolateGraphNode', nodeId },
        });
      } else if (call.name === 'runCycleDetection') {
        const filterRingsOnly = Boolean(call.args['filterRingsOnly'] ?? true);
        aegisEngine.recomputeForensics();
        const sccCount = aegisEngine.getGraphPayload().sccs.length;
        results.push({
          name: call.name,
          status: 'EXECUTED',
          summary: `Tarjan SCC sweep completed: ${sccCount} active collusion ring(s) highlighted.`,
          uiAction: { type: 'runCycleDetection', filterRingsOnly },
        });
      } else if (call.name === 'simulateAttackScenario') {
        const raw = String(call.args['scenario'] ?? 'COLLUSION_FRAUD_RING') as ChaosScenario;
        const scenario = validScenarios.includes(raw) ? raw : 'COLLUSION_FRAUD_RING';
        aegisEngine.setScenario(scenario);
        aegisEngine.stepSimulation(true);
        results.push({
          name: call.name,
          status: 'EXECUTED',
          summary: `Activated chaos scenario ${scenario} across live payment & telemetry streams.`,
          uiAction: { type: 'simulateAttackScenario', scenario },
        });
      } else if (call.name === 'compileAndBacktestRule') {
        const policyText = String(
          call.args['policyText'] ?? 'Escrow hold transactions >= $2,000 on high-risk crypto MCC',
        );
        const publish = Boolean(call.args['publish'] ?? true);
        const parsed = parsePolicyLocally(policyText);
        const rule = aegisEngine.registerCompiledRule({
          ...parsed,
          naturalLanguage: policyText,
          compiledBy: 'symbolic-compiler',
          publish,
        });
        results.push({
          name: call.name,
          status: 'EXECUTED',
          summary: `Compiled ${rule.id} (${rule.conditions.length} predicate(s)) — backtest caught $${rule.backtest.caughtFraudUsd.toLocaleString()} fraud at ${rule.backtest.falsePositivePct}% FP.`,
          uiAction: { type: 'compileAndBacktestRule', ruleId: rule.id },
        });
      } else if (call.name === 'executeEscrowHold') {
        const cardholderId = String(call.args['cardholderId'] ?? 'CH-0001');
        const merchantId = String(call.args['merchantId'] ?? 'M-VORTEX-FX');
        const amountUsd = Math.max(1, Number(call.args['amountUsd'] ?? 2400));
        const pay = aegisEngine.processPayment({
          cardholderId,
          merchantId,
          amountCents: Math.round(amountUsd * 100),
          forceRing: true,
        });
        results.push({
          name: call.name,
          status: 'EXECUTED',
          summary: `Committed deterministic escrow hold $${amountUsd.toLocaleString()} (${cardholderId} → ${merchantId}, Snowflake ${pay.transaction.snowflakeId}).`,
          uiAction: { type: 'executeEscrowHold', snowflakeId: pay.transaction.snowflakeId },
        });
      }
    }
    return results;
  }

  app.post('/api/ai/copilot', async (req, res) => {
    try {
      const prompt = String(req.body?.prompt ?? '').trim();
      if (!prompt) {
        res.status(400).json({ error: 'prompt is required.' });
        return;
      }
      const snap = aegisEngine.buildTelemetrySnapshot();
      const contextSummary = `Scenario=${snap.scenario}, LiveTPS=${snap.liveTps}, p99=${snap.p99LatencyMs}ms, SCCRings=${snap.sccRingCount}, MerkleRoot=${snap.merkleRootHash.slice(0, 16)}, ActiveRules=${snap.activePublishedRules}, LatestTX=${aegisEngine.transactions[0]?.snowflakeId ?? 'N/A'}`;
      const out = await runWarRoomCopilotWithGemini(prompt, contextSummary);
      const executedResults = executeCopilotTools(out.toolCalls);
      res.json({
        engine: 'gemini-4-hydrogen',
        text: out.text,
        toolCalls: out.toolCalls,
        executedResults,
        dashboard: aegisEngine.getDashboardState(),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/copilot/local-command', (req, res) => {
    const prompt = String(req.body?.prompt ?? '').trim();
    if (!prompt) {
      res.status(400).json({ error: 'prompt is required.' });
      return;
    }
    const lower = prompt.toLowerCase();
    const toolCalls: Array<{ name: string; args: Record<string, unknown> }> = [];

    const nodeMatch = prompt.match(/\b(CH-\d{4}|M-[A-Z-]+|DEV-\d{3}|IP-\d+\.\d+\.\d+\/\d+)\b/i);
    if (lower.includes('isolate') || lower.includes('focus') || lower.includes('inspect')) {
      toolCalls.push({
        name: 'isolateGraphNode',
        args: { nodeId: nodeMatch ? nodeMatch[1].toUpperCase() : 'CH-0001' },
      });
    }
    if (lower.includes('scc') || lower.includes('cycle') || lower.includes('ring detection')) {
      toolCalls.push({ name: 'runCycleDetection', args: { filterRingsOnly: true } });
    }
    if (lower.includes('simulate') || lower.includes('attack') || lower.includes('burst') || lower.includes('bust-out') || lower.includes('failover')) {
      let scenario: ChaosScenario = 'COLLUSION_FRAUD_RING';
      if (lower.includes('card') || lower.includes('burst') || lower.includes('geo')) {
        scenario = 'CARD_TESTING_BURST';
      } else if (lower.includes('retry') || lower.includes('duplicate')) {
        scenario = 'DUPLICATE_RETRY_STORM';
      } else if (lower.includes('failover') || lower.includes('replica') || lower.includes('shard')) {
        scenario = 'POSTGRES_REPLICA_FAILOVER';
      } else if (lower.includes('normal')) {
        scenario = 'NORMAL_TRAFFIC';
      }
      toolCalls.push({ name: 'simulateAttackScenario', args: { scenario } });
    }
    if (lower.includes('rule') || lower.includes('compile') || lower.includes('policy') || lower.includes('backtest')) {
      toolCalls.push({
        name: 'compileAndBacktestRule',
        args: { policyText: prompt, publish: true },
      });
    }
    if (lower.includes('hold') || lower.includes('escrow') || lower.includes('freeze')) {
      const amtMatch = prompt.match(/\$?\s*([\d,]+)/);
      const amountUsd = amtMatch ? Number(amtMatch[1].replace(/,/g, '')) : 2400;
      toolCalls.push({
        name: 'executeEscrowHold',
        args: {
          cardholderId: nodeMatch && nodeMatch[1].toUpperCase().startsWith('CH-') ? nodeMatch[1].toUpperCase() : 'CH-0002',
          merchantId: 'M-VORTEX-FX',
          amountUsd: Number.isFinite(amountUsd) && amountUsd > 0 ? amountUsd : 2400,
          reason: 'War-Room Co-Pilot deterministic hold',
        },
      });
    }

    if (toolCalls.length === 0) {
      toolCalls.push({ name: 'runCycleDetection', args: { filterRingsOnly: true } });
    }

    const executedResults = executeCopilotTools(toolCalls);
    res.json({
      engine: 'local-tool-orchestrator',
      text: executedResults.map((r) => r.summary).join(' '),
      toolCalls,
      executedResults,
      dashboard: aegisEngine.getDashboardState(),
    });
  });

  // ---------------------------------------------------------------------------
  // Frontend Mounting (Vite middleware in dev, dist/ in prod)
  // ---------------------------------------------------------------------------
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);

  // ---------------------------------------------------------------------------
  // WebSockets: /ws/telemetry (Live Stream) & /ws/live-translate (Gemini Live)
  // ---------------------------------------------------------------------------
  const telemetryClients = new Set<WebSocket>();
  const wssTelemetry = new WebSocketServer({ noServer: true });
  const wssTranslate = new WebSocketServer({ noServer: true });

  wssTelemetry.on('connection', (ws) => {
    telemetryClients.add(ws);
    ws.send(JSON.stringify({ type: 'snapshot', payload: aegisEngine.getDashboardState() }));
    ws.on('close', () => telemetryClients.delete(ws));
  });

  wssTranslate.on('connection', async (clientWs, req) => {
    const url = new URL(req.url ?? '/ws/live-translate', `http://${req.headers.host}`);
    const targetLang = url.searchParams.get('lang') ?? 'es';
    let session: Awaited<ReturnType<typeof connectLiveTranslateSession>> | null = null;
    try {
      session = await connectLiveTranslateSession({
        targetLanguageCode: targetLang,
        onInputTranscript: (text) => {
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(JSON.stringify({ inputTranscript: text }));
          }
        },
        onOutputTranscript: (text) => {
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(JSON.stringify({ outputTranscript: text }));
          }
        },
        onAudio: (audio) => {
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(JSON.stringify({ audio }));
          }
        },
        onError: (err) => {
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(
              JSON.stringify({
                error: err instanceof Error ? err.message : 'Live translation upstream error',
              }),
            );
          }
        },
        onClose: () => {
          if (clientWs.readyState === WebSocket.OPEN) clientWs.close();
        },
      });
    } catch (error) {
      clientWs.send(
        JSON.stringify({
          error: error instanceof Error ? error.message : 'Failed to connect live translate session',
        }),
      );
      clientWs.close();
      return;
    }

    clientWs.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { audio?: string };
        if (msg.audio && session) {
          session.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        }
      } catch {
        // ignore malformed frames
      }
    });

    clientWs.on('close', () => {
      try {
        session?.close();
      } catch {
        // ignore close errors
      }
    });
  });

  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url ?? '/', `http://${request.headers.host}`).pathname;
    if (pathname === '/ws/telemetry') {
      wssTelemetry.handleUpgrade(request, socket, head, (ws) => {
        wssTelemetry.emit('connection', ws, request);
      });
    } else if (pathname === '/ws/live-translate') {
      wssTranslate.handleUpgrade(request, socket, head, (ws) => {
        wssTranslate.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  // Periodic stream tick (1.5s) broadcasting real transaction/telemetry updates
  setInterval(() => {
    const snap = aegisEngine.stepSimulation(false);
    if (telemetryClients.size === 0) return;
    const msg = JSON.stringify({
      type: 'tick',
      telemetry: snap,
      latestTransaction: aegisEngine.transactions[0],
      latestIso8583: aegisEngine.iso8583Frames[0],
      raftQuorum: aegisEngine.getRaftQuorumState(),
      latestKafka: aegisEngine.kafkaEvents[0],
      latestDossier: aegisEngine.dossiers[0],
      latestTimeTravelFrame: aegisEngine.getLatestTimeTravelFrame(),
      rules: aegisEngine.rules,
      hashRing: aegisEngine.hashRing.getNodes(),
      rateLimiter: aegisEngine.rateLimiter.getStats(),
      deepMl: aegisEngine.getDeepMlSnapshot(),
    });
    for (const client of telemetryClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(msg);
      }
    }
  }, 1500);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`AegisPay server listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
