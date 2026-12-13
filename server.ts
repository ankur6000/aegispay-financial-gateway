import 'dotenv/config';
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
  analyzeUploadedEvidenceFile,
  connectLiveTranslateSession,
  runMapsGroundedGeoCheck,
  runSearchGroundedIntel,
  semanticMatchFraudPatterns,
} from './src/services/geminiServer.ts';

const PORT = Number(process.env['PORT'] ?? 3000);
const IS_PROD = process.env['NODE_ENV'] === 'production';

async function bootstrap() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '20mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'aegispay-ai-core',
      timestamp: Date.now(),
    });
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

  app.post('/api/chaos/scenario', (req, res) => {
    const scenario = req.body?.scenario as ChaosScenario | undefined;
    const valid: ChaosScenario[] = [
      'NORMAL_TRAFFIC',
      'DUPLICATE_RETRY_STORM',
      'COLLUSION_FRAUD_RING',
      'CARD_TESTING_BURST',
      'POSTGRES_REPLICA_FAILOVER',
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
      latestKafka: aegisEngine.kafkaEvents[0],
      latestDossier: aegisEngine.dossiers[0],
      hashRing: aegisEngine.hashRing.getNodes(),
      rateLimiter: aegisEngine.rateLimiter.getStats(),
    });
    for (const client of telemetryClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(msg);
      }
    }
  }, 1500);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`AegisPay AI server listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
