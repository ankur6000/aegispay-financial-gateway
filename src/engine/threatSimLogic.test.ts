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
});

test('attack wave transitions through all stages from routing to volt wall block and money saved', () => {
  let state = startThreatWave(createInitialThreatSimState(), 'attack', 'MITM Exploit', 75000, true);
  assert.equal(state.alertRemainingSec, ALERT_SIREN_DURATION_SEC);

  let sawHackerIntercept = false;
  let sawAlertTrigger = false;
  let sawVoltWallDeploy = false;
  let sawBlockedSaved = false;
  let maxVoltWall = 0;

  // Step through full wave in 0.2s increments
  for (let i = 0; i < 45; i++) {
    const res = stepThreatSimState(state, 0.2);
    state = res.state;
    if (state.phase === 'HACKER_INTERCEPT_ATTEMPT') sawHackerIntercept = true;
    if (res.justTriggeredAlert) sawAlertTrigger = true;
    if (state.phase === 'VOLT_WALL_DEPLOYING') sawVoltWallDeploy = true;
    if (res.justBlockedSaved) sawBlockedSaved = true;
    maxVoltWall = Math.max(maxVoltWall, state.voltWallTarget);
    if (res.justFinishedWave) break;
  }

  assert.equal(sawHackerIntercept, true, 'Should enter hacker intercept phase');
  assert.equal(sawAlertTrigger, true, 'Should trigger 5-second fraud alert');
  assert.equal(sawVoltWallDeploy, true, 'Should deploy full Volt Wall barrier');
  assert.equal(sawBlockedSaved, true, 'Should mark hijack failed and Rupee amount saved');
  assert.equal(maxVoltWall, 1.0, 'Volt Wall should reach full deployment height');
  assert.equal(state.packetSavedReturn, true, 'Protected Rupee packet should return safely');
  assert.equal(state.completedWaves, 1);
  assert.match(getPhaseLabel('ATTACK_BLOCKED_SAVED', 'attack', 75000), /75,000 SAVED/);
});

test('legit payment wave settles cleanly without activating hacker intercept or volt wall', () => {
  let state = startThreatWave(createInitialThreatSimState(), 'legit', 'Verified Retail UPI', 12400);
  let sawLegitSettle = false;
  let maxVoltWall = 0;

  for (let i = 0; i < 30; i++) {
    const res = stepThreatSimState(state, 0.2);
    state = res.state;
    if (res.justSettledLegit) sawLegitSettle = true;
    maxVoltWall = Math.max(maxVoltWall, state.voltWallTarget);
    assert.equal(res.justTriggeredAlert, false);
    assert.equal(state.beamProgress, 0);
    if (res.justFinishedWave) break;
  }

  assert.equal(sawLegitSettle, true);
  assert.ok(maxVoltWall <= 0.15);
  assert.equal(derivePhaseFromProgress('legit', 0.9), 'LEGIT_SETTLED');
});

test('paused simulation does not advance progress or alert countdown', () => {
  const paused = {
    ...startThreatWave(createInitialThreatSimState(), 'attack', 'Botnet Burst', 25000, true),
    playing: false,
  };
  const res = stepThreatSimState(paused, 1.0);
  assert.equal(res.state.progress, 0);
  assert.equal(res.state.alertRemainingSec, ALERT_SIREN_DURATION_SEC);
});
