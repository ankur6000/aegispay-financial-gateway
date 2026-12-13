import {
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';
import type { RuleCondition } from '../engine/ruleEngine.ts';
import type { PaymentAction } from '../engine/types.ts';

function getClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

let cachedLiveAi: GoogleGenAI | null = null;
export function getLiveAiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  if (!cachedLiveAi) {
    cachedLiveAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedLiveAi;
}

export async function runSearchGroundedIntel(query: string) {
  const ai = getClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `You are a financial fraud intelligence analyst for AegisPay AI. Answer concisely with regulatory or threat context: ${query}`,
    config: {
      tools: [{ googleSearch: {} }],
    },
  });

  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const sources = chunks
    .map((c: { web?: { uri?: string; title?: string } }) => c.web)
    .filter((w): w is { uri: string; title?: string } => Boolean(w?.uri))
    .map((w) => ({ uri: w.uri, title: w.title || w.uri }));

  return {
    text: response.text ?? '',
    sources,
  };
}

export async function runMapsGroundedGeoCheck(query: string, lat = 1.3521, lng = 103.8198) {
  const ai = getClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Verify physical merchant / terminal geography and nearby commercial context for fraud geo-validation: ${query}`,
    config: {
      tools: [{ googleMaps: {} }],
      toolConfig: {
        retrievalConfig: {
          latLng: {
            latitude: lat,
            longitude: lng,
          },
        },
      },
    },
  });

  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const places = chunks
    .map(
      (c: {
        maps?: {
          uri?: string;
          title?: string;
          placeAnswerSources?: { reviewSnippets?: Array<{ uri?: string; title?: string }> };
        };
      }) => c.maps,
    )
    .filter((m): m is NonNullable<typeof m> => Boolean(m?.uri || m?.title))
    .map((m) => ({
      uri: m.uri ?? '',
      title: m.title ?? 'Verified Location',
      snippets: m.placeAnswerSources?.reviewSnippets ?? [],
    }));

  return {
    text: response.text ?? '',
    places,
  };
}

export async function analyzeUploadedEvidenceFile(params: {
  base64Data: string;
  mimeType: string;
  fileName: string;
  prompt?: string;
}) {
  const ai = getClient();
  const instruction =
    params.prompt?.trim() ||
    `Analyze this financial/dispute document (${params.fileName}). Summarize key findings, extract structured entities (amounts, merchant IDs, reason codes, dates), and flag any fraud or compliance anomalies.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: params.mimeType,
            data: params.base64Data,
          },
        },
        { text: instruction },
      ],
    },
  });

  return {
    fileName: params.fileName,
    mimeType: params.mimeType,
    analysis: response.text ?? '',
  };
}

const FRAUD_CORPUS = [
  {
    id: 'PAT-SCC-01',
    title: 'Circular Wash-Trading Collusion Ring (MC-4837)',
    description:
      'Multiple cardholders cycling funds through shell digital-asset and cross-border merchants while sharing a single device fingerprint and /24 IP subnet.',
    recommendedGate: 'DETERMINISTIC_ESCROW_HOLD',
  },
  {
    id: 'PAT-GEO-02',
    title: 'Geo-Impossible Card-Present / CNP Velocity Jump (VISA-10.4)',
    description:
      'Sequential card authorizations separated by > 900 km/h travel velocity within 30 minutes across disparate high-risk MCC terminals.',
    recommendedGate: 'TRIGGER_3DS_CHALLENGE',
  },
  {
    id: 'PAT-TST-03',
    title: 'Automated Sub-$2 Card-Testing Credential Burst (PCI-DSS-11.6)',
    description:
      'High-frequency micro-authorizations ($1.00 - $1.99) probing BIN ranges from rotating residential proxies.',
    recommendedGate: 'BLOCKED + TOKEN_BUCKET_THROTTLE',
  },
  {
    id: 'PAT-IDM-04',
    title: 'Network Timeout Duplicate Retry Storm',
    description:
      'Identical payment payload replayed multiple times under the same Idempotency-Key header during gateway edge timeouts.',
    recommendedGate: 'REDIS_IDEMPOTENT_REPLAY',
  },
];

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export async function semanticMatchFraudPatterns(queryText: string) {
  const ai = getClient();
  const contents = [queryText, ...FRAUD_CORPUS.map((p) => `${p.title}: ${p.description}`)];

  const result = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    contents,
  });

  const embeddings = result.embeddings ?? [];
  const queryVec = embeddings[0]?.values ?? [];
  const matches = FRAUD_CORPUS.map((item, idx) => {
    const vec = embeddings[idx + 1]?.values ?? [];
    const similarity = cosineSimilarity(queryVec, vec);
    return {
      ...item,
      similarity: Number(similarity.toFixed(4)),
    };
  }).sort((a, b) => b.similarity - a.similarity);

  return {
    query: queryText,
    model: 'gemini-embedding-2',
    matches,
  };
}

