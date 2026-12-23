import { afterEach, describe, expect, it } from 'vitest';
import { MOUSE, PerspectiveCamera, Vector3 } from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import type { KitchenDimensions } from '../../models/kitchen-config.model';
import {
  KITCHEN_CAMERA_LIMITS,
  createKitchenCameraControls,
  keepCameraInsideKitchen,
} from './kitchen-camera';

const DIMENSIONS: KitchenDimensions = { width: 12, depth: 8, height: 3 };

describe('VIS07 - Kitchen camera controls', () => {
  let controls: OrbitControls | undefined;

  function setup(): { camera: PerspectiveCamera; controls: OrbitControls } {
    const camera = new PerspectiveCamera(58, 1, 0.1, 100);
    const canvas = document.createElement('canvas');
    controls = createKitchenCameraControls(camera, canvas, DIMENSIONS);
    return { camera, controls };
  }

  afterEach(() => {
    controls?.dispose();
    controls = undefined;
  });

  it('starts with the target at the centre of the kitchen floor', () => {
    const { controls } = setup();

    expect(controls.target.equals(new Vector3(0, 0, 0))).toBe(true);
  });

  it('uses a perspective camera with Z as the up axis', () => {
    const { camera } = setup();

    expect(camera.isPerspectiveCamera).toBe(true);
    expect(camera.up.equals(new Vector3(0, 0, 1))).toBe(true);
  });

  it('maps left drag to pan, right drag to orbit and keeps the wheel as dolly', () => {
    const { controls } = setup();

    expect(controls.mouseButtons.LEFT).toBe(MOUSE.PAN);
    expect(controls.mouseButtons.RIGHT).toBe(MOUSE.ROTATE);
    expect(controls.enablePan).toBe(true);
    expect(controls.enableRotate).toBe(true);
    expect(controls.enableZoom).toBe(true);
    expect(controls.zoomToCursor).toBe(false);
  });

  it('enables damping for smooth movement', () => {
    const { controls } = setup();

    expect(controls.enableDamping).toBe(true);
    expect(controls.dampingFactor).toBeGreaterThan(0);
    expect(controls.dampingFactor).toBeLessThan(1);
  });

  it('limits the dolly distance', () => {
    const { camera, controls } = setup();

    camera.position.set(50, 50, 50);
    controls.update();
    expect(camera.position.distanceTo(controls.target)).toBeLessThanOrEqual(
      KITCHEN_CAMERA_LIMITS.maxDistance + 1e-6,
    );

    camera.position.set(0.1, 0.1, 0.1);
    controls.update();
    expect(camera.position.distanceTo(controls.target)).toBeGreaterThanOrEqual(
      KITCHEN_CAMERA_LIMITS.minDistance - 1e-6,
    );
  });

  it('limits the orbit so the camera stays above the target plane', () => {
    const { camera, controls } = setup();

    camera.position.set(2, 2, -3);
    controls.update();

    expect(camera.position.z).toBeGreaterThan(controls.target.z);
  });

  it('stops panning at the walls without rotating the view', () => {
    const camera = new PerspectiveCamera();
    const target = new Vector3(10, 0, 1);
    camera.position.set(8, -2, 2);
    const offsetBefore = camera.position.clone().sub(target);

    keepCameraInsideKitchen(camera, target, DIMENSIONS);

    expect(target.x).toBeCloseTo(DIMENSIONS.width / 2 - KITCHEN_CAMERA_LIMITS.wallMargin);
    expect(camera.position.clone().sub(target).equals(offsetBefore)).toBe(true);
  });

  it('keeps the camera inside walls, floor and ceiling', () => {
    const camera = new PerspectiveCamera();
    const target = new Vector3(0, 0, 1);
    camera.position.set(20, -20, 10);

    keepCameraInsideKitchen(camera, target, DIMENSIONS);

    expect(camera.position.x).toBeCloseTo(6 - KITCHEN_CAMERA_LIMITS.wallMargin);
    expect(camera.position.y).toBeCloseTo(-4 + KITCHEN_CAMERA_LIMITS.wallMargin);
    expect(camera.position.z).toBeCloseTo(3 - KITCHEN_CAMERA_LIMITS.ceilingClearance);

    camera.position.set(0, 1, 0.1);
    keepCameraInsideKitchen(camera, target, DIMENSIONS);
    expect(camera.position.z).toBeCloseTo(KITCHEN_CAMERA_LIMITS.floorClearance);
  });
});
