export type PartitionAutoHealPhase =
  | 'STANDBY'
  | 'PARTITION_DANGER'
  | 'AUTO_HEALING'
  | 'HEALED_RESOLVED';

export type AutoHealActionEvent =
  | { type: 'PARTITION_ACTIVATED'; incidentId: string }
  | { type: 'PLAY_DANGER_ALARM_5S'; incidentId: string }
  | { type: 'HEAL_STAGE_CHANGED'; stageIndex: number; label: string }
  | { type: 'PARTITION_HEALED'; incidentId: string }
  | { type: 'PLAY_AUTO_HEAL_CHIME'; incidentId: string };

export interface AutoHealStep {
  id: number;
  label: string;
  detail: string;
  status: 'pending' | 'active' | 'done';
}

export interface PartitionAutoHealState {
  enabled: boolean;
  phase: PartitionAutoHealPhase;
  incidentId: string | null;
  incidentCount: number;
  healedCount: number;
  /** Seconds remaining until the next automatic network partition drill in STANDBY */
  nextAutoPartitionSec: number;
  /** Elapsed seconds in the current active phase */
  phaseElapsedSec: number;
  /** Total duration of the current phase */
  phaseDurationSec: number;
  /** Remaining seconds of the 5-second danger alarm */
  alarmRemainingSec: number;
  /** 0..100 overall remediation progress */
  progressPct: number;
  /** Human-readable plain-English headline */
  headline: string;
  /** Human-readable plain-English subtext */
  subtext: string;
  /** Current 4-step automated system action checklist */
  steps: AutoHealStep[];
  /** Whether the backend 3D/Raft network partition should currently be active */
  networkPartitionActive: boolean;
}

export const AUTO_PARTITION_FIRST_DELAY_SEC = 12;
export const AUTO_PARTITION_INTERVAL_SEC = 34;
export const DANGER_ALARM_DURATION_SEC = 5.0;
export const AUTO_HEALING_DURATION_SEC = 4.8;
export const HEALED_BANNER_DURATION_SEC = 4.2;

const BASE_HEAL_STEPS: Array<{ id: number; label: string; detail: string }> = [
  {
    id: 1,
    label: 'Isolate & Fence Split Shards (S4/S5)',
    detail: 'Blocking unsafe minority writes so zero Rupee (₹) payments can double-spend.',
  },
  {
    id: 2,
    label: 'Lock Raft Majority Quorum (S0–S3)',
    detail: '4/6 healthy servers continue processing verified customer payments safely.',
  },
  {
    id: 3,
    label: 'Repair Mesh Links & Replay WAL',
    detail: 'Reconnecting encrypted fiber routes and catching up missed journal records.',
  },
  {
    id: 4,
    label: 'Restore 6/6 Cluster & Verify Balance',
    detail: 'Rejoining S4/S5 and confirming Money In === Money Out across all shards.',
  },
];

function buildSteps(phase: PartitionAutoHealPhase, phaseElapsedSec: number): AutoHealStep[] {
  if (phase === 'STANDBY') {
    return BASE_HEAL_STEPS.map((s) => ({ ...s, status: 'pending' }));
  }
  if (phase === 'PARTITION_DANGER') {
    return BASE_HEAL_STEPS.map((s, idx) => ({
      ...s,
      status: idx === 0 ? 'active' : 'pending',
    }));
  }
  if (phase === 'HEALED_RESOLVED') {
    return BASE_HEAL_STEPS.map((s) => ({ ...s, status: 'done' }));
  }

  // AUTO_HEALING: step 1 done immediately, steps 2..4 advance evenly across AUTO_HEALING_DURATION_SEC
  const ratio = Math.max(0, Math.min(0.999, phaseElapsedSec / AUTO_HEALING_DURATION_SEC));
  const activeIdx = Math.min(3, 1 + Math.floor(ratio * 3));
  return BASE_HEAL_STEPS.map((s, idx) => ({
    ...s,
    status: idx < activeIdx ? 'done' : idx === activeIdx ? 'active' : 'pending',
  }));
}

export class NetworkPartitionAutoHealEngine {
  private state: PartitionAutoHealState;
  private lastHealStageIdx = -1;

