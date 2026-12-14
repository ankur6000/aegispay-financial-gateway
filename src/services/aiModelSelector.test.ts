import test from 'node:test';
import assert from 'node:assert/strict';
import {
  combineProviderResponses,
  computeDeterministicSemanticMatches,
  extractReadableDocumentText,
  isNoisyProviderErrorText,
  selectBestGroqModels,
} from './aiModelSelector.ts';

test('selectBestGroqModels excludes TTS/Whisper/prompt-guard and prioritizes allowed Groq Free Plan chat models', () => {
  const userFreePlanModels = [
    'canopylabs/orpheus-arabic-saudi',
    'canopylabs/orpheus-v1-english',
    'meta-llama/llama-prompt-guard-2-22m',
    'meta-llama/llama-prompt-guard-2-86m',
    'openai/gpt-oss-120b',
    'openai/gpt-oss-20b',
    'openai/gpt-oss-safeguard-20b',
    'qwen/qwen3.8-27b',
    'whisper-large-v3',
    'whisper-large-v3-turbo',
  ];

  const ranked = selectBestGroqModels(userFreePlanModels);

  assert.deepEqual(ranked, [
    'openai/gpt-oss-120b',
    'qwen/qwen3.8-27b',
    'openai/gpt-oss-20b',
    'openai/gpt-oss-safeguard-20b',
  ]);
});

test('selectBestGroqModels falls back gracefully when available list is empty or non-chat only', () => {
  const ranked = selectBestGroqModels(['whisper-large-v3', 'canopylabs/orpheus-v1-english']);
  assert.ok(ranked.includes('openai/gpt-oss-120b'));
  assert.ok(ranked.includes('qwen/qwen3.8-27b'));
});

test('combineProviderResponses merges clean Gemini + Groq answers and never leaks raw errors', () => {
  const both = combineProviderResponses({
    geminiText: 'Visa rule 10.4 applies to card-not-present fraud.',
    groqText: 'Keep delivery logs and IP checks ready for disputes.',
    fallbackText: 'Fallback summary',
  });
  assert.equal(both.providerMode, 'gemini+groq');
  assert.match(both.text, /Visa rule 10\.4/);
  assert.match(both.text, /delivery logs/);

  const groqOnly = combineProviderResponses({
    geminiText: null,
    groqText: 'Groq answered clearly from free plan model.',
    fallbackText: 'Fallback summary',
  });
  assert.equal(groqOnly.providerMode, 'groq');
  assert.equal(groqOnly.text, 'Groq answered clearly from free plan model.');

  const noisyFiltered = combineProviderResponses({
    geminiText: '',
    groqText: '[Groq Error Recovery]: Groq API error HTTP 404 model_not_found',
    fallbackText: 'Clean domain answer.',
  });
  assert.equal(noisyFiltered.providerMode, 'deterministic');
  assert.equal(noisyFiltered.text, 'Clean domain answer.');
  assert.equal(isNoisyProviderErrorText('<!doctype html><html>'), true);
});

test('extractReadableDocumentText reads UTF-8 text and PDF literal strings safely', () => {
  const csvB64 = Buffer.from('tx_id,amount_rs,merchant\nTX-101,4500,APEX', 'utf8').toString('base64');
  const csvText = extractReadableDocumentText(csvB64, 'text/csv', 'statement.csv');
  assert.match(csvText, /TX-101,4500,APEX/);

  const fakePdf = '%PDF-1.4\n1 0 obj\n(AegisPay Dispute Receipt) Tj (Total Amount Rs 12450) Tj\nendobj';
  const pdfB64 = Buffer.from(fakePdf, 'latin1').toString('base64');
  const pdfText = extractReadableDocumentText(pdfB64, 'application/pdf', 'AegisPay_Report.pdf');
  assert.match(pdfText, /AegisPay Dispute Receipt/);
  assert.match(pdfText, /Total Amount Rs 12450/);
});

test('computeDeterministicSemanticMatches ranks relevant fraud pattern highest', () => {
  const corpus = [
    {
      id: 'PAT-SCC-01',
      title: 'Circular Wash-Trading Collusion Ring',
      description: 'Multiple cardholders cycling money through a shared device.',
      recommendedGate: 'DETERMINISTIC_ESCROW_HOLD',
    },
    {
      id: 'PAT-GEO-02',
      title: 'Geo-Impossible Travel Jump',
      description: 'Cards used in two countries within 30 minutes.',
      recommendedGate: 'TRIGGER_3DS_CHALLENGE',
    },
  ];
  const matches = computeDeterministicSemanticMatches(
    'Four accounts cycling money on shared device',
    corpus,
  );
  assert.equal(matches[0].id, 'PAT-SCC-01');
  assert.ok(matches[0].similarity > matches[1].similarity);
});
