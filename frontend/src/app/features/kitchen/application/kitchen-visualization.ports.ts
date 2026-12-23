import type { Observable } from 'rxjs';

import type { ActivePlanReference, KitchenRevisionReference } from '../models/active-plan.model';
import type { KitchenConfiguration } from '../models/kitchen-config.model';
import type { PendingPizza } from '../models/pending-pizza.model';
import type { PizzaHover } from '../models/pizza-hover-info.model';
import type { KitchenSchedule } from '../domain/kitchen-schedule';
import type { PlaybackFrame } from '../domain/plan-playback';
import type { SceneCapabilities } from '../domain/plan-contract.validator';

export interface KitchenLayoutVersion extends KitchenRevisionReference {
  layout: KitchenConfiguration;
}

export interface KitchenLayoutSource {
  loadActive(): Observable<KitchenLayoutVersion | null>;
  loadRevision(code: string, revision: number): Observable<KitchenLayoutVersion | null>;
}

export interface ActivePlanSource {
  loadActive(): Observable<ActivePlanReference[]>;
}

export interface PendingPizzaSource {
  loadPending(): Observable<PendingPizza[]>;
}

export interface KitchenLightingLabels {
  title: string;
  weatherMode?: string;
  sunElevation?: string;
  sunAzimuth?: string;
  ambientFolder: string;
  spotFolder: string;
  hemisphereFolder?: string;
  ovenFireFolder?: string;
  enabled: string;
  color: string;
  intensity: string;
  angle: string;
  penumbra: string;
}

// VIS08: what the scene draws at every frame (the shared simulation clock).
export interface PlaybackSource {
  readonly schedule: KitchenSchedule | null;
  frame(): PlaybackFrame | null;
}

export interface KitchenSceneHandle {
  start(): Promise<void> | void;
  resize(width: number, height: number): void;
  setLightingLabels?(labels: KitchenLightingLabels): void;
  // VIS11: told of the pizza under the cursor (null when there is none).
  onPizzaHover?(listener: (hover: PizzaHover | null) => void): void;
  // Shows the lighting controls in `host`, outside the 3D view.
  mountLightingControls?(host: HTMLElement): void;
  // VIS08: animate the assembly line from this playback.
  attachPlayback?(playback: PlaybackSource): void;
  // VIS08: ovens, slots and stations the loaded kitchen can show.
  capabilities?(): SceneCapabilities | null;
  dispose(): void;
}

export type KitchenSceneFactory<Surface> = (
  surface: Surface,
  layout: KitchenConfiguration,
) => KitchenSceneHandle;