  constructor(options?: { enabled?: boolean; firstDelaySec?: number }) {
    const enabled = options?.enabled ?? true;
    const firstDelay = options?.firstDelaySec ?? AUTO_PARTITION_FIRST_DELAY_SEC;
    this.state = {
      enabled,
      phase: 'STANDBY',
      incidentId: null,
      incidentCount: 0,
      healedCount: 0,
      nextAutoPartitionSec: firstDelay,
      phaseElapsedSec: 0,
      phaseDurationSec: firstDelay,
      alarmRemainingSec: 0,
      progressPct: 0,
      headline: 'All 6 Payment Servers Healthy (Auto-Heal Armed)',
      subtext: `Automatic network partition resilience drill scheduled in ${Math.ceil(firstDelay)}s.`,
      steps: buildSteps('STANDBY', 0),
      networkPartitionActive: false,
    };
  }

  getState(): PartitionAutoHealState {
    return {
      ...this.state,
      steps: this.state.steps.map((s) => ({ ...s })),
    };
  }

  setEnabled(enabled: boolean): PartitionAutoHealState {
    this.state.enabled = enabled;
    if (this.state.phase === 'STANDBY') {
      if (enabled && this.state.nextAutoPartitionSec <= 0) {
        this.state.nextAutoPartitionSec = AUTO_PARTITION_INTERVAL_SEC;
      }
      this.state.subtext = enabled
        ? `Automatic network partition resilience drill scheduled in ${Math.ceil(this.state.nextAutoPartitionSec)}s.`
        : 'Automatic partition drills paused. Click "Simulate Network Partition" anytime to run manually.';
    }
    return this.getState();
  }

  /**
   * Immediately triggers a Network Partition Danger incident with 5-second alarm
   * followed by automatic system self-healing.
   */
  triggerPartition(source: 'auto' | 'manual' = 'manual'): {
    state: PartitionAutoHealState;
    events: AutoHealActionEvent[];
  } {
    if (this.state.phase === 'PARTITION_DANGER' || this.state.phase === 'AUTO_HEALING') {
      return { state: this.getState(), events: [] };
    }

    this.state.incidentCount += 1;
    const incidentId = `NET-SPLIT-${String(100 + this.state.incidentCount)}`;
    this.state.phase = 'PARTITION_DANGER';
    this.state.incidentId = incidentId;
    this.state.phaseElapsedSec = 0;
    this.state.phaseDurationSec = DANGER_ALARM_DURATION_SEC;
    this.state.alarmRemainingSec = DANGER_ALARM_DURATION_SEC;
    this.state.progressPct = 10;
    this.state.networkPartitionActive = true;
    this.lastHealStageIdx = 0;
    this.state.steps = buildSteps('PARTITION_DANGER', 0);
    this.state.headline =
      source === 'auto'
        ? `DANGER: AUTOMATIC NETWORK PARTITION DETECTED (${incidentId})`
        : `DANGER: NETWORK PARTITION SPLIT-BRAIN ALERT (${incidentId})`;
    this.state.subtext =
      'Shards S4 & S5 severed from cluster! 5-second danger alarm sounding — fencing minority writes & arming automatic self-heal.';

    return {
      state: this.getState(),
      events: [
        { type: 'PARTITION_ACTIVATED', incidentId },
        { type: 'PLAY_DANGER_ALARM_5S', incidentId },
      ],
    };
  }

  /**
   * Immediately starts or completes auto-healing if the operator clicks "Heal Now".
   */
  forceHealNow(): { state: PartitionAutoHealState; events: AutoHealActionEvent[] } {
    if (this.state.phase === 'STANDBY' || this.state.phase === 'HEALED_RESOLVED') {
      return { state: this.getState(), events: [] };
    }
    return this.completeHealing();
  }

