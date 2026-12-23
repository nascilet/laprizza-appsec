import { catchError, defer, forkJoin, from, map, Observable, of, switchMap, take } from 'rxjs';

import { incompatiblePlans } from '../domain/plan-compatibility';
import type { KitchenConfiguration } from '../models/kitchen-config.model';
import type {
  ActivePlanSource,
  KitchenLayoutSource,
  KitchenLayoutVersion,
  KitchenSceneFactory,
  KitchenSceneHandle,
} from './kitchen-visualization.ports';

export type KitchenOpening =
  | { kind: 'empty' | 'ready' }
  | { kind: 'incompatiblePlan'; planIds: string[] }
  | { kind: 'loadError' | 'error' | 'assetsError'; error: unknown };

export class OpenKitchenVisualization<Surface> {
  constructor(
    private readonly layouts: KitchenLayoutSource,
    private readonly plans: ActivePlanSource,
    private readonly createScene: KitchenSceneFactory<Surface>,
  ) {}

  execute(surface: Surface, attach: (scene: KitchenSceneHandle) => void): Observable<KitchenOpening> {
    return defer(() => forkJoin({
      kitchen: this.layouts.loadActive().pipe(take(1)),
      plans: this.plans.loadActive().pipe(take(1)),
    })).pipe(
      switchMap(({ kitchen, plans }) => {
        if (!kitchen) {
          return of({ kind: 'empty' } as const);
        }

        if (plans.length === 0) {
          return of({ kind: 'layout', layout: kitchen.layout } as const);
        }

        const blocked = incompatiblePlans(plans, kitchen);

        if (blocked.length > 0) {
          return of({ kind: 'incompatiblePlan', planIds: blocked } as const);
        }

        return this.layouts.loadRevision(kitchen.code, kitchen.revision).pipe(
          take(1),
          map((version: KitchenLayoutVersion | null) => version
            ? { kind: 'layout', layout: version.layout } as const
            : { kind: 'incompatiblePlan', planIds: plans.map(plan => plan.planId) } as const),
        );
      }),
      catchError(error => of({ kind: 'loadError', error } as const)),
      switchMap(result => result.kind === 'layout'
        ? this.start(surface, result.layout, attach)
        : of(result)),
    );
  }

  private start(
    surface: Surface,
    layout: KitchenConfiguration,
    attach: (scene: KitchenSceneHandle) => void,
  ): Observable<KitchenOpening> {
    const ready = { kind: 'ready' } as const;

    try {
      const scene = this.createScene(surface, layout);
      attach(scene);
      const assets = scene.start();

      return assets ? from(assets).pipe(
        map(() => ready),
        catchError(error => of({ kind: 'assetsError', error } as const)),
      ) : of(ready);
    } catch (error) {
      return of({ kind: 'error', error });
    }
  }
}
