import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALERT_SIREN_DURATION_SEC,
  createInitialThreatSimState,
  derivePhaseFromProgress,
  getPhaseLabel,
  startThreatWave,
  stepThreatSimState,
} from './threatSimLogic.ts';

test('createInitialThreatSimState initializes cleanly in playing attack mode', () => {
  const state = createInitialThreatSimState();
  assert.equal(state.playing, true);
  assert.equal(state.mode, 'attack');
  assert.equal(state.phase, 'ROUTING_START');
  assert.equal(state.amountRs, 48500);
  assert.equal(state.refundActive, false);
});

test('attack wave transitions through shield block, bank hold, and full bank refund to customer', () => {
  let state = startThreatWave(createInitialThreatSimState(), 'attack', 'Card Hijack Attempt', 75000, true);
  assert.equal(state.alertRemainingSec, ALERT_SIREN_DURATION_SEC);

  let sawHackerIntercept = false;
  let sawAlertTrigger = false;
  let sawVoltWallDeploy = false;
  let sawBankSecuring = false;
  let sawBankRefunding = false;
  let sawBlockedSaved = false;
  let maxVoltWall = 0;
  let maxRefundArc = 0;

  for (let i = 0; i < 55; i++) {
    const res = stepThreatSimState(state, 0.2);
    state = res.state;
    if (state.phase === 'HACKER_INTERCEPT_ATTEMPT') sawHackerIntercept = true;
    if (res.justTriggeredAlert) sawAlertTrigger = true;
    if (state.phase === 'VOLT_WALL_DEPLOYING') sawVoltWallDeploy = true;
    if (res.justBankSecured || state.phase === 'BANK_SECURING_MONEY') sawBankSecuring = true;
    if (res.justBankRefundStarted || state.phase === 'BANK_REFUNDED_TO_CUSTOMER') sawBankRefunding = true;
    if (res.justBlockedSaved) sawBlockedSaved = true;
    maxVoltWall = Math.max(maxVoltWall, state.voltWallTarget);
    maxRefundArc = Math.max(maxRefundArc, state.refundArcProgress);
    if (res.justFinishedWave) break;
  }

  assert.equal(sawHackerIntercept, true, 'Should enter hacker intercept phase');
  assert.equal(sawAlertTrigger, true, 'Should trigger 5-second fraud alert');
  assert.equal(sawVoltWallDeploy, true, 'Should deploy full shield wall barrier');
  assert.equal(sawBankSecuring, true, 'Should show Bank taking & locking money safely inside');
  assert.equal(sawBankRefunding, true, 'Should show Bank refunding money back to customer');
  assert.equal(sawBlockedSaved, true, 'Should finish with hacker blocked and money refunded');
  assert.equal(maxVoltWall, 1.0, 'Shield Wall should reach full height');
  assert.equal(maxRefundArc, 1.0, 'Bank refund arc should reach customer cleanly');
  assert.equal(state.packetSavedReturn, true, 'Protected Rupee money should return safely');
  assert.equal(state.completedWaves, 1);
  assert.match(getPhaseLabel('ATTACK_BLOCKED_SAVED', 'attack', 75000), /Bank Refunded ₹75,000/);
});

test('legit payment wave settles cleanly without activating hacker intercept or refund', () => {
  let state = startThreatWave(createInitialThreatSimState(), 'legit', 'Safe Shop Payment', 12400);
  let sawLegitSettle = false;
  let maxVoltWall = 0;

  for (let i = 0; i < 35; i++) {
    const res = stepThreatSimState(state, 0.2);
    state = res.state;
    if (res.justSettledLegit) sawLegitSettle = true;
    maxVoltWall = Math.max(maxVoltWall, state.voltWallTarget);
    assert.equal(res.justTriggeredAlert, false);
    assert.equal(state.beamProgress, 0);
    assert.equal(state.refundActive, false);
    if (res.justFinishedWave) break;
  }

  assert.equal(sawLegitSettle, true);
  assert.ok(maxVoltWall <= 0.15);
  assert.equal(derivePhaseFromProgress('legit', 0.9), 'LEGIT_SETTLED');
});

test('paused simulation does not advance progress or alert countdown', () => {
  const paused = {
    ...startThreatWave(createInitialThreatSimState(), 'attack', 'Fake Website Attack', 25000, true),
    playing: false,
  };
  const res = stepThreatSimState(paused, 1.0);
  assert.equal(res.state.progress, 0);
  assert.equal(res.state.alertRemainingSec, ALERT_SIREN_DURATION_SEC);
});
