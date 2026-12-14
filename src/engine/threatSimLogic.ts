export type SimScenarioMode = 'attack' | 'legit';

export type SimPhase =
  | 'IDLE'
  | 'ROUTING_START'
  | 'HACKER_INTERCEPT_ATTEMPT'
  | 'FRAUD_DETECTED_ALERT'
  | 'VOLT_WALL_DEPLOYING'
  | 'BANK_SECURING_MONEY'
  | 'BANK_REFUNDED_TO_CUSTOMER'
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
  deflectedPulse: number; // 0..1 impact flash when Shield Wall blocks beam
  packetT: number; // 0..1 along Customer -> Shield Wall -> Bank -> Shop
  bankHoldProgress: number; // 0..1 Bank taking & locking money safely inside
  refundActive: boolean; // true while Bank is refunding money back to Customer
  refundArcProgress: number; // 0..1 overhead refund arc Bank -> Customer
  packetSavedReturn: boolean;
  waveSequence: number;
  completedWaves: number;
}

export const ATTACK_WAVE_DURATION_SEC = 8.4;
export const LEGIT_WAVE_DURATION_SEC = 5.0;
export const ALERT_SIREN_DURATION_SEC = 5.0;

export function createInitialThreatSimState(): ThreatSimState {
  return {
    mode: 'attack',
    playing: true,
    progress: 0,
    durationSec: ATTACK_WAVE_DURATION_SEC,
    phase: 'ROUTING_START',
    attackName: 'Card Stealing Attempt',
    amountRs: 48500,
    alertRemainingSec: 0,
    voltWallTarget: 0.14,
    hackerActive: 0.35,
    beamProgress: 0,
    deflectedPulse: 0,
    packetT: 0,
    bankHoldProgress: 0,
    refundActive: false,
    refundArcProgress: 0,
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
      attackName.trim() || (mode === 'attack' ? 'Hacker Card Steal Attempt' : 'Safe Shop Card Payment'),
    amountRs: safeAmount,
    alertRemainingSec: mode === 'attack' && immediateAlert ? ALERT_SIREN_DURATION_SEC : 0,
    voltWallTarget: 0.12,
    hackerActive: mode === 'attack' ? 0.55 : 0.08,
    beamProgress: 0,
    deflectedPulse: 0,
    packetT: 0,
    bankHoldProgress: 0,
    refundActive: false,
    refundArcProgress: 0,
    packetSavedReturn: false,
    waveSequence: state.waveSequence + 1,
  };
}

export function derivePhaseFromProgress(mode: SimScenarioMode, progress: number): SimPhase {
  const p = Math.max(0, Math.min(1, progress));
  if (mode === 'legit') {
    if (p < 0.32) return 'ROUTING_START';
    if (p < 0.72) return 'BANK_SECURING_MONEY';
    return 'LEGIT_SETTLED';
  }
  if (p < 0.14) return 'ROUTING_START';
  if (p < 0.28) return 'HACKER_INTERCEPT_ATTEMPT';
  if (p < 0.44) return 'FRAUD_DETECTED_ALERT';
  if (p < 0.60) return 'VOLT_WALL_DEPLOYING';
  if (p < 0.76) return 'BANK_SECURING_MONEY';
  if (p < 0.93) return 'BANK_REFUNDED_TO_CUSTOMER';
  return 'ATTACK_BLOCKED_SAVED';
}

export interface StepResult {
  state: ThreatSimState;
  justTriggeredAlert: boolean;
  justBankSecured: boolean;
  justBankRefundStarted: boolean;
  justBlockedSaved: boolean;
  justSettledLegit: boolean;
  justFinishedWave: boolean;
}

