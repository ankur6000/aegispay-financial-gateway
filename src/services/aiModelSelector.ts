import zlib from 'node:zlib';

export const GEMINI_CHAT_FREE_TIER_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
] as const;

export const GROQ_FREE_PLAN_PRIORITY_MODELS = [
  'openai/gpt-oss-120b',
  'qwen/qwen3.8-27b',
  'openai/gpt-oss-20b',
  'openai/gpt-oss-safeguard-20b',
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
] as const;

const EXCLUDED_GROQ_MODEL_PATTERNS = [
  /whisper/i,
  /orpheus/i,
  /prompt-guard/i,
  /llama-guard/i,
  /\btts\b/i,
  /\bstt\b/i,
  /transcrib/i,
  /speech/i,
  /embed/i,
  /rerank/i,
  /playai-tts/i,
];

export function isGroqChatCandidate(modelId: string): boolean {
  const id = modelId.trim();
  if (!id) return false;
  return !EXCLUDED_GROQ_MODEL_PATTERNS.some((pattern) => pattern.test(id));
}

export function selectBestGroqModels(availableModelIds: string[]): string[] {
  const uniqueClean = Array.from(
    new Set(availableModelIds.map((m) => m.trim()).filter(isGroqChatCandidate)),
  );

  if (uniqueClean.length === 0) {
    return [...GROQ_FREE_PLAN_PRIORITY_MODELS];
  }

  const scoreModel = (id: string): number => {
    const idx = GROQ_FREE_PLAN_PRIORITY_MODELS.indexOf(
      id as (typeof GROQ_FREE_PLAN_PRIORITY_MODELS)[number],
    );
    if (idx !== -1) return 1000 - idx * 50;
    const lower = id.toLowerCase();
    if (lower.includes('gpt-oss-120b')) return 950;
    if (lower.includes('qwen3') || lower.includes('qwen/')) return 900;
    if (lower.includes('gpt-oss-20b')) return 850;
    if (lower.includes('llama-3.3-70b') || lower.includes('llama-4')) return 800;
    if (lower.includes('70b') || lower.includes('120b')) return 750;
    if (lower.includes('safeguard')) return 700;
    if (lower.includes('mixtral') || lower.includes('gemma')) return 650;
    return 500;
  };

  return uniqueClean.sort((a, b) => scoreModel(b) - scoreModel(a));
}

export function isNoisyProviderErrorText(text: string | undefined | null): boolean {
  if (!text) return true;
  const trimmed = text.trim();
  if (!trimmed) return true;
  return /\[Groq Error Recovery\]|Groq API error HTTP|model_not_found|RESOURCE_EXHAUSTED|<!doctype/i.test(
    trimmed,
  );
}

export function combineProviderResponses(params: {
  geminiText?: string | null;
  groqText?: string | null;
  fallbackText: string;
}): {
  text: string;
  providerMode: 'gemini+groq' | 'gemini' | 'groq' | 'deterministic';
} {
  const cleanGemini = !isNoisyProviderErrorText(params.geminiText)
    ? String(params.geminiText).trim()
    : '';
  const cleanGroq = !isNoisyProviderErrorText(params.groqText)
    ? String(params.groqText).trim()
    : '';

  if (cleanGemini && cleanGroq) {
    const normG = cleanGemini.toLowerCase().replace(/\s+/g, ' ');
    const normQ = cleanGroq.toLowerCase().replace(/\s+/g, ' ');
    if (normG === normQ || normG.includes(normQ.slice(0, 80))) {
      return { text: cleanGemini, providerMode: 'gemini+groq' };
    }
    // Extract concise non-overlapping additional insight from secondary response
    const secondarySentences = cleanGroq
      .split(/(?<=[.!?])\s+/)
      .filter((s) => s.trim().length > 20 && !normG.includes(s.trim().toLowerCase().slice(0, 40)))
      .slice(0, 2)
      .join(' ')
      .trim();

    const combined = secondarySentences
      ? `${cleanGemini}\n\nAdditional verification:\n${secondarySentences}`
      : cleanGemini;
    return { text: combined, providerMode: 'gemini+groq' };
  }

  if (cleanGemini) {
    return { text: cleanGemini, providerMode: 'gemini' };
  }
  if (cleanGroq) {
    return { text: cleanGroq, providerMode: 'groq' };
  }
  return { text: params.fallbackText, providerMode: 'deterministic' };
}

