export type SimScenarioMode = 'attack' | 'legit';

export type SimPhase =
  | 'IDLE'
  | 'ROUTING_START'
  | 'HACKER_INTERCEPT_ATTEMPT'
  | 'FRAUD_DETECTED_ALERT'
  | 'VOLT_WALL_DEPLOYING'
  | 'ATTACK_BLOCKED_SAVED'
  | 'LEGIT_SETTLED';

export interface ThreatSimState {
  mode: SimScenarioMode;
  playing: boolean;
  progress: number; // 0..1 across current wave
  durationSec: number;
  phase: SimPhase;
  attackName: string;
  amountRs: number;
  alertRemainingSec: number; // 0..5.0 monotonic countdown during attack alert
  voltWallTarget: number; // 0..1 barrier elevation
  hackerActive: number; // 0..1 typing & attack intensity
  beamProgress: number; // 0..1 red hijack beam reach toward payment rail
  deflectedPulse: number; // 0..1 impact flash when Volt Wall blocks beam
  packetT: number; // 0..1 along Human -> Gate -> Vault -> Merchant
  packetSavedReturn: boolean;
  waveSequence: number;
  completedWaves: number;
}

export const ATTACK_WAVE_DURATION_SEC = 7.2;
export const LEGIT_WAVE_DURATION_SEC = 4.8;
export const ALERT_SIREN_DURATION_SEC = 5.0;

export function createInitialThreatSimState(): ThreatSimState {
  return {
    mode: 'attack',
    playing: true,
    progress: 0,
    durationSec: ATTACK_WAVE_DURATION_SEC,
    phase: 'ROUTING_START',
    attackName: 'MITM Card Hijack Attempt',
    amountRs: 48500,
    alertRemainingSec: 0,
    voltWallTarget: 0.14,
    hackerActive: 0.35,
    beamProgress: 0,
    deflectedPulse: 0,
    packetT: 0,
    packetSavedReturn: false,
    waveSequence: 1,
    completedWaves: 0,
  };
}

export function startThreatWave(
  state: ThreatSimState,
  mode: SimScenarioMode,
  attackName: string,
  amountRs: number,
  immediateAlert = false,
): ThreatSimState {
  const safeAmount = Math.max(500, Math.round(amountRs));
  return {
    ...state,
    mode,
    playing: true,
    progress: 0,
    durationSec: mode === 'attack' ? ATTACK_WAVE_DURATION_SEC : LEGIT_WAVE_DURATION_SEC,
    phase: 'ROUTING_START',
    attackName:
      attackName.trim() || (mode === 'attack' ? 'Cyber Hijack Attempt' : 'Verified UPI / Card Routing'),
    amountRs: safeAmount,
    alertRemainingSec: mode === 'attack' && immediateAlert ? ALERT_SIREN_DURATION_SEC : 0,
    voltWallTarget: 0.12,
    hackerActive: mode === 'attack' ? 0.55 : 0.08,
    beamProgress: 0,
    deflectedPulse: 0,
    packetT: 0,
    packetSavedReturn: false,
    waveSequence: state.waveSequence + 1,
  };
}

export function derivePhaseFromProgress(mode: SimScenarioMode, progress: number): SimPhase {
  const p = Math.max(0, Math.min(1, progress));
  if (mode === 'legit') {
    if (p < 0.25) return 'ROUTING_START';
    return 'LEGIT_SETTLED';
  }
  if (p < 0.15) return 'ROUTING_START';
  if (p < 0.32) return 'HACKER_INTERCEPT_ATTEMPT';
  if (p < 0.50) return 'FRAUD_DETECTED_ALERT';
  if (p < 0.76) return 'VOLT_WALL_DEPLOYING';
  return 'ATTACK_BLOCKED_SAVED';
}

export interface StepResult {
  state: ThreatSimState;
  justTriggeredAlert: boolean;
  justBlockedSaved: boolean;
  justSettledLegit: boolean;
  justFinishedWave: boolean;
}