export async function connectLiveTranslateSession(params: {
  targetLanguageCode: string;
  onInputTranscript: (text: string) => void;
  onOutputTranscript: (text: string) => void;
  onAudio: (base64Pcm24k: string) => void;
  onError: (err: unknown) => void;
  onClose: () => void;
}) {
  const liveAi = getLiveAiClient();
  return await liveAi.live.connect({
    model: 'gemini-4-live-translate',
    config: {
      responseModalities: [Modality.AUDIO],
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      translationConfig: {
        targetLanguageCode: params.targetLanguageCode || 'es',
        echoTargetLanguage: false,
      },
    },
    callbacks: {
      onmessage: (message: LiveServerMessage) => {
        const content = message.serverContent;
        if (content?.inputTranscription?.text) {
          params.onInputTranscript(content.inputTranscription.text);
        }
        if (content?.outputTranscription?.text) {
          params.onOutputTranscript(content.outputTranscription.text);
        }
        for (const part of content?.modelTurn?.parts ?? []) {
          if (part.inlineData?.data) {
            params.onAudio(part.inlineData.data);
          }
        }
      },
      onerror: (e) => params.onError(e),
      onclose: () => params.onClose(),
    },
  });
}

// -----------------------------------------------------------------------------
// AegisPay AI v2.0 — Structured Outputs (responseSchema), Multimodal Forensics,
// and War-Room Co-Pilot Agentic Function Calling
// -----------------------------------------------------------------------------

export interface CompiledRuleSchemaOutput {
  name: string;
  combinator: 'AND' | 'OR';
  conditions: RuleCondition[];
  action: PaymentAction;
  rationale: string;
}