export function stepThreatSimState(prev: ThreatSimState, dtSec: number): StepResult {
  if (!prev.playing || dtSec <= 0) {
    return {
      state: prev,
      justTriggeredAlert: false,
      justBankSecured: false,
      justBankRefundStarted: false,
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

  const justBankSecured =
    prev.mode === 'attack' &&
    prev.phase !== 'BANK_SECURING_MONEY' &&
    nextPhase === 'BANK_SECURING_MONEY';

  const justBankRefundStarted =
    prev.mode === 'attack' &&
    prev.phase !== 'BANK_REFUNDED_TO_CUSTOMER' &&
    nextPhase === 'BANK_REFUNDED_TO_CUSTOMER';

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
  let bankHoldProgress = 0;
  let refundActive = false;
  let refundArcProgress = 0;
  let packetSavedReturn = false;

  if (prev.mode === 'legit') {
    voltWallTarget = 0.1;
    hackerActive = 0.05;
    beamProgress = 0;
    deflectedPulse = 0;
    packetT = Math.min(1, clamped / 0.92);
    if (clamped >= 0.35 && clamped <= 0.78) {
      bankHoldProgress = Math.sin(((clamped - 0.35) / 0.43) * Math.PI);
    }
  } else {
    if (clamped < 0.14) {
      // Stage 1: Customer taps card & money starts moving
      const local = clamped / 0.14;
      packetT = local * 0.28;
      voltWallTarget = 0.12;
      hackerActive = 0.45 + local * 0.35;
    } else if (clamped < 0.28) {
      // Stage 2: Hacker fires red attack beam trying to grab the money
      const local = (clamped - 0.14) / 0.14;
      packetT = 0.28 + local * 0.13;
      voltWallTarget = 0.22;
      hackerActive = 1.0;
      beamProgress = Math.min(1, local * 1.15);
    } else if (clamped < 0.44) {
      // Stage 3: Danger detected! 5-sec alarm & Shield Wall shoots up
      const local = (clamped - 0.28) / 0.16;
      packetT = 0.41 + local * 0.06;
      voltWallTarget = 0.22 + local * 0.78;
      hackerActive = 0.95;
      beamProgress = 1.0;
      deflectedPulse = Math.sin(local * Math.PI);
    } else if (clamped < 0.60) {
      // Stage 4: Shield Wall blocks hacker while safely escorting money into the 3D Bank
      const local = (clamped - 0.44) / 0.16;
      packetT = 0.47 + local * (0.706 - 0.47);
      voltWallTarget = 1.0;
      hackerActive = 0.75 - local * 0.35;
      beamProgress = Math.max(0, 1.0 - local * 0.45);
      deflectedPulse = 1.0 - local * 0.35;
    } else if (clamped < 0.76) {
      // Stage 5: Bank takes the money & locks it safely inside the vault
      const local = (clamped - 0.60) / 0.16;
      packetT = 0.706;
      bankHoldProgress = Math.min(1, local * 1.15);
      packetSavedReturn = true;
      voltWallTarget = 1.0;
      hackerActive = 0.35 - local * 0.25;
      beamProgress = Math.max(0, 0.55 - local * 0.55);
      deflectedPulse = Math.max(0, 0.65 - local * 0.65);
    } else if (clamped < 0.93) {
      // Stage 6: Bank refunds the full Rupee amount back to Customer over the emerald arc
      const local = (clamped - 0.76) / 0.17;
      packetT = 0.706;
      bankHoldProgress = 1.0 - local * 0.45;
      refundActive = true;
      refundArcProgress = Math.min(1, local);
      packetSavedReturn = true;
      voltWallTarget = 0.95 - local * 0.25;
      hackerActive = 0.1;
      beamProgress = 0;
      deflectedPulse = 0;
    } else {
      // Stage 7: Refund arrived safely in Customer's hands!
      const local = (clamped - 0.93) / 0.07;
      packetT = 0.0;
      bankHoldProgress = 0.45 * (1 - local);
      refundActive = true;
      refundArcProgress = 1.0;
      packetSavedReturn = true;
      voltWallTarget = 0.7 - local * 0.28;
      hackerActive = 0.08;
      beamProgress = 0;
      deflectedPulse = 0;
    }
  }

  // Monotonic 5.0-second alert countdown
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
    bankHoldProgress,
    refundActive,
    refundArcProgress,
    packetSavedReturn,
    completedWaves: justFinishedWave ? prev.completedWaves + 1 : prev.completedWaves,
  };

  return {
    state: nextState,
    justTriggeredAlert,
    justBankSecured,
    justBankRefundStarted,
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
        ? `1. Customer Paying ${amt} by Card`
        : `1. Customer Paying ${amt} Safely`;
    case 'HACKER_INTERCEPT_ATTEMPT':
      return `2. Danger! Hacker Trying to Steal ${amt}`;
    case 'FRAUD_DETECTED_ALERT':
      return '3. Hacker Caught! 5s Alarm & Shield Wall Up';
    case 'VOLT_WALL_DEPLOYING':
      return `4. Shield Blocking Hacker • Moving ${amt} to Bank`;
    case 'BANK_SECURING_MONEY':
      return mode === 'legit'
        ? `2. Bank Checking & Approving ${amt}`
        : `5. Bank Took & Locked ${amt} Safely Inside`;
    case 'BANK_REFUNDED_TO_CUSTOMER':
      return `6. Bank Refunding ${amt} Back to Customer`;
    case 'ATTACK_BLOCKED_SAVED':
      return `Safe! Hacker Blocked & Bank Refunded ${amt}`;
    case 'LEGIT_SETTLED':
      return `Done! Shop Received ${amt} Safely`;
    case 'IDLE':
    default:
      return 'Safety Shield Ready & Watching';
  }
}
