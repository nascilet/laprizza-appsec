import { InjectionToken, isDevMode } from '@angular/core';

import type { KitchenSceneFactory as SceneFactory } from '../../application/kitchen-visualization.ports';
import { KitchenScene } from './kitchen-scene';

export type KitchenSceneFactory = SceneFactory<HTMLCanvasElement>;

export const KITCHEN_SCENE_FACTORY =
  new InjectionToken<KitchenSceneFactory>(
    'KITCHEN_SCENE_FACTORY',
    {
      providedIn: 'root',

      factory: () => (canvas, config) =>
        new KitchenScene(canvas, config, { checkShaderErrors: isDevMode() })
    }
  );
