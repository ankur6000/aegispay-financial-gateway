import { GoogleGenAI, Modality, type LiveServerMessage } from '@google/genai';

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
