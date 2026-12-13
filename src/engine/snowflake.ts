// Custom epoch: 2025-01-01T00:00:00.000Z
const AEGIS_EPOCH = 1735689600000n;
const DATACENTER_BITS = 5n;
const WORKER_BITS = 5n;
const SEQUENCE_BITS = 12n;

const MAX_DATACENTER_ID = (1n << DATACENTER_BITS) - 1n;
const MAX_WORKER_ID = (1n << WORKER_BITS) - 1n;
const SEQUENCE_MASK = (1n << SEQUENCE_BITS) - 1n;

const WORKER_SHIFT = SEQUENCE_BITS;
const DATACENTER_SHIFT = SEQUENCE_BITS + WORKER_BITS;
const TIMESTAMP_SHIFT = SEQUENCE_BITS + WORKER_BITS + DATACENTER_BITS;

export interface DecodedSnowflake {
  id: string;
  timestampMs: number;
  isoTime: string;
  datacenterId: number;
  workerId: number;
  sequence: number;
}

export class SnowflakeGenerator {
  private readonly datacenterId: bigint;
  private readonly workerId: bigint;
  private lastTimestamp = -1n;
  private sequence = 0n;

  constructor(datacenterId = 1, workerId = 1) {
    const dc = BigInt(datacenterId);
    const wk = BigInt(workerId);
    if (dc < 0n || dc > MAX_DATACENTER_ID) {
      throw new RangeError(`datacenterId must be between 0 and ${MAX_DATACENTER_ID}`);
    }
    if (wk < 0n || wk > MAX_WORKER_ID) {
      throw new RangeError(`workerId must be between 0 and ${MAX_WORKER_ID}`);
    }
    this.datacenterId = dc;
    this.workerId = wk;
  }

  nextId(nowMs: number = Date.now()): string {
    let ts = BigInt(Math.floor(nowMs));
    if (ts < this.lastTimestamp) {
      // Clock rollback guard: clamp to last known monotonic millisecond
      ts = this.lastTimestamp;
    }

    if (ts === this.lastTimestamp) {
      this.sequence = (this.sequence + 1n) & SEQUENCE_MASK;
      if (this.sequence === 0n) {
        ts = this.lastTimestamp + 1n;
      }
    } else {
      this.sequence = 0n;
    }

    this.lastTimestamp = ts;
    const elapsed = ts - AEGIS_EPOCH;
    const id =
      (elapsed << TIMESTAMP_SHIFT) |
      (this.datacenterId << DATACENTER_SHIFT) |
      (this.workerId << WORKER_SHIFT) |
      this.sequence;

    return id.toString();
  }

  static decode(snowflakeId: string): DecodedSnowflake {
    const id = BigInt(snowflakeId);
    const elapsed = id >> TIMESTAMP_SHIFT;
    const timestampMs = Number(elapsed + AEGIS_EPOCH);
    const datacenterId = Number((id >> DATACENTER_SHIFT) & MAX_DATACENTER_ID);
    const workerId = Number((id >> WORKER_SHIFT) & MAX_WORKER_ID);
    const sequence = Number(id & SEQUENCE_MASK);
    return {
      id: snowflakeId,
      timestampMs,
      isoTime: new Date(timestampMs).toISOString(),
      datacenterId,
      workerId,
      sequence,
    };
  }
}
