import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { PointLight, Scene } from 'three';
import type { GUI } from 'three/examples/jsm/libs/lil-gui.module.min.js';

import { EXTERIOR_PRESETS, KitchenLights, type KitchenLightingLayout } from './kitchen-lights';
import { KitchenGui } from './kitchen-gui';

function createConfigWithWindows(): KitchenLightingLayout {
  return {
    dimensions: { width: 12, depth: 8, height: 3 },
    environment: {
      walls: {
        front: {
          finish: 'brick',
          openings: [
            {
              id: 'kitchen-window-1',
              type: 'window',
              offset: -2.64,
              width: 1.65,
              height: 1.35,
              sillZ: 1.05,
            },
            {
              id: 'kitchen-window-2',
              type: 'window',
              offset: 2.88,
              width: 1.65,
              height: 1.35,
              sillZ: 1.05,
            },
          ],
        },
      },
    }
  };
}

describe('KitchenGui', () => {
  let container: HTMLDivElement;
  let scene: Scene;
  let lights: KitchenLights;
  let kitchenGui: KitchenGui | null = null;

  beforeEach(() => {
    document.body.innerHTML = '';
    container = document.createElement('div');
    document.body.appendChild(container);

    scene = new Scene();
    lights = new KitchenLights(scene, createConfigWithWindows());
  });

  afterEach(() => {
    kitchenGui?.destroy();
    kitchenGui = null;
  });

  describe('setupGUI()', () => {
    it('should create one folder per light source inside the container', () => {
      kitchenGui = new KitchenGui(lights, container);
      const gui = (kitchenGui as unknown as { gui: GUI }).gui;

      expect(container.querySelector('.lil-gui')).not.toBeNull();
      expect(gui.folders).toHaveLength(3);
      expect(gui.folders.map((folder) => folder._title)).toEqual([
        'Ambient Light',
        'Spotlight',
        'Hemisphere Light',
      ]);
    });

    it('should update ambient light preset, color, intensity and angles and disable all controls when toggled off', () => {
      kitchenGui = new KitchenGui(lights, container);
      const gui = (kitchenGui as unknown as { gui: GUI }).gui;
      const [modeCtrl, colorCtrl, intensityCtrl, elevationCtrl, azimuthCtrl, enabledCtrl] =
        gui.folders[0].controllers;

      modeCtrl.setValue('Night');

      expect(lights.exteriorMode).toBe('Night');
      expect(lights.windowLight.intensity).toBeCloseTo(EXTERIOR_PRESETS.Night.windowIntensity);
      expect('#' + lights.windowLight.color.getHexString()).toBe(
        EXTERIOR_PRESETS.Night.windowColor,
      );

      colorCtrl.setValue('#ffaa44');
      intensityCtrl.setValue(2.5);
      elevationCtrl.setValue(12);
      azimuthCtrl.setValue(15);

      expect(lights.windowLight.color.getHexString()).toBe('ffaa44');
      expect(lights.windowAmbientLights[0].color.getHexString()).toBe('ffaa44');
      expect(lights.ambientLight.color.getHexString()).toBe('ffaa44');
      expect(lights.windowLight.intensity).toBeCloseTo(2.5);
      expect(lights.sunElevationDeg).toBe(12);
      expect(lights.sunAzimuthDeg).toBe(15);
      expect(modeCtrl._disabled).toBe(false);
      expect(colorCtrl._disabled).toBe(false);
      expect(intensityCtrl._disabled).toBe(false);
      expect(elevationCtrl._disabled).toBe(false);
      expect(azimuthCtrl._disabled).toBe(false);

      enabledCtrl.setValue(false);

      expect(lights.windowLight.visible).toBe(false);
      expect(lights.windowAmbientLights[0].visible).toBe(false);
      expect(modeCtrl._disabled).toBe(true);
      expect(colorCtrl._disabled).toBe(true);
      expect(intensityCtrl._disabled).toBe(true);
      expect(elevationCtrl._disabled).toBe(true);
      expect(azimuthCtrl._disabled).toBe(true);
    });

    it('should update all 9 ceiling spotlights and disable controls when toggled off', () => {
      kitchenGui = new KitchenGui(lights, container);
      const gui = (kitchenGui as unknown as { gui: GUI }).gui;
      const [colorCtrl, intensityCtrl, angleCtrl, penumbraCtrl, enabledCtrl] =
        gui.folders[1].controllers;

      colorCtrl.setValue('#00ffaa');
      intensityCtrl.setValue(24);
      angleCtrl.setValue(0.6);
      penumbraCtrl.setValue(0.8);

      for (const spot of lights.ceilingSpotLights) {
        expect(spot.color.getHexString()).toBe('00ffaa');
        expect(spot.intensity).toBe(24);
        expect(spot.angle).toBeCloseTo(0.6);
        expect(spot.penumbra).toBeCloseTo(0.8);
      }

      enabledCtrl.setValue(false);

      for (const spot of lights.ceilingSpotLights) {
        expect(spot.visible).toBe(false);
      }
      expect(colorCtrl._disabled).toBe(true);
      expect(intensityCtrl._disabled).toBe(true);
      expect(angleCtrl._disabled).toBe(true);
      expect(penumbraCtrl._disabled).toBe(true);
    });

    it('should register one fire light folder per oven, each controlling its own light', () => {
      kitchenGui = new KitchenGui(lights, container);
      const gui = (kitchenGui as unknown as { gui: GUI }).gui;
      const first = new PointLight(0xff5500, 7);
      const second = new PointLight(0xff5500, 7);

      kitchenGui.addOvenFireLight(first, 1);
      kitchenGui.addOvenFireLight(second, 2);
      kitchenGui.addOvenFireLight(second, 2);

      expect(gui.folders).toHaveLength(5);
      expect(gui.folders[3]._title).toBe('Oven Fire Light 1');
      expect(gui.folders[4]._title).toBe('Oven Fire Light 2');
      expect(lights.ovenFireLights).toEqual([first, second]);

      const secondIntensity = gui.folders[4].controllers.find(c => c.property === 'intensity')!;
      secondIntensity.setValue(30);
      const secondEnabled = gui.folders[4].controllers.find(c => c.property === 'enabled')!;
      secondEnabled.setValue(false);

      expect(second.intensity).toBe(30);
      expect(second.visible).toBe(false);
      expect(first.intensity).toBe(7);
      expect(first.visible).toBe(true);
    });
  });

  describe('setLabels() & destroy()', () => {
    it('should update folder and controller labels dynamically', () => {
      kitchenGui = new KitchenGui(lights, container);

      kitchenGui.setLabels({
        title: 'Controlo de Iluminação',
        weatherMode: 'Time / Weather',
        sunElevation: 'Sun / Moon Angle',
        sunAzimuth: 'Horizontal Angle',
        ambientFolder: 'Luz Ambiente',
        spotFolder: 'Foco de Luz',
        hemisphereFolder: 'Luz Hemisférica',
        enabled: 'Ligar / Desligar',
        color: 'Cor',
        intensity: 'Intensidade',
        angle: 'Ângulo de Corte',
        penumbra: 'Penumbra',
      });

      expect(container.textContent).toContain('Controlo de Iluminação');
      expect(container.textContent).toContain('Luz Ambiente');
      expect(container.textContent).toContain('Foco de Luz');
      expect(container.textContent).toContain('Luz Hemisférica');
      expect(container.textContent).toContain('Ângulo de Corte');
    });

    it('should move the panel into a dock beside the view, laid out by it and no longer draggable', () => {
      kitchenGui = new KitchenGui(lights, container);
      const dock = document.createElement('aside');
      document.body.appendChild(dock);

      kitchenGui.dockIn(dock);

      const panel = dock.querySelector<HTMLElement>('.lil-gui');
      expect(panel).not.toBeNull();
      expect(container.querySelector('.lil-gui')).toBeNull();
      expect(panel!.style.position).toBe('');
      expect(panel!.querySelector<HTMLElement>(':scope > .title')!.style.cursor).toBe('');
    });

    it('should remove the GUI element from the DOM when destroyed', () => {
      kitchenGui = new KitchenGui(lights, container);

      kitchenGui.destroy();
      kitchenGui = null;

      expect(container.querySelector('.lil-gui')).toBeNull();
    });
  });
});
