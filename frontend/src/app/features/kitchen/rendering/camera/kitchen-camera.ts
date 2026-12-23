import { MOUSE, PerspectiveCamera, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import type { KitchenDimensions } from '../../models/kitchen-config.model';

export const KITCHEN_CAMERA_LIMITS = {
  minDistance: 1.4,
  maxDistance: 9,

  minPolarAngle: 0.12,
  maxPolarAngle: Math.PI / 2.08,

  wallMargin: 0.45,
  floorClearance: 0.45,
  ceilingClearance: 0.35,
  targetCeilingGap: 0.6,
} as const;

export const KITCHEN_CAMERA_SPEED = {
  dampingFactor: 0.18,
  rotateSpeed: 0.55,
  zoomSpeed: 0.9,
  panSpeed: 0.8,
} as const;

const clampedTarget = new Vector3();
const correction = new Vector3();

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}


export function createKitchenCameraControls(
  camera: PerspectiveCamera,
  domElement: HTMLElement,
  dimensions: KitchenDimensions,
): OrbitControls {
  camera.up.set(0, 0, 1);

  camera.position.set(
    -dimensions.width * 0.35,
    -dimensions.depth * 0.425,
    dimensions.height - 0.55,
  );

  const controls = new OrbitControls(camera, domElement);

  controls.target.set(0, 0, 0);
  camera.lookAt(controls.target);

  controls.enableDamping = true;
  controls.dampingFactor = KITCHEN_CAMERA_SPEED.dampingFactor;
  controls.rotateSpeed = KITCHEN_CAMERA_SPEED.rotateSpeed;
  controls.zoomSpeed = KITCHEN_CAMERA_SPEED.zoomSpeed;
  controls.panSpeed = KITCHEN_CAMERA_SPEED.panSpeed;

  controls.enablePan = true;
  controls.enableRotate = true;
  controls.enableZoom = true;
  controls.screenSpacePanning = true;

  controls.zoomToCursor = false;

  controls.mouseButtons = {
    LEFT: MOUSE.PAN,
    MIDDLE: MOUSE.DOLLY,
    RIGHT: MOUSE.ROTATE,
  };

  controls.minDistance = KITCHEN_CAMERA_LIMITS.minDistance;
  controls.maxDistance = KITCHEN_CAMERA_LIMITS.maxDistance;
  controls.minPolarAngle = KITCHEN_CAMERA_LIMITS.minPolarAngle;
  controls.maxPolarAngle = KITCHEN_CAMERA_LIMITS.maxPolarAngle;

  controls.update();

  return controls;
}


export function keepCameraInsideKitchen(
  camera: PerspectiveCamera,
  target: Vector3,
  dimensions: KitchenDimensions,
): void {
  const { width, depth, height } = dimensions;
  const limits = KITCHEN_CAMERA_LIMITS;

  const minX = -width / 2 + limits.wallMargin;
  const maxX = width / 2 - limits.wallMargin;
  const minY = -depth / 2 + limits.wallMargin;
  const maxY = depth / 2 - limits.wallMargin;
  const ceilingZ = height - limits.ceilingClearance;

  clampedTarget.set(
    clamp(target.x, minX, maxX),
    clamp(target.y, minY, maxY),
    clamp(target.z, 0, ceilingZ - limits.targetCeilingGap),
  );
  correction.subVectors(clampedTarget, target);
  target.copy(clampedTarget);
  camera.position.add(correction);

  camera.position.set(
    clamp(camera.position.x, minX, maxX),
    clamp(camera.position.y, minY, maxY),
    clamp(camera.position.z, limits.floorClearance, ceilingZ),
  );
}
