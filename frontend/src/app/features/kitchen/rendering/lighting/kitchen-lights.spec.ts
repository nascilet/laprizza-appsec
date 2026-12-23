import { describe, it, expect } from 'vitest';
import {
  AmbientLight,
  BoxGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PointLight,
  Scene,
  SpotLight,
  Vector3,
} from 'three';

import { EXTERIOR_PRESETS, KitchenLights, type KitchenLightingLayout } from './kitchen-lights';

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

describe('KitchenLights', () => {
  describe('buildLights()', () => {
    it('should create window directional, window ambient fill, ambient, hemisphere, bounce and 9 ceiling spotlights', () => {
      const scene = new Scene();

      const lights = new KitchenLights(scene, createConfigWithWindows());

      expect(lights.windowLight).toBeInstanceOf(DirectionalLight);
      expect(lights.windowAmbientLights).toHaveLength(2);
      expect(lights.ambientLight).toBeInstanceOf(AmbientLight);
      expect(lights.hemisphereLight).toBeInstanceOf(HemisphereLight);
      expect(lights.ceilingBounceLight).toBeInstanceOf(HemisphereLight);
      expect(lights.ceilingSpotLights).toHaveLength(9);

      expect(scene.children).toContain(lights.windowLight);
      expect(scene.children).toContain(lights.windowLight.target);
      expect(scene.children).toContain(lights.ambientLight);
      expect(scene.children).toContain(lights.hemisphereLight);
      expect(scene.children).toContain(lights.ceilingBounceLight);

      for (const fill of lights.windowAmbientLights) {
        expect(fill).toBeInstanceOf(SpotLight);
        expect(scene.children).toContain(fill);
        expect(scene.children).toContain(fill.target);
      }

      for (const spot of lights.ceilingSpotLights) {
        expect(spot).toBeInstanceOf(SpotLight);
        expect(scene.children).toContain(spot);
        expect(scene.children).toContain(spot.target);
      }
    });

    it('should configure initial Day preset values for exterior and interior lights', () => {
      const scene = new Scene();

      const lights = new KitchenLights(scene, createConfigWithWindows());

      expect(lights.windowLight.name).toBe('window-directional-light');
      expect(lights.windowLight.intensity).toBeCloseTo(EXTERIOR_PRESETS.Day.windowIntensity);
      expect(lights.ambientLight.name).toBe('ambient-light');
      expect(lights.ambientLight.intensity).toBeCloseTo(EXTERIOR_PRESETS.Day.ambientIntensity);

      for (const spot of lights.ceilingSpotLights) {
        expect(spot.intensity).toBe(24);
        expect(spot.angle).toBeCloseTo(Math.PI / 3.4);
        expect(spot.penumbra).toBeCloseTo(0.55);
      }
    });

    it('should prioritize the 3 exterior shadow maps when both exterior light and ceiling spotlights are enabled', () => {
      const scene = new Scene();

      const lights = new KitchenLights(scene, createConfigWithWindows());

      expect(lights.windowLight.castShadow).toBe(true);
      expect(lights.windowLight.shadow.mapSize.width).toBe(2048);
      for (const fill of lights.windowAmbientLights) {
        expect(fill.castShadow).toBe(true);
      }

      for (const spot of lights.ceilingSpotLights) {
        expect(spot.visible).toBe(true);
        expect(spot.castShadow).toBe(false);
        expect(spot.shadow.mapSize.width).toBe(1024);
      }
    });

    it('should activate all 9 ceiling spotlight shadow maps when exterior ambient light is turned off', () => {
      const scene = new Scene();
      const lights = new KitchenLights(scene, createConfigWithWindows());

      lights.setAmbientAndSunEnabled(false);

      expect(lights.windowLight.castShadow).toBe(false);
      for (const fill of lights.windowAmbientLights) {
        expect(fill.castShadow).toBe(false);
      }
      for (const spot of lights.ceilingSpotLights) {
        expect(spot.visible).toBe(true);
        expect(spot.castShadow).toBe(true);
      }

      lights.setAmbientAndSunEnabled(true);

      expect(lights.windowLight.castShadow).toBe(true);
      for (const spot of lights.ceilingSpotLights) {
        expect(spot.visible).toBe(true);
        expect(spot.castShadow).toBe(false);
      }
    });

    it('should scale ceiling LED diffuser emissive brightness and color with spotlight intensity', () => {
      const scene = new Scene();
      const lights = new KitchenLights(scene, createConfigWithWindows());

      const ceilingGroup = new Group();
      ceilingGroup.name = 'ceiling-lights';
      const diffuserMat = new MeshStandardMaterial({
        color: 0xfffaf0,
        emissive: 0xfff3dc,
        emissiveIntensity: 2.4,
      });
      ceilingGroup.add(new Mesh(new BoxGeometry(1, 1, 1), diffuserMat));
      scene.add(ceilingGroup);

      lights.setSpotLightsIntensity(0);

      expect(diffuserMat.emissiveIntensity).toBe(0);
      expect(diffuserMat.color.getHexString()).toBe('55585c');

      lights.setSpotLightsColor('#00ffaa');
      lights.setSpotLightsIntensity(12);

      expect(diffuserMat.emissiveIntensity).toBeCloseTo(1.2);
      expect(diffuserMat.emissive.getHexString()).toBe('00ffaa');

      lights.setSpotLightsIntensity(24);

      expect(diffuserMat.emissiveIntensity).toBeCloseTo(2.4);
      expect(diffuserMat.color.getHexString()).toBe('00ffaa');
    });

    it('should scale upper-wall bounce lighting with ceiling spotlight parameters and disable it when turned off', () => {
      const scene = new Scene();
      const lights = new KitchenLights(scene, createConfigWithWindows());

      lights.setSpotLightsColor('#ffd9a0');
      lights.setSpotLightsIntensity(40);
      lights.setSpotLightsAngle(1.15);

      expect(lights.ceilingBounceLight.visible).toBe(true);
      expect(lights.ceilingBounceLight.intensity).toBeGreaterThan(0.8);
      expect(lights.ceilingBounceLight.color.getHexString()).toBe('ffd9a0');

      lights.setSpotLightsEnabled(false);

      expect(lights.ceilingBounceLight.visible).toBe(false);
      expect(lights.ceilingBounceLight.intensity).toBe(0);
    });

    it('should clamp spotlight cutoff angle to preserve shadow quality at wide angles', () => {
      const scene = new Scene();
      const lights = new KitchenLights(scene, createConfigWithWindows());

      lights.setSpotLightsAngle(Math.PI / 2);

      for (const spot of lights.ceilingSpotLights) {
        expect(spot.angle).toBeLessThanOrEqual(1.15);
      }
    });

    it('should turn off window lights and leave only a subtle residual blackout glow when all lights are disabled', () => {
      const scene = new Scene();
      const lights = new KitchenLights(scene, createConfigWithWindows());

      lights.setAmbientAndSunEnabled(false);
      lights.setSpotLightsEnabled(false);
      lights.hemisphereLight.visible = false;
      lights.syncEmissiveState();

      expect(lights.windowLight.visible).toBe(false);
      expect(lights.windowAmbientLights[0].visible).toBe(false);
      expect(lights.ceilingBounceLight.visible).toBe(false);
      expect(lights.ambientLight.intensity).toBeCloseTo(0.03);
      expect(scene.environmentIntensity).toBeCloseTo(0.015);
    });

    it('should disable exterior window lights and delegate shadows to ceiling spotlights when no windows are configured', () => {
      const scene = new Scene();

      const lights = new KitchenLights(scene);

      expect(lights.windowAmbientLights).toHaveLength(0);
      expect(lights.windowLight.visible).toBe(false);
      expect(lights.windowLight.intensity).toBe(0);
      expect(lights.windowLight.castShadow).toBe(false);
      expect(lights.ambientLight.intensity).toBeCloseTo(0.03);

      for (const spot of lights.ceilingSpotLights) {
        expect(spot.castShadow).toBe(true);
      }
    });
  });
  describe('window view', () => {
    it('should tell the window view of every change of the window light', () => {
      const lights = new KitchenLights(new Scene(), createConfigWithWindows());
      const views: Array<{ mode: string; color: string; brightness: number }> = [];
      lights.onExteriorViewChange(view => views.push(view));

      lights.applyExteriorPreset('Night');
      lights.setAmbientAndSunColor('#ff0000');
      lights.setAmbientAndSunIntensity(EXTERIOR_PRESETS.Night.windowIntensity / 2);
      lights.setAmbientAndSunEnabled(false);

      expect(views.map(view => view.mode)).toEqual(['Day', 'Night', 'Night', 'Night', 'Night']);
      expect(views[2].color).toBe('#ff0000');
      expect(views[3].brightness).toBeCloseTo(0.5);
      expect(views[4].brightness).toBe(0);
    });
  });

  describe('night, ovens and window shadow', () => {
    it('should give the shadows to the ceiling lights at night and back to the window by day', () => {
      const lights = new KitchenLights(new Scene(), createConfigWithWindows());

      lights.applyExteriorPreset('Night');

      expect(lights.windowLight.visible).toBe(true);
      expect(lights.windowLight.castShadow).toBe(false);
      for (const fill of lights.windowAmbientLights) {
        expect(fill.castShadow).toBe(false);
      }
      for (const spot of lights.ceilingSpotLights) {
        expect(spot.castShadow).toBe(true);
      }

      lights.applyExteriorPreset('Day');

      expect(lights.windowLight.castShadow).toBe(true);
      for (const spot of lights.ceilingSpotLights) {
        expect(spot.castShadow).toBe(false);
      }
    });

    it('should keep the window shadows at night when the ceiling lights are off', () => {
      const lights = new KitchenLights(new Scene(), createConfigWithWindows());

      lights.applyExteriorPreset('Night');
      lights.setSpotLightsEnabled(false);

      expect(lights.windowLight.castShadow).toBe(true);
    });

    it('should count every oven fire light before blacking out the kitchen', () => {
      const scene = new Scene();
      const lights = new KitchenLights(scene, createConfigWithWindows());
      const first = new PointLight(0xff8a3c, 7);
      const second = new PointLight(0xff8a3c, 7);
      lights.addOvenFireLight(first);
      lights.addOvenFireLight(second);

      lights.setAmbientAndSunEnabled(false);
      lights.setSpotLightsEnabled(false);
      lights.hemisphereLight.visible = false;
      first.visible = false;
      lights.syncEmissiveState();

      expect(scene.environmentIntensity).not.toBeCloseTo(0.015);

      second.visible = false;
      lights.syncEmissiveState();

      expect(scene.environmentIntensity).toBeCloseTo(0.015);
    });

    it('should fit the window shadow camera around every corner of the room, for any sun angle', () => {
      const config = createConfigWithWindows();
      const lights = new KitchenLights(new Scene(), config);
      const { width, depth, height } = config.dimensions;

      for (const [elevation, azimuth] of [[5, -45], [18, -8], [45, 45]]) {
        lights.setWindowLightAngles(elevation, azimuth);
        const camera = lights.windowLight.shadow.camera;
        camera.updateMatrixWorld(true);
        for (const x of [-width / 2, width / 2]) {
          for (const y of [-depth / 2, depth / 2]) {
            for (const z of [0, height]) {
              const corner = new Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse);
              expect(corner.x).toBeGreaterThan(camera.left);
              expect(corner.x).toBeLessThan(camera.right);
              expect(corner.y).toBeGreaterThan(camera.bottom);
              expect(corner.y).toBeLessThan(camera.top);
              expect(-corner.z).toBeGreaterThan(camera.near);
              expect(-corner.z).toBeLessThan(camera.far);
            }
          }
        }
      }
    });
  });
});
