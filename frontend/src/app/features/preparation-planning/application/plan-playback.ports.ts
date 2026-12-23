import { InjectionToken } from '@angular/core';

import type { KitchenRevision, PlanActivity } from '../models/planning-contract.model';

// WEB11 (ADR-0036): what the kitchen viewer receives at every tick of the
// shared playback clock. The activities are the planner's, unchanged: their
// resources, slots, offsets, durations and dependencies.
export interface PlanPlaybackFrame {
  planId: string;
  // Seconds from the plan origin.
  offsetS: number;
  // Absolute instant of the offset (plan origin + offset), never "now".
  at: string;
  speed: number;
  simulation: boolean;
  kitchenConfiguration: KitchenRevision;
  timingRulesVersion: string;
  dispatchSequence: readonly string[];
  active: readonly PlanActivity[];
}

// Port implemented by the 3D viewer (WEB10) to animate dispensing, conveyor,
// ingredient placement and cooking. The page only pushes frames.
export interface PlanPlaybackSink {
  showPlanFrame(frame: PlanPlaybackFrame): void;
  clearPlan(): void;
}

export const NO_PLAN_PLAYBACK: PlanPlaybackSink = {
  showPlanFrame: () => undefined,
  clearPlan: () => undefined
};

export const PLAN_PLAYBACK_SINK = new InjectionToken<PlanPlaybackSink>('PLAN_PLAYBACK_SINK', {
  providedIn: 'root',
  factory: () => NO_PLAN_PLAYBACK
});