export async function compilePolicyRuleWithGemini(
  naturalLanguage: string,
): Promise<CompiledRuleSchemaOutput> {
  const ai = getClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Translate this payment risk analyst policy into a strict executable JSON AST rule for AegisPay AI.
Allowed fields:
- amountUsd (number, USD transaction amount)
- deviceVelocity1h (number, transactions per hour on device)
- geoVelocityKmh (number, travel velocity in km/h)
- mccRiskPrior (number, 0.0 to 1.0 merchant risk prior)
- sharedDevicesCount (number, accounts sharing the device fingerprint)
- inFraudRing (boolean, Tarjan SCC wash-trading ring membership)
- ensembleRiskScore (number, 0.0 to 1.0 ML ensemble score)

Allowed operators: ">", ">=", "<", "<=", "==", "!=".
Allowed actions: "AUTO_SETTLE", "TRIGGER_3DS_CHALLENGE", "DETERMINISTIC_ESCROW_HOLD", "ESCALATE_TO_HUMAN_ANALYST".

Analyst policy: "${naturalLanguage}"`,
    config: {
      systemInstruction:
        'You are the AegisPay Neuro-Symbolic Risk Policy Compiler. Output strictly valid JSON matching the responseSchema.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING, description: 'Short descriptive name for the compiled policy rule.' },
          combinator: {
            type: Type.STRING,
            description: 'Logical combinator: AND or OR.',
          },
          action: {
            type: Type.STRING,
            description:
              'Enforcement action: AUTO_SETTLE, TRIGGER_3DS_CHALLENGE, DETERMINISTIC_ESCROW_HOLD, or ESCALATE_TO_HUMAN_ANALYST.',
          },
          rationale: {
            type: Type.STRING,
            description: 'Concise engineering explanation of what fraud vector this rule mitigates.',
          },
          conditions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                field: { type: Type.STRING },
                operator: { type: Type.STRING },
                numericValue: { type: Type.NUMBER },
                booleanValue: { type: Type.BOOLEAN },
              },
              required: ['field', 'operator'],
            },
          },
        },
        required: ['name', 'combinator', 'action', 'rationale', 'conditions'],
      },
    },
  });

  const raw = JSON.parse((response.text ?? '{}').trim()) as {
    name?: string;
    combinator?: string;
    action?: string;
    rationale?: string;
    conditions?: Array<{
      field?: string;
      operator?: string;
      numericValue?: number;
      booleanValue?: boolean;
    }>;
  };

  const validFields = new Set([
    'amountUsd',
    'deviceVelocity1h',
    'geoVelocityKmh',
    'mccRiskPrior',
    'sharedDevicesCount',
    'inFraudRing',
    'ensembleRiskScore',
  ]);
  const validOps = new Set(['>', '>=', '<', '<=', '==', '!=']);
  const validActions = new Set<PaymentAction>([
    'AUTO_SETTLE',
    'TRIGGER_3DS_CHALLENGE',
    'DETERMINISTIC_ESCROW_HOLD',
    'ESCALATE_TO_HUMAN_ANALYST',
  ]);

  const conditions: RuleCondition[] = (raw.conditions ?? [])
    .filter((c) => c.field && validFields.has(c.field) && c.operator && validOps.has(c.operator))
    .map((c) => ({
      field: c.field as RuleCondition['field'],
      operator: c.operator as RuleCondition['operator'],
      value:
        c.field === 'inFraudRing'
          ? Boolean(c.booleanValue ?? true)
          : Number(c.numericValue ?? 0),
    }));

  return {
    name: raw.name?.trim() || 'Compiled Neuro-Symbolic Policy',
    combinator: raw.combinator === 'OR' ? 'OR' : 'AND',
    action: validActions.has(raw.action as PaymentAction)
      ? (raw.action as PaymentAction)
      : 'DETERMINISTIC_ESCROW_HOLD',
    rationale: raw.rationale?.trim() || 'Compiled via Gemini Structured Output schema.',
    conditions:
      conditions.length > 0
        ? conditions
        : [{ field: 'ensembleRiskScore', operator: '>=', value: 0.72 }],
  };
}

export interface MultimodalReceiptForensicsOutput {
  merchantName: string;
  extractedTotalUsd: number;
  taxTotalUsd: number;
  receiptTimestamp: string;
  receiptLocation: string;
  lineItems: Array<{ description: string; amountUsd: number }>;
  discrepancies: Array<{
    type: string;
    severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    detail: string;
  }>;
  tamperingVerdict: 'VERIFIED_CONSISTENT' | 'SUSPICIOUS_DRIFT' | 'TAMPERING_DETECTED';
  confidence: number;
  rebuttalSummary: string;
}

export async function analyzeDisputeReceiptWithGemini(params: {
  base64Data: string;
  mimeType: string;
  fileName: string;
  ledgerContext: {
    snowflakeId: string;
    merchantId: string;
    cardholderId: string;
    amountUsd: number;
    country: string;
    timestampIso: string;
  };
}): Promise<MultimodalReceiptForensicsOutput> {
  const ai = getClient();
  const prompt = `You are a forensic chargeback auditor for AegisPay AI.
Inspect the attached receipt/invoice (${params.fileName}) and cross-check every extracted field against the authoritative ACID Ledger telemetry:
- Ledger Snowflake ID: ${params.ledgerContext.snowflakeId}
- Ledger Merchant ID: ${params.ledgerContext.merchantId}
- Ledger Cardholder: ${params.ledgerContext.cardholderId}
- Ledger Authorized Amount: $${params.ledgerContext.amountUsd.toFixed(2)} USD
- Ledger Origin Geo: ${params.ledgerContext.country}
- Ledger Timestamp: ${params.ledgerContext.timestampIso}

Extract merchant name, line items, tax total, grand total, receipt timestamp, and merchant location. Flag any timestamp drift, tampered subtotal/tax math, amount mismatch against the ledger, or geo-mismatch.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: params.mimeType,
            data: params.base64Data,
          },
        },
        { text: prompt },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          merchantName: { type: Type.STRING },
          extractedTotalUsd: { type: Type.NUMBER },
          taxTotalUsd: { type: Type.NUMBER },
          receiptTimestamp: { type: Type.STRING },
          receiptLocation: { type: Type.STRING },
          lineItems: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                description: { type: Type.STRING },
                amountUsd: { type: Type.NUMBER },
              },
              required: ['description', 'amountUsd'],
            },
          },
          discrepancies: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                type: { type: Type.STRING },
                severity: { type: Type.STRING },
                detail: { type: Type.STRING },
              },
              required: ['type', 'severity', 'detail'],
            },
          },
          tamperingVerdict: { type: Type.STRING },
          confidence: { type: Type.NUMBER },
          rebuttalSummary: { type: Type.STRING },
        },
        required: [
          'merchantName',
          'extractedTotalUsd',
          'taxTotalUsd',
          'receiptTimestamp',
          'receiptLocation',
          'lineItems',
          'discrepancies',
          'tamperingVerdict',
          'confidence',
          'rebuttalSummary',
        ],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as MultimodalReceiptForensicsOutput;
  return parsed;
}

