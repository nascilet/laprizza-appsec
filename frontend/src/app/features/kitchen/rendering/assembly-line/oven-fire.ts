// VIS08: the wood fire burning at the back of each oven.

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Light,
  Object3D,
  Points,
  PointsMaterial,
  SpotLight,
  Vector3,
} from 'three';

import { canvas2d } from '../canvas-2d';
import { noise01 } from '../../../../shared/math/numeric';
import { OvenSmoke } from './oven-smoke';

const PARTICLES = 56;
// Metres (kitchen scale).
const FLAME_HEIGHT = 0.26;
const FIRE_HALF_LENGTH = 0.15;
const FIRE_HALF_DEPTH = 0.06;
const PARTICLE_SIZE = 0.11;
// The light out of each open mouth, against the fire light inside.
const MOUTH_LIGHT_RATIO = 0.7;
// The largest fire: at the highest intensity of the controls (37) the flames
// are this many times their size at the oven's own intensity.
const MAX_FLAME_SCALE = 1.9;
export const MAX_FIRE_INTENSITY = 37;

const YELLOW = [1, 0.86, 0.42];
const ORANGE = [1, 0.42, 0.08];
const RED = [0.55, 0.08, 0.02];

// Deterministic pseudo-random value in [0, 1) for particle i.
const hash = (i: number, salt: number) => noise01(i * 127.1 + salt * 311.7);

function flameTexture(): CanvasTexture | null {
  const context = canvas2d(64);
  if (!context) {
    return null;
  }
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  return new CanvasTexture(context.canvas);
}

// The flames and the smoke of one pile of burning wood.
class FireBed {
  readonly points: Points;
  readonly smoke: OvenSmoke;
  private readonly geometry = new BufferGeometry();
  private readonly positions = new Float32Array(PARTICLES * 3);
  private readonly colours = new Float32Array(PARTICLES * 3);
  // Unit vectors in the anchor's own space for 1 m of kitchen: up, along the
  // fire (the logs), across it.
  private readonly up = new Vector3();
  private readonly along = new Vector3();
  private readonly across = new Vector3();

  constructor(anchor: Object3D, ovenCentre: Vector3, material: PointsMaterial) {
    anchor.updateMatrixWorld(true);
    const origin = anchor.localToWorld(new Vector3());
    const localOf = (worldDirection: Vector3) =>
      anchor.worldToLocal(origin.clone().add(worldDirection)).clone();

    this.up.copy(localOf(new Vector3(0, 0, 1)));
    // Along the oven wall at the fire: perpendicular to the radius of the dome.
    const radial = origin.clone().sub(ovenCentre).setZ(0);
    if (radial.lengthSq() < 1e-6) {
      radial.set(1, 0, 0);
    }
    radial.normalize();
    this.across.copy(localOf(radial));
    this.along.copy(localOf(new Vector3(-radial.y, radial.x, 0)));

    this.geometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new BufferAttribute(this.colours, 3));
    this.points = new Points(this.geometry, material);
    this.points.name = 'oven-fire-flames';
    this.points.frustumCulled = false;
    this.points.castShadow = false;
    this.points.receiveShadow = false;
    anchor.add(this.points);
    this.smoke = new OvenSmoke(anchor, ovenCentre, material.map);
  }

  // scale: the size of the fire; h: heat, 0 (idle) .. 1 (oven full).
  update(timeS: number, scale: number, h: number): void {
    this.points.visible = scale > 0;
    const spread = 0.55 + 0.45 * Math.min(scale, 1.4);
    const height = FLAME_HEIGHT * (0.75 + 0.6 * h) * scale;
    const strength = (0.6 + 0.4 * h) * Math.min(1, 0.35 + 0.65 * scale);

    for (let i = 0; i < PARTICLES; i++) {
      const rate = 0.9 + hash(i, 1) * 0.9;
      const life = (timeS * rate + hash(i, 2)) % 1;
      const narrowing = 1 - life * 0.7;
      const sway = Math.sin(timeS * 4.2 + i * 1.7) * 0.025 * life;
      const a = (hash(i, 3) * 2 - 1) * FIRE_HALF_LENGTH * spread * narrowing + sway;
      const b = (hash(i, 4) * 2 - 1) * FIRE_HALF_DEPTH * spread * narrowing;
      const z = life * height * (0.6 + 0.4 * hash(i, 5));

      const offset = i * 3;
      this.positions[offset] = this.along.x * a + this.across.x * b + this.up.x * z;
      this.positions[offset + 1] = this.along.y * a + this.across.y * b + this.up.y * z;
      this.positions[offset + 2] = this.along.z * a + this.across.z * b + this.up.z * z;

      // Yellow at the base, orange, then dark red as it fades out at the top.
      const fade = Math.sin(Math.PI * Math.min(1, life * 1.15)) * strength;
      const [from, to, u] = life < 0.45 ? [YELLOW, ORANGE, life / 0.45] : [ORANGE, RED, (life - 0.45) / 0.55];
      for (let c = 0; c < 3; c++) {
        this.colours[offset + c] = (from[c] + (to[c] - from[c]) * u) * Math.max(0, fade);
      }
    }
    (this.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute('color') as BufferAttribute).needsUpdate = true;
    this.smoke.update(timeS, scale);
  }

  dispose(): void {
    this.points.removeFromParent();
    this.smoke.dispose();
    this.geometry.dispose();
  }
}