export function stepThreatSimState(prev: ThreatSimState, dtSec: number): StepResult {
  if (!prev.playing || dtSec <= 0) {
    return {
      state: prev,
      justTriggeredAlert: false,
      justBlockedSaved: false,
      justSettledLegit: false,
      justFinishedWave: false,
    };
  }

  const nextProgress = prev.progress + dtSec / Math.max(1, prev.durationSec);
  const clamped = Math.min(1, nextProgress);
  const nextPhase = derivePhaseFromProgress(prev.mode, clamped);

  const justTriggeredAlert =
    prev.mode === 'attack' &&
    prev.phase === 'ROUTING_START' &&
    nextPhase === 'HACKER_INTERCEPT_ATTEMPT';

  const justBlockedSaved =
    prev.mode === 'attack' &&
    prev.phase !== 'ATTACK_BLOCKED_SAVED' &&
    nextPhase === 'ATTACK_BLOCKED_SAVED';

  const justSettledLegit =
    prev.mode === 'legit' &&
    prev.progress < 0.88 &&
    clamped >= 0.88;

  const justFinishedWave = nextProgress >= 1.0;

  let voltWallTarget = 0.14;
  let hackerActive = 0.15;
  let beamProgress = 0;
  let deflectedPulse = 0;
  let packetT = 0;
  let packetSavedReturn = false;

  if (prev.mode === 'legit') {
    voltWallTarget = 0.1;
    hackerActive = 0.05;
    beamProgress = 0;
    deflectedPulse = 0;
    packetT = Math.min(1, clamped / 0.9);
  } else {
    if (clamped < 0.15) {
      const local = clamped / 0.15;
      packetT = local * 0.34;
      voltWallTarget = 0.12;
      hackerActive = 0.45 + local * 0.35;
      beamProgress = 0;
    } else if (clamped < 0.32) {
      const local = (clamped - 0.15) / 0.17;
      packetT = 0.34 + local * 0.12;
      voltWallTarget = 0.24;
      hackerActive = 1.0;
      beamProgress = Math.min(1, local * 1.15);
    } else if (clamped < 0.50) {
      const local = (clamped - 0.32) / 0.18;
      packetT = 0.46;
      voltWallTarget = 0.24 + local * 0.76;
      hackerActive = 0.95;
      beamProgress = 1.0;
      deflectedPulse = Math.sin(local * Math.PI);
    } else if (clamped < 0.76) {
      const local = (clamped - 0.50) / 0.26;
      packetT = 0.46 * (1 - local * 0.85);
      packetSavedReturn = true;
      voltWallTarget = 1.0;
      hackerActive = 0.65 - local * 0.3;
      beamProgress = Math.max(0, 1.0 - local * 0.7);
      deflectedPulse = 1.0 - local * 0.45;
    } else {
      const local = (clamped - 0.76) / 0.24;
      packetT = 0.06;
      packetSavedReturn = true;
      voltWallTarget = 1.0 - local * 0.3;
      hackerActive = 0.12;
      beamProgress = 0;
      deflectedPulse = Math.max(0, 0.35 - local * 0.35);
    }
  }

  // Monotonic 5.0-second alert countdown (starts on immediate user trigger OR when hacker intercepts)
  let alertRemainingSec = prev.alertRemainingSec;
  if (prev.mode === 'attack') {
    if (alertRemainingSec > 0) {
      alertRemainingSec = Math.max(0, alertRemainingSec - dtSec);
    } else if (justTriggeredAlert) {
      alertRemainingSec = ALERT_SIREN_DURATION_SEC;
    }
  } else {
    alertRemainingSec = 0;
  }

  const nextState: ThreatSimState = {
    ...prev,
    progress: clamped,
    phase: nextPhase,
    alertRemainingSec,
    voltWallTarget,
    hackerActive,
    beamProgress,
    deflectedPulse,
    packetT,
    packetSavedReturn,
    completedWaves: justFinishedWave ? prev.completedWaves + 1 : prev.completedWaves,
  };

  return {
    state: nextState,
    justTriggeredAlert,
    justBlockedSaved,
    justSettledLegit,
    justFinishedWave,
  };
}

export function getPhaseLabel(phase: SimPhase, mode: SimScenarioMode, amountRs: number): string {
  const amt = `₹${amountRs.toLocaleString('en-IN')}`;
  switch (phase) {
    case 'ROUTING_START':
      return mode === 'attack'
        ? `USER INITIATING CARD PAYMENT (${amt})`
        : `ROUTING VERIFIED PAYMENT (${amt})`;
    case 'HACKER_INTERCEPT_ATTEMPT':
      return 'HACKER INTERCEPTING PAYMENT RAIL';
    case 'FRAUD_DETECTED_ALERT':
      return 'CYBER FRAUD DETECTED • 5S ALERT ACTIVE';
    case 'VOLT_WALL_DEPLOYING':
      return 'VOLT WALL DEPLOYED • HIJACK BLOCKED';
    case 'ATTACK_BLOCKED_SAVED':
      return `TRANSACTION HIJACK FAILED • ${amt} SAVED`;
    case 'LEGIT_SETTLED':
      return `BANK SETTLED TO MERCHANT (${amt})`;
    case 'IDLE':
    default:
      return 'PERIMETER MONITORING ACTIVE';
  }
}
