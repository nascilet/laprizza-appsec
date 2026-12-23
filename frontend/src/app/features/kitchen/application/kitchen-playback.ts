// VIS08: one playback session of the kitchen viewer — the shared simulation
// clock, the schedule being played (AI plan or labelled standalone
// simulation) and the frame every part of the viewer draws from.

import {
  scheduleEndS,
  scheduleStartS,
  type KitchenSchedule,
} from '../domain/kitchen-schedule';
import { playbackAt, type PlaybackFrame } from '../domain/plan-playback';
import { SimulationClock, type WallClock } from '../domain/simulation-clock';
import {
  initialLocalQueue,
  randomLocalPizza,
  standaloneSchedule,
  DEFAULT_STANDALONE_LABELS,
  type StandaloneLabels,
  type LocalPizzaRequest,
} from './standalone-simulation';

export class KitchenPlayback {
  readonly clock: SimulationClock;
  private current: KitchenSchedule | null = null;
  private localQueue: LocalPizzaRequest[] | null = null;
  private localOvenSlots: number[] = [];
  private localLabels: StandaloneLabels = DEFAULT_STANDALONE_LABELS;
  private localOriginMs = 0;

  constructor(wall?: WallClock, private readonly nowMs: () => number = () => Date.now()) {
    this.clock = new SimulationClock(0, wall);
  }

  get schedule(): KitchenSchedule | null {
    return this.current;
  }

  // Plays an AI plan from its first activity.
  loadPlan(schedule: KitchenSchedule): void {
    if (schedule.mode !== 'AI_PLAN') {
      throw new Error('Only a validated AI plan can be loaded as a plan.');
    }
    this.localQueue = null;
    this.show(schedule);
    this.clock.pause();
    this.clock.seek(scheduleStartS(schedule));
  }

  // The standalone mode, only on an explicit request of the user.
  startStandalone(ovenSlots: number[], labels: StandaloneLabels = DEFAULT_STANDALONE_LABELS): void {
    this.localLabels = labels;
    this.localQueue = initialLocalQueue();
    this.localOvenSlots = ovenSlots;
    this.localOriginMs = this.nowMs();
    this.show(standaloneSchedule(this.localQueue, ovenSlots, this.localOriginMs, labels));
    this.clock.pause();
    this.clock.seek(0);
  }

  // The "p" key: a random pizza joins the local queue now (standalone only).
  addLocalPizza(random?: () => number): boolean {
    if (!this.localQueue) {
      return false;
    }
    const sequence = this.localQueue.length + 1;
    this.localQueue = [...this.localQueue, { pizza: randomLocalPizza(sequence, random), arrivedAtS: this.clock.now() }];
    this.show(standaloneSchedule(this.localQueue, this.localOvenSlots, this.localOriginMs, this.localLabels));
    this.clock.play();
    return true;
  }

  clear(): void {
    this.show(null);
    this.localQueue = null;
    this.clock.pause();
    this.clock.seek(0);
  }

  play(): void {
    if (!this.current) {
      return;
    }
    if (this.clock.now() >= scheduleEndS(this.current)) {
      this.clock.seek(scheduleStartS(this.current));
    }
    this.clock.play();
  }

  pause(): void {
    this.clock.pause();
  }

  restart(): void {
    if (this.current) {
      this.clock.seek(scheduleStartS(this.current));
    }
  }

  setSpeed(speed: number): void {
    this.clock.setSpeed(speed);
  }

  // Jumps to the real present of an AI plan (the kitchen now).
  seekToNow(): void {
    if (this.current) {
      this.clock.seek((this.nowMs() - this.current.originMs) / 1000);
    }
  }

  // The frame at the current simulated instant (the clock stops by itself at
  // the end of the schedule, once nothing is pending or in flight).
  frame(): PlaybackFrame | null {
    return this.current ? playbackAt(this.current, this.clock.now()) : null;
  }

  private show(schedule: KitchenSchedule | null): void {
    this.current = schedule;
    this.clock.stopAt(schedule ? scheduleEndS(schedule) : Infinity);
  }
}