// The fire of one oven: a pile of burning wood at each of its fire nodes,
// one light for them all (with its controls), let out by the mouths.
export class OvenFire {
  readonly beds: FireBed[];
  private readonly material: PointsMaterial;
  private lightBase: number;
  // The intensity the oven model gives its fire: flames of their normal size.
  private readonly referenceBase: number;
  private lastWritten: number | null = null;
  // The fire light leaving by each mouth: soft spots aimed out of the oven.
  readonly mouthLights: SpotLight[] = [];

  // anchors: the fire nodes; ovenCentre: centre of the oven in world
  // coordinates (each fire burns against its wall, so the logs run
  // perpendicular to the radius). mouths: in front of each open mouth, world
  // coordinates.
  constructor(anchors: Object3D[], ovenCentre: Vector3, private readonly light: Light | null, mouths: Vector3[] = []) {
    const map = flameTexture();
    this.material = new PointsMaterial({
      size: PARTICLE_SIZE,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      ...(map ? { map } : {}),
    });
    this.beds = anchors.map(anchor => new FireBed(anchor, ovenCentre, this.material));

    this.lightBase = light?.intensity ?? 0;
    this.referenceBase = this.lightBase > 0 ? this.lightBase : 1;
    if (light && anchors.length > 0) {
      // Out of the mouths from the middle of the fires.
      const fires = anchors.map(anchor => anchor.localToWorld(new Vector3()));
      const middle = fires.reduce((sum, fire) => sum.add(fire), new Vector3()).divideScalar(fires.length);
      for (const mouth of mouths) {
        this.addMouthLight(anchors[0], middle, mouth);
      }
    }
    this.update(0, 0);
  }

  // A spot just inside the mouth, aimed out and a little down: it lights the
  // landing, the floor and what stands in front, and some of the ceiling
  // above the mouth, as an open fire does.
  private addMouthLight(anchor: Object3D, fireWorld: Vector3, mouthWorld: Vector3): void {
    const out = mouthWorld.clone().sub(fireWorld).setZ(0);
    if (out.lengthSq() < 1e-6) {
      return;
    }
    out.normalize();
    const spot = new SpotLight(this.light!.color, 0, 2.3, 0.95, 0.9, 2);
    spot.name = 'oven-mouth-light';
    spot.castShadow = false;
    const at = mouthWorld.clone().addScaledVector(out, -0.12);
    const aim = mouthWorld.clone().addScaledVector(out, 2).setZ(mouthWorld.z - 0.35);
    spot.position.copy(anchor.worldToLocal(at.clone()));
    spot.target.position.copy(anchor.worldToLocal(aim.clone()));
    anchor.add(spot);
    anchor.add(spot.target);
    this.mouthLights.push(spot);
  }

  // How big the fire is for the intensity chosen in the controls: no flames
  // when the light is off or at 0, normal size at the oven's own intensity,
  // up to MAX_FLAME_SCALE at MAX_FIRE_INTENSITY.
  flameScale(): number {
    if (!this.light) {
      return 1;
    }
    if (!this.light.visible || this.lightBase <= 0) {
      return 0;
    }
    if (this.lightBase <= this.referenceBase) {
      return this.lightBase / this.referenceBase;
    }
    const above = (this.lightBase - this.referenceBase) / Math.max(1e-6, MAX_FIRE_INTENSITY - this.referenceBase);
    return 1 + (MAX_FLAME_SCALE - 1) * Math.min(1, above);
  }

  // timeS: any running time in seconds; heat: 0 (idle) .. 1 (oven full).
  update(timeS: number, heat: number): void {
    const h = Math.max(0, Math.min(1, heat));
    this.readBase();
    // The flames follow the fire light: brighter light, bigger fire.
    const scale = this.flameScale();
    this.material.size = PARTICLE_SIZE * (0.6 + 0.4 * Math.min(scale, MAX_FLAME_SCALE));
    this.beds.forEach(bed => bed.update(timeS, scale, h));
    this.flicker(timeS, h);
  }

  dispose(): void {
    this.beds.forEach(bed => bed.dispose());
    this.material.map?.dispose();
    this.material.dispose();
    if (this.light && this.lastWritten !== null) {
      this.light.intensity = this.lightBase;
    }
    for (const spot of this.mouthLights) {
      spot.target.removeFromParent();
      spot.removeFromParent();
      spot.dispose();
    }
  }

  // A change made in the lighting controls becomes the new base.
  private readBase(): void {
    if (this.light && this.lastWritten !== null && this.light.intensity !== this.lastWritten) {
      this.lightBase = this.light.intensity;
    }
  }

  // The light keeps the intensity chosen in the lighting controls as its
  // base; the flicker only modulates it around that value.
  private flicker(timeS: number, heat: number): void {
    if (!this.light) {
      return;
    }
    const wobble = 0.08 * Math.sin(timeS * 9.1) + 0.06 * Math.sin(timeS * 15.3 + 1.3) + 0.04 * Math.sin(timeS * 23.7);
    this.lastWritten = this.lightBase * (0.9 + 0.35 * heat + wobble);
    this.light.intensity = this.lastWritten;
    // The light out of the mouths is the same fire: same colour, same flicker.
    for (const spot of this.mouthLights) {
      spot.visible = this.light.visible;
      spot.color.copy(this.light.color);
      spot.intensity = this.lastWritten * MOUTH_LIGHT_RATIO;
    }
  }
}