export function extractReadableDocumentText(
  base64Data: string,
  mimeType: string,
  fileName: string,
  maxChars = 6000,
): string {
  try {
    const cleanB64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const buf = Buffer.from(cleanB64, 'base64');
    if (buf.length === 0) return '';

    const lowerName = fileName.toLowerCase();
    const lowerMime = mimeType.toLowerCase();
    const isPlainText =
      lowerMime.startsWith('text/') ||
      lowerMime.includes('json') ||
      lowerMime.includes('csv') ||
      lowerMime.includes('xml') ||
      /\.(txt|csv|json|md|log)$/i.test(lowerName);

    if (isPlainText) {
      return buf
        .toString('utf8')
        .replace(/\0/g, ' ')
        .trim()
        .slice(0, maxChars);
    }

    const latin1 = buf.toString('latin1');
    if (lowerMime.includes('pdf') || lowerName.endsWith('.pdf')) {
      const literals: string[] = [];
      const collectFromPdfText = (chunk: string) => {
        const litRegex = /\(([^()\\]{2,180})\)/g;
        let match: RegExpExecArray | null;
        while ((match = litRegex.exec(chunk)) !== null && literals.length < 320) {
          const cleaned = match[1].replace(/[^\x20-\x7E₹]/g, ' ').replace(/\s+/g, ' ').trim();
          if (cleaned.length >= 2 && /[A-Za-z0-9₹]/.test(cleaned)) {
            literals.push(cleaned);
          }
        }
      };

      // 1. Scan FlateDecode streams first (handles jsPDF & modern compressed PDFs)
      let pos = 0;
      let inspected = 0;
      while (pos < latin1.length && literals.length < 320 && inspected < 120) {
        const sIdx = latin1.indexOf('stream', pos);
        if (sIdx === -1) break;
        let start = sIdx + 6;
        if (latin1[start] === '\r' && latin1[start + 1] === '\n') start += 2;
        else if (latin1[start] === '\n' || latin1[start] === '\r') start += 1;
        const eIdx = latin1.indexOf('endstream', start);
        if (eIdx === -1) break;
        pos = eIdx + 9;

        const header = latin1.slice(Math.max(0, sIdx - 240), sIdx);
        if (/\/Subtype\s*\/Image\b|\/DCTDecode\b|\/JPXDecode\b/i.test(header)) continue;
        if (eIdx - start <= 4 || eIdx - start > 1_000_000) continue;
        inspected += 1;

        if (/\/FlateDecode\b/i.test(header)) {
          const slice = buf.subarray(start, eIdx);
          try {
            const inflated = zlib.inflateSync(slice).toString('latin1');
            collectFromPdfText(inflated);
          } catch {
            try {
              const inflated = zlib.inflateRawSync(slice).toString('latin1');
              collectFromPdfText(inflated);
            } catch {
              // ignore non-text compressed streams
            }
          }
        }
      }

      // 2. Also collect uncompressed literal PDF strings
      if (literals.length < 40) {
        collectFromPdfText(latin1);
      }
      if (literals.length > 0) {
        return Array.from(new Set(literals)).join(' ').slice(0, maxChars);
      }
    }

    // Generic printable text extraction for DOCX/XLSX/PDF fallback
    const printableChunks = latin1.match(/[A-Za-z0-9₹.,:/@\-_%() ]{5,}/g) ?? [];
    const filtered = printableChunks
      .map((s) => s.trim())
      .filter((s) => /[A-Za-z]{2,}/.test(s) && !/^obj$|^endobj$|^stream$/i.test(s));
    return Array.from(new Set(filtered)).join(' ').slice(0, maxChars);
  } catch {
    return '';
  }
}

export interface FraudPatternItem {
  id: string;
  title: string;
  description: string;
  recommendedGate: string;
}

export function computeDeterministicSemanticMatches(
  queryText: string,
  corpus: FraudPatternItem[],
): Array<FraudPatternItem & { similarity: number }> {
  const tokenize = (s: string): Set<string> => {
    const words = s
      .toLowerCase()
      .replace(/[^a-z0-9₹]+/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2);
    const grams = new Set<string>(words);
    const compact = words.join(' ');
    for (let i = 0; i <= compact.length - 3; i++) {
      grams.add(compact.slice(i, i + 3));
    }
    return grams;
  };

  const qSet = tokenize(queryText);
  return corpus
    .map((item) => {
      const docSet = tokenize(`${item.title} ${item.description}`);
      let intersect = 0;
      for (const tok of qSet) {
        if (docSet.has(tok)) intersect += 1;
      }
      const denom = Math.sqrt(Math.max(1, qSet.size) * Math.max(1, docSet.size));
      const sim = Math.min(0.98, Math.max(0.18, Number(((intersect / denom) * 1.35).toFixed(4))));
      return {
        ...item,
        similarity: sim,
      };
    })
    .sort((a, b) => b.similarity - a.similarity);
}
