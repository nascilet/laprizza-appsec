// WEB11 (ADR-0036): the one clock of a plan playback. The plan offset is
// startOffset + elapsed real time x speed. Pausing, seeking and changing the
// speed only change how the clock reads; nothing here touches the plan.
export const PLAYBACK_SPEEDS = [1, 2, 5, 10, 30, 60] as const;

export class PlaybackClock {
  private anchorOffsetS: number;
  private anchorMs: number | null = null;
  private currentSpeed = 1;

  constructor(
    private readonly fromOffsetS: number,
    private readonly toOffsetS: number
  ) {
    if (!(toOffsetS >= fromOffsetS)) {
      throw new Error('The playback interval is empty.');
    }

    this.anchorOffsetS = fromOffsetS;
  }

  get playing(): boolean {
    return this.anchorMs !== null;
  }

  get speed(): number {
    return this.currentSpeed;
  }

  get bounds(): { fromOffsetS: number; toOffsetS: number } {
    return { fromOffsetS: this.fromOffsetS, toOffsetS: this.toOffsetS };
  }

  offsetAt(nowMs: number): number {
    if (this.anchorMs === null) {
      return this.anchorOffsetS;
    }

    const offset = this.anchorOffsetS + ((nowMs - this.anchorMs) / 1000) * this.currentSpeed;
    return Math.min(this.toOffsetS, Math.max(this.fromOffsetS, offset));
  }

  finished(nowMs: number): boolean {
    return this.offsetAt(nowMs) >= this.toOffsetS;
  }

  play(nowMs: number): void {
    if (this.anchorMs !== null) return;

    if (this.anchorOffsetS >= this.toOffsetS) {
      this.anchorOffsetS = this.fromOffsetS;
    }

    this.anchorMs = nowMs;
  }

  pause(nowMs: number): void {
    this.anchorOffsetS = this.offsetAt(nowMs);
    this.anchorMs = null;
  }

  seek(offsetS: number, nowMs: number): void {
    this.anchorOffsetS = Math.min(this.toOffsetS, Math.max(this.fromOffsetS, offsetS));
    if (this.anchorMs !== null) this.anchorMs = nowMs;
  }

  setSpeed(speed: number, nowMs: number): void {
    if (!Number.isFinite(speed) || speed <= 0) {
      throw new Error('The playback speed must be a positive number.');
    }

    this.anchorOffsetS = this.offsetAt(nowMs);
    if (this.anchorMs !== null) this.anchorMs = nowMs;
    this.currentSpeed = speed;
  }
}
