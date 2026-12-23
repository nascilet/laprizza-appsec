// VIS08: the one simulation clock shared by everything the viewer animates.

export const MIN_SPEED = 0.25;
export const MAX_SPEED = 120;

export type WallClock = () => number;

const defaultWallClock: WallClock = () =>
  typeof performance !== 'undefined' ? performance.now() : Date.now();

export class SimulationClock {
  private anchorS: number;
  private anchorWallMs: number;
  private currentSpeed = 1;
  private running = false;
  // The clock stops by itself at this instant (the end of what is played).
  private endS = Infinity;

  constructor(startS = 0, private readonly wall: WallClock = defaultWallClock) {
    this.anchorS = startS;
    this.anchorWallMs = wall();
  }

  get speed(): number {
    return this.currentSpeed;
  }

  get isRunning(): boolean {
    return this.running && this.now() < this.endS;
  }

  // Simulated seconds from the plan origin.
  now(): number {
    const t = this.running ? this.anchorS + ((this.wall() - this.anchorWallMs) / 1000) * this.currentSpeed : this.anchorS;
    return Math.min(t, this.endS);
  }

  // Where the clock stops; it goes on from the current instant if the end
  // moves later (a pizza joins the local queue).
  stopAt(endS: number): void {
    this.rebase();
    this.endS = endS;
  }

  play(): void {
    if (!this.running) {
      this.anchorWallMs = this.wall();
      this.running = true;
    }
  }

  pause(): void {
    if (this.running) {
      this.anchorS = this.now();
      this.running = false;
    }
  }

  // Keeps the current simulated instant: only what follows runs faster or slower.
  setSpeed(speed: number): void {
    if (!Number.isFinite(speed) || speed < MIN_SPEED || speed > MAX_SPEED) {
      throw new RangeError(`The playback speed must be between ${MIN_SPEED} and ${MAX_SPEED}.`);
    }
    this.rebase();
    this.currentSpeed = speed;
  }

  seek(simulatedS: number): void {
    this.anchorS = simulatedS;
    this.anchorWallMs = this.wall();
  }

  private rebase(): void {
    this.anchorS = this.now();
    this.anchorWallMs = this.wall();
  }
}
