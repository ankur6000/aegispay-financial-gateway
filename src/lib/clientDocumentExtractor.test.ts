import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import {
  buildLocalDocumentAnalysis,
  extractDocumentFromBytes,
} from './clientDocumentExtractor';

test('extractDocumentFromBytes decompresses FlateDecode PDF streams (jsPDF style) and detects Rupee amounts and IDs', async () => {
  const pageStreamText =
    'BT /F1 12 Tf 40 700 Td (AegisPay Executive Manual - Made by Ankur Upadhyay) Tj 0 -20 Td [(Payment CH-0001 to M-APEX-CLOUD for ) -10 (Rs. 94,500.00 on 2026-12-14)] TJ ET';
  const compressed = zlib.deflateSync(Buffer.from(pageStreamText, 'latin1'));
  const header = Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Type /Page >>\nendobj\n2 0 obj\n<< /Filter /FlateDecode /Length ${compressed.length} >>\nstream\n`,
    'latin1',
  );
  const footer = Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1');
  const pdfBytes = new Uint8Array(Buffer.concat([header, compressed, footer]));

  const extracted = await extractDocumentFromBytes({
    bytes: pdfBytes,
    fileName: 'AegisPay_User_Manual_60_Pages_Ankur_Upadhyay.pdf',
    mimeType: 'application/pdf',
  });

  assert.equal(extracted.extractionMethod, 'pdf-stream');
  assert.equal(extracted.pageCount, 1);
  assert.ok(extracted.extractedText.includes('AegisPay Executive Manual'));
  assert.ok(extracted.extractedText.includes('Ankur Upadhyay'));
  assert.ok(extracted.detectedIds.includes('CH-0001'));
  assert.ok(extracted.detectedIds.includes('M-APEX-CLOUD'));
  assert.ok(extracted.detectedAmounts.some((a) => a.includes('94,500')));
  assert.ok(extracted.detectedDates.includes('2026-12-14'));

  const summary = buildLocalDocumentAnalysis(extracted);
  assert.ok(summary.includes('AegisPay_User_Manual_60_Pages_Ankur_Upadhyay.pdf'));
  assert.ok(summary.includes('CH-0001'));
});

test('extractDocumentFromBytes reads CSV and TXT receipts cleanly', async () => {
  const csv = 'tx_id,cardholder,merchant,amount_inr,date\nTXN-901,CH-0004,M-VORTEX-FX,₹12,500.00,2026-12-14';
  const extracted = await extractDocumentFromBytes({
    bytes: new TextEncoder().encode(csv),
    fileName: 'receipt-statement.csv',
    mimeType: 'text/csv',
  });

  assert.equal(extracted.extractionMethod, 'plain-text');
  assert.ok(extracted.extractedText.includes('M-VORTEX-FX'));
  assert.ok(extracted.detectedAmounts.some((a) => a.includes('12,500')));
  assert.ok(extracted.detectedIds.includes('TXN-901'));
});
