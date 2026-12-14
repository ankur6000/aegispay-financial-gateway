import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DisputeSagaEngine,
  GcraCodelEngine,
  JepsenLinearizabilityEngine,
  TwoPhaseLedgerEngine,
  VoprDstEngine,
} from './distributedCoreEngine';

test('VoprDstEngine is deterministic for identical seeds, runs 1,000-tick fuzz with failover, and preserves all invariants', () => {
  const a = new VoprDstEngine(849201);
  const b = new VoprDstEngine(849201);

  const snapA = a.runFuzzTicks(1000);
  const snapB = b.runFuzzTicks(1000);

  assert.equal(snapA.tick, 1000);
  assert.equal(snapA.invariants.committedTotal, snapB.invariants.committedTotal);
  assert.equal(snapA.invariants.droppedPackets, snapB.invariants.droppedPackets);
  assert.equal(snapA.invariants.failovers, snapB.invariants.failovers);
  assert.ok(snapA.invariants.committedTotal > 50, 'should commit quorum entries under fuzzing');
  assert.ok(snapA.invariants.failovers >= 1, 'should execute leader failover during primary faults');
  assert.equal(snapA.invariants.strictSerializability, 'PASS');
  assert.equal(snapA.invariants.conservationOfFunds, 'PASS');
  assert.equal(snapA.invariants.zeroLostWrites, 'PASS');

  const replayed = a.replayFailingSeed();
  assert.equal(replayed.seed, 404911);
  assert.equal(replayed.invariants.zeroLostWrites, 'PASS');
});

test('TwoPhaseLedgerEngine handles PENDING hold, auto-expiry, VOID_PENDING, and atomic 97.1/2.4/0.5% linked capture', () => {
  const t0 = 1_700_000_000_000;
  const ledger = new TwoPhaseLedgerEngine(t0);

  // Void seeded hold first
  const initial = ledger.getSnapshot(t0);
  assert.equal(initial.invariantBalanced, true);
  const seededId = initial.authorizations[0].authId;
  assert.equal(ledger.voidPending(seededId, t0).ok, true);

  // Place ₹10,000.00 hold with 15s timeout
  const authRes = ledger.authorize({ amountPaise: 1_000_000, timeoutMs: 15_000, nowMs: t0 });
  assert.equal(authRes.ok, true);
  const authId = authRes.authorization!.authId;

  const afterHold = ledger.getSnapshot(t0 + 2000);
  const cust = afterHold.accounts.find((a) => a.id === 'CUST-001')!;
  assert.equal(cust.debitsPending, 1_000_000);
  assert.equal(cust.availableBalance, 25_000_000 - 1_000_000);

  // Capture atomically -> 97.1% Merchant, 2.4% Interchange, 0.5% Reserve
  const capRes = ledger.capture(authId, t0 + 3000);
  assert.equal(capRes.ok, true);
  assert.equal(capRes.authorization!.linkedSplit!.merchantNetPaise, 971_000);
  assert.equal(capRes.authorization!.linkedSplit!.interchangePaise, 24_000);
  assert.equal(capRes.authorization!.linkedSplit!.disputeReservePaise, 5_000);

  const afterCap = ledger.getSnapshot(t0 + 3000);
  assert.equal(afterCap.invariantBalanced, true);
  assert.equal(afterCap.accounts.find((a) => a.id === 'CUST-001')!.debitsPending, 0);
  assert.equal(afterCap.accounts.find((a) => a.id === 'MERCHANT-APEX')!.creditsPosted, 971_000);
  assert.equal(afterCap.accounts.find((a) => a.id === 'NETWORK-INTERCHANGE')!.creditsPosted, 24_000);
  assert.equal(afterCap.accounts.find((a) => a.id === 'DISPUTE-RESERVE')!.creditsPosted, 5_000);

  // Auto-expiration check
  const expAuth = ledger.authorize({ amountPaise: 500_000, timeoutMs: 5000, nowMs: t0 + 4000 });
  assert.equal(expAuth.ok, true);
  const afterExpire = ledger.getSnapshot(t0 + 10_000);
  assert.equal(
    afterExpire.authorizations.find((a) => a.authId === expAuth.authorization!.authId)!.status,
    'EXPIRED',
  );
  assert.equal(afterExpire.accounts.find((a) => a.id === 'CUST-001')!.debitsPending, 0);
});

test('DisputeSagaEngine issues strictly one provisional credit across mid-saga crash replay and completes representment', () => {
  const saga = new DisputeSagaEngine(1000);
  const opened = saga.initiateChargeback({ nowMs: 1100 });
  assert.equal(opened.state, 'PROVISIONAL_CREDIT_ISSUED');
  assert.equal(opened.provisionalCreditsIssuedCount, 1);
  assert.ok(opened.provisionalCreditTxnId?.startsWith('TXN-PROV-'));

  // Simulate worker crash mid-saga twice -> zero duplicate provisional credits!
  const replayed1 = saga.simulateWorkerCrashMidSaga(opened.sagaId, 1200);
  const replayed2 = saga.simulateWorkerCrashMidSaga(opened.sagaId, 1300);
  assert.equal(replayed1.provisionalCreditsIssuedCount, 1);
  assert.equal(replayed2.provisionalCreditsIssuedCount, 1);
  assert.equal(replayed2.crashRecoveries, 2);

  // Submit merchant representment -> transitions cleanly to MERCHANT_WIN
  const won = saga.submitMerchantRepresentment(opened.sagaId, 'Signed 3DS2 + Device Proof', 1400);
  assert.equal(won.state, 'MERCHANT_WIN');
  assert.equal(won.provisionalCreditsIssuedCount, 1);
});

test('GcraCodelEngine sheds Tier-3 during 10x Flash-Sale Surge while keeping Tier-1 p99 under 18ms', () => {
  const engine = new GcraCodelEngine();
  engine.triggerFlashSaleSurge(8000);
  for (let i = 0; i < 20; i++) {
    engine.tick(100);
  }
  const snap = engine.getSnapshot();
  assert.equal(snap.codelDropping, true);
  assert.ok(snap.currentSojournMs > snap.sojournTargetMs);
  assert.ok(snap.tier3ShedCount > 0, 'CoDel must shed Tier-3 traffic during surge');
  assert.ok(snap.tier1P99Ms < 18, `Tier-1 p99 (${snap.tier1P99Ms}ms) must stay under 18ms`);
});

test('JepsenLinearizabilityEngine passes under pessimistic row lock and catches NoNegativeAvailableBalance when race bug is injected', () => {
  const jepsen = new JepsenLinearizabilityEngine();
  for (let i = 0; i < 10; i++) {
    jepsen.step();
  }
  const safeSnap = jepsen.getSnapshot();
  assert.equal(safeSnap.halted, false);
  assert.equal(safeSnap.noNegativeAvailableBalance, 'PASS');
  assert.ok(safeSnap.accountBalancePaise >= 0);

  const raceSnap = jepsen.setRaceBugInjected(true);
  assert.equal(raceSnap.halted, true);
  assert.equal(raceSnap.noNegativeAvailableBalance, 'VIOLATION');
  assert.equal(raceSnap.linearizableHistory, 'VIOLATION');
  assert.ok(raceSnap.accountBalancePaise < 0);
  assert.equal(raceSnap.conflictingOpIds.length, 2);
});