  /**
   * Advances the autonomous watchdog, 5-second danger countdown, automated healing steps,
   * and final restoration banner by `dtSec` seconds.
   */
  tick(dtSec: number): { state: PartitionAutoHealState; events: AutoHealActionEvent[] } {
    const dt = Math.max(0, Math.min(1.5, dtSec));
    const events: AutoHealActionEvent[] = [];

    if (this.state.phase === 'STANDBY') {
      if (this.state.enabled) {
        this.state.nextAutoPartitionSec = Math.max(0, this.state.nextAutoPartitionSec - dt);
        this.state.subtext = `Automatic network partition resilience drill in ${Math.ceil(this.state.nextAutoPartitionSec)}s.`;
        if (this.state.nextAutoPartitionSec <= 0) {
          return this.triggerPartition('auto');
        }
      }
      return { state: this.getState(), events };
    }

    this.state.phaseElapsedSec += dt;

    if (this.state.phase === 'PARTITION_DANGER') {
      this.state.alarmRemainingSec = Math.max(
        0,
        DANGER_ALARM_DURATION_SEC - this.state.phaseElapsedSec,
      );
      this.state.progressPct = Math.min(
        40,
        10 + Math.round((this.state.phaseElapsedSec / DANGER_ALARM_DURATION_SEC) * 30),
      );
      this.state.steps = buildSteps('PARTITION_DANGER', this.state.phaseElapsedSec);

      if (this.state.phaseElapsedSec >= DANGER_ALARM_DURATION_SEC) {
        this.state.phase = 'AUTO_HEALING';
        this.state.phaseElapsedSec = 0;
        this.state.phaseDurationSec = AUTO_HEALING_DURATION_SEC;
        this.state.alarmRemainingSec = 0;
        this.state.progressPct = 45;
        this.state.steps = buildSteps('AUTO_HEALING', 0);
        this.state.headline = `SYSTEM ACTION: AUTO-HEALING NETWORK PARTITION (${this.state.incidentId})`;
        this.state.subtext =
          'Autonomous recovery active: verifying Raft majority quorum, repairing shard mesh, and replaying missed Rupee (₹) entries.';
        this.lastHealStageIdx = 1;
        events.push({
          type: 'HEAL_STAGE_CHANGED',
          stageIndex: 1,
          label: BASE_HEAL_STEPS[1].label,
        });
      }
      return { state: this.getState(), events };
    }

    if (this.state.phase === 'AUTO_HEALING') {
      this.state.steps = buildSteps('AUTO_HEALING', this.state.phaseElapsedSec);
      const ratio = Math.min(1, this.state.phaseElapsedSec / AUTO_HEALING_DURATION_SEC);
      this.state.progressPct = Math.min(96, 45 + Math.round(ratio * 51));

      const activeIdx = this.state.steps.findIndex((s) => s.status === 'active');
      if (activeIdx >= 0 && activeIdx !== this.lastHealStageIdx) {
        this.lastHealStageIdx = activeIdx;
        this.state.subtext = `Auto-Heal Step ${activeIdx + 1}/4: ${this.state.steps[activeIdx].detail}`;
        events.push({
          type: 'HEAL_STAGE_CHANGED',
          stageIndex: activeIdx,
          label: this.state.steps[activeIdx].label,
        });
      }

      if (this.state.phaseElapsedSec >= AUTO_HEALING_DURATION_SEC) {
        return this.completeHealing();
      }
      return { state: this.getState(), events };
    }

    // HEALED_RESOLVED
    if (this.state.phaseElapsedSec >= HEALED_BANNER_DURATION_SEC) {
      this.state.phase = 'STANDBY';
      this.state.phaseElapsedSec = 0;
      this.state.phaseDurationSec = AUTO_PARTITION_INTERVAL_SEC;
      this.state.nextAutoPartitionSec = AUTO_PARTITION_INTERVAL_SEC;
      this.state.progressPct = 0;
      this.state.steps = buildSteps('STANDBY', 0);
      this.state.headline = 'All 6 Payment Servers Healthy (Auto-Heal Armed)';
      this.state.subtext = this.state.enabled
        ? `Automatic network partition resilience drill in ${AUTO_PARTITION_INTERVAL_SEC}s.`
        : 'Automatic partition drills paused.';
    }
    return { state: this.getState(), events };
  }

  private completeHealing(): { state: PartitionAutoHealState; events: AutoHealActionEvent[] } {
    const incidentId = this.state.incidentId ?? `NET-SPLIT-${100 + this.state.incidentCount}`;
    this.state.phase = 'HEALED_RESOLVED';
    this.state.phaseElapsedSec = 0;
    this.state.phaseDurationSec = HEALED_BANNER_DURATION_SEC;
    this.state.alarmRemainingSec = 0;
    this.state.progressPct = 100;
    this.state.healedCount += 1;
    this.state.networkPartitionActive = false;
    this.state.steps = buildSteps('HEALED_RESOLVED', 0);
    this.state.headline = `AUTO-HEAL COMPLETE: 6/6 SHARDS RESTORED (${incidentId})`;
    this.state.subtext =
      'Network partition healed automatically! Shards S4 & S5 rejoined Raft quorum with zero lost Rupee (₹) transactions.';

    return {
      state: this.getState(),
      events: [
        { type: 'PARTITION_HEALED', incidentId },
        { type: 'PLAY_AUTO_HEAL_CHIME', incidentId },
      ],
    };
  }
}
