import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NetworkPartitionAutoHealEngine,
  DANGER_ALARM_DURATION_SEC,
  AUTO_HEALING_DURATION_SEC,
  HEALED_BANNER_DURATION_SEC,
} from './networkPartitionAutoHeal';

test('NetworkPartitionAutoHealEngine automatically triggers partition, rings 5s alarm, runs 4 auto-heal steps, and heals cluster', () => {
  const engine = new NetworkPartitionAutoHealEngine({ enabled: true, firstDelaySec: 3 });

  assert.equal(engine.getState().phase, 'STANDBY');
  assert.equal(engine.getState().networkPartitionActive, false);

  // Tick 3 seconds in 1s increments -> triggers automatic partition + 5s danger alarm
  engine.tick(1);
  engine.tick(1);
  const triggered = engine.tick(1.1);
  assert.equal(triggered.state.phase, 'PARTITION_DANGER');
  assert.equal(triggered.state.networkPartitionActive, true);
  assert.equal(triggered.state.alarmRemainingSec, DANGER_ALARM_DURATION_SEC);
  assert.ok(triggered.events.some((e) => e.type === 'PARTITION_ACTIVATED'));
  assert.ok(triggered.events.some((e) => e.type === 'PLAY_DANGER_ALARM_5S'));

  // Tick through the 5-second danger alarm -> transitions into AUTO_HEALING
  let transitionEvents: typeof triggered.events = [];
  for (let i = 0; i < 6; i++) {
    const res = engine.tick(1.0);
    transitionEvents = transitionEvents.concat(res.events);
  }
  assert.equal(engine.getState().phase, 'AUTO_HEALING');
  assert.equal(engine.getState().networkPartitionActive, true);
  assert.ok(transitionEvents.some((e) => e.type === 'HEAL_STAGE_CHANGED'));

  // Tick through AUTO_HEALING_DURATION_SEC -> automatically heals & plays chime
  let healEvents: typeof triggered.events = [];
  for (let i = 0; i < Math.ceil(AUTO_HEALING_DURATION_SEC) + 1; i++) {
    const res = engine.tick(1.0);
    healEvents = healEvents.concat(res.events);
  }
  assert.equal(engine.getState().phase, 'HEALED_RESOLVED');
  assert.equal(engine.getState().networkPartitionActive, false);
  assert.equal(engine.getState().healedCount, 1);
  assert.equal(engine.getState().progressPct, 100);
  assert.ok(engine.getState().steps.every((s) => s.status === 'done'));
  assert.ok(healEvents.some((e) => e.type === 'PARTITION_HEALED'));
  assert.ok(healEvents.some((e) => e.type === 'PLAY_AUTO_HEAL_CHIME'));

  // Tick past HEALED_BANNER_DURATION_SEC -> returns cleanly to STANDBY
  for (let i = 0; i < Math.ceil(HEALED_BANNER_DURATION_SEC) + 1; i++) {
    engine.tick(1.0);
  }
  assert.equal(engine.getState().phase, 'STANDBY');
  assert.ok(engine.getState().nextAutoPartitionSec > 0);
});

test('NetworkPartitionAutoHealEngine supports manual trigger, early forceHealNow, and pausing auto-watch', () => {
  const engine = new NetworkPartitionAutoHealEngine({ enabled: false, firstDelaySec: 5 });

  // Disabled engine does not auto-trigger
  for (let i = 0; i < 8; i++) engine.tick(1.0);
  assert.equal(engine.getState().phase, 'STANDBY');

  // Manual trigger enters PARTITION_DANGER with 5s alarm
  const manual = engine.triggerPartition('manual');
  assert.equal(manual.state.phase, 'PARTITION_DANGER');
  assert.ok(manual.events.some((e) => e.type === 'PLAY_DANGER_ALARM_5S'));

  // Force heal completes immediately and restores 6/6 cluster
  const healed = engine.forceHealNow();
  assert.equal(healed.state.phase, 'HEALED_RESOLVED');
  assert.equal(healed.state.networkPartitionActive, false);
  assert.ok(healed.events.some((e) => e.type === 'PARTITION_HEALED'));
  assert.ok(healed.events.some((e) => e.type === 'PLAY_AUTO_HEAL_CHIME'));
});