const COPILOT_TOOLS: FunctionDeclaration[] = [
  {
    name: 'isolateGraphNode',
    description:
      'Isolate and inspect a specific entity node in the Topology Graph (e.g. CH-0001, M-VORTEX-FX, DEV-001, IP-104.21.0/24).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        nodeId: {
          type: Type.STRING,
          description: 'Entity node ID such as CH-0001, M-VELO-EX, DEV-001.',
        },
      },
      required: ['nodeId'],
    },
  },
  {
    name: 'runCycleDetection',
    description:
      'Execute Tarjan Strongly Connected Components (SCC) cycle detection on the live transaction graph and highlight collusion rings.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        filterRingsOnly: {
          type: Type.BOOLEAN,
          description: 'If true, isolate only the detected SCC collusion rings on the canvas.',
        },
      },
      required: ['filterRingsOnly'],
    },
  },
  {
    name: 'simulateAttackScenario',
    description: 'Trigger an adversarial chaos or fraud attack scenario in the live gateway simulator.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        scenario: {
          type: Type.STRING,
          description:
            'One of: NORMAL_TRAFFIC, DUPLICATE_RETRY_STORM, COLLUSION_FRAUD_RING, CARD_TESTING_BURST, POSTGRES_REPLICA_FAILOVER.',
        },
      },
      required: ['scenario'],
    },
  },
  {
    name: 'compileAndBacktestRule',
    description:
      'Compile a natural-language fraud policy into an AST rule and backtest it across 5,000 historical events.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        policyText: {
          type: Type.STRING,
          description: 'Natural language risk rule to compile and backtest.',
        },
        publish: {
          type: Type.BOOLEAN,
          description: 'Whether to immediately publish the rule to the live payment stream.',
        },
      },
      required: ['policyText'],
    },
  },
  {
    name: 'executeEscrowHold',
    description:
      'Execute a deterministic escrow hold posting on the ACID double-entry ledger for a suspicious cardholder and merchant.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        cardholderId: { type: Type.STRING, description: 'Cardholder ID, e.g. CH-0001.' },
        merchantId: { type: Type.STRING, description: 'Merchant ID, e.g. M-VORTEX-FX.' },
        amountUsd: { type: Type.NUMBER, description: 'Amount in USD to place in escrow hold.' },
        reason: { type: Type.STRING, description: 'Audit reason for the deterministic hold.' },
      },
      required: ['cardholderId', 'merchantId', 'amountUsd', 'reason'],
    },
  },
];

export async function runWarRoomCopilotWithGemini(
  userPrompt: string,
  contextSummary: string,
): Promise<{
  text: string;
  toolCalls: Array<{ name: string; args: Record<string, unknown> }>;
}> {
  const ai = getClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Live AegisPay System Context:\n${contextSummary}\n\nAnalyst Command:\n${userPrompt}`,
    config: {
      systemInstruction:
        'You are the AegisPay AI War-Room Co-Pilot. When the analyst asks to isolate a node, detect cycles/rings, simulate an attack, compile/backtest a rule, or hold funds in escrow, invoke the appropriate tool(s) via function calling and provide a crisp institutional-grade briefing.',
      tools: [{ functionDeclarations: COPILOT_TOOLS }],
    },
  });

  const calls = (response.functionCalls ?? []).map((fc) => ({
    name: fc.name ?? '',
    args: (fc.args ?? {}) as Record<string, unknown>,
  }));

  return {
    text:
      response.text?.trim() ||
      (calls.length > 0
        ? `Executed ${calls.map((c) => c.name).join(', ')} on the live AegisPay command center.`
        : 'Command processed.'),
    toolCalls: calls,
  };
}
