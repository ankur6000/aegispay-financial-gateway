import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Avoid Vite asset import issues under Node tsx by validating source/structure deterministically
test('manualSlides exports exactly 70 sequential slides covering all 7 chapters and Distributed Core & DST', () => {
  const src = fs.readFileSync(path.resolve('src/ui/manualSlides.ts'), 'utf8');
  const pages = Array.from(src.matchAll(/\bpage:\s*(\d+)\b/g)).map((m) => Number(m[1]));

  assert.equal(pages.length, 70, `Expected 70 slides, found ${pages.length}`);
  for (let i = 0; i < 70; i++) {
    assert.equal(pages[i], i + 1, `Slide index ${i} should have page ${i + 1}, got ${pages[i]}`);
  }

  assert.ok(src.includes("'3D Defense & Math'"), 'Expected 3D Defense & Math chapter');
  assert.ok(src.includes("'Distributed Core & DST'"), 'Expected Distributed Core & DST chapter');
  assert.ok(src.includes('₹'), 'Expected Indian Rupee symbol across slides');
  assert.ok(src.includes('Ollivier-Ricci'), 'Expected Ricci Curvature slide');
  assert.ok(src.includes('VOPR Simulator'), 'Expected VOPR DST slide');
  assert.ok(src.includes('Two-Phase Pending Reservations'), 'Expected Two-Phase Ledger slide');
  assert.ok(src.includes('Durable Dispute & Chargeback Saga'), 'Expected Dispute Saga slide');
  assert.ok(src.includes('O(1) GCRA Rate Limiter & CoDel'), 'Expected GCRA + CoDel slide');
  assert.ok(src.includes('Live Jepsen-Style Linearizability'), 'Expected Jepsen Verifier slide');
});

test('homePresentation, manualExporter, and index.ts reflect 70-slide deck and 10-minute 14-chapter video', () => {
  const pres = fs.readFileSync(path.resolve('src/ui/homePresentation.ts'), 'utf8');
  const exp = fs.readFileSync(path.resolve('src/ui/manualExporter.ts'), 'utf8');
  const indexSrc = fs.readFileSync(path.resolve('src/index.ts'), 'utf8');

  assert.ok(!pres.includes('Open 30 Slides'), 'homePresentation should not contain Open 30 Slides');
  assert.ok(!pres.includes('Slide 01 / 30'), 'homePresentation should not hardcode / 30');
  assert.ok(pres.includes("'Distributed Core & DST'"), 'homePresentation should include Distributed Core & DST tab');
  assert.ok(!exp.includes('30_Slides'), 'manualExporter should not hardcode 30_Slides filename');
  assert.ok(!exp.includes('30_Pages'), 'manualExporter should not hardcode 30_Pages filename');
  assert.ok(indexSrc.includes('Open 70-Slide Guide'), 'index.ts should advertise Open 70-Slide Guide');
  assert.ok(indexSrc.includes('data-video-seek="540"'), 'index.ts should include 14 chapters up to 9:00');
});
