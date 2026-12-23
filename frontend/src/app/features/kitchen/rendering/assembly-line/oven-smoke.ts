// VIS08: the smoke of the wood fire inside each oven: it rises from the
// flames along the wall, rolls up under the dome and leaves by the chimney,
// and a haze fills the dome, thicker up under it.

import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  NormalBlending,
  Object3D,
  Points,
  PointsMaterial,
  Vector3,
  type Texture,
} from 'three';

import { noise01 } from '../../../../shared/math/numeric';
import { OVEN_PARTS } from './glb-parts';

// Rising from the fire, then the haze drifting slowly under the dome.
const RISING = 70;
const HAZE = 60;
const PUFFS = RISING + HAZE;
const PUFF_SIZE = 0.32;
// Half the length of the burning logs (m): the smoke rises from all of it.
const LOGS_HALF = 0.18;
// Seconds for a puff to go from the fire to the chimney.
const RISE_S = 3.2;
// Alpha of one puff at most: rising, and of the haze.
const DENSITY = 0.3;
const HAZE_DENSITY = 0.2;
// The dome: how high it is for its width, and its shell (m).
const DOME_SQUASH = 1.08;
const DOME_SHELL = 0.12;
// Without a chimney: the top of the dome, this high above the fire (m).
const DOME_RISE = 0.6;
// Warm by the fire, grey higher up.
const WARM = [0.7, 0.46, 0.3];
const GREY = [0.5, 0.49, 0.48];

const hash = (i: number, salt: number) => noise01(i * 91.3 + salt * 57.9);

export class OvenSmoke {
  readonly points: Points;
  private readonly geometry = new BufferGeometry();
  private readonly material: PointsMaterial;
  private readonly positions = new Float32Array(PUFFS * 3);
  private readonly colours = new Float32Array(PUFFS * 4);
  // The path in the anchor's space: from the fire, up the wall (bend), to the
  // throat of the chimney, then up it.
  private readonly start = new Vector3();
  private readonly bend = new Vector3();
  private readonly throat = new Vector3();
  private readonly up = new Vector3();
  private readonly point = new Vector3();
  // The haze: centre of the dome at the hearth and its inner radius, and the
  // anchor's axes for them.
  private readonly hearth = new Vector3();
  private readonly radius: number;
  private readonly xAxis = new Vector3();
  private readonly yAxis = new Vector3();
  private readonly zAxis = new Vector3();
  // Along the logs, and from them into the oven (the anchor's space).
  private readonly logs = new Vector3();
  private readonly inward = new Vector3();

  // anchor: the fire; ovenCentre: centre of the oven (world).
  constructor(anchor: Object3D, ovenCentre: Vector3, map: Texture | null) {
    anchor.updateMatrixWorld(true);
    const fire = anchor.localToWorld(new Vector3());
    const throat = chimneyThroat(anchor) ?? new Vector3(ovenCentre.x, ovenCentre.y, fire.z + DOME_RISE);
    // Up along the wall, then in under the dome towards the chimney.
    const bend = fire.clone().lerp(throat, 0.25).setZ(fire.z + (throat.z - fire.z) * 0.85);

    this.start.copy(anchor.worldToLocal(fire.clone()));
    this.bend.copy(anchor.worldToLocal(bend));
    this.throat.copy(anchor.worldToLocal(throat.clone()));
    this.up.copy(anchor.worldToLocal(throat.clone().setZ(throat.z + 0.4))).sub(this.throat);
    // The fire burns a little above the hearth; the chimney sits on top.
    const hearth = new Vector3(throat.x, throat.y, fire.z - 0.07);
    this.radius = Math.max(0.2, (throat.z + 0.12 - hearth.z) / DOME_SQUASH - DOME_SHELL);
    this.hearth.copy(anchor.worldToLocal(hearth.clone()));
    const radial = fire.clone().sub(throat).setZ(0);
    if (radial.lengthSq() < 1e-6) {
      radial.set(1, 0, 0);
    }
    radial.normalize();
    this.logs.copy(anchor.worldToLocal(fire.clone().add(new Vector3(-radial.y, radial.x, 0)))).sub(this.start);
    this.inward.copy(anchor.worldToLocal(fire.clone().sub(radial))).sub(this.start);
    for (const [axis, direction] of [[this.xAxis, [1, 0, 0]], [this.yAxis, [0, 1, 0]], [this.zAxis, [0, 0, 1]]] as const) {
      axis.copy(anchor.worldToLocal(hearth.clone().add(new Vector3(...direction)))).sub(this.hearth);
    }

    this.geometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new BufferAttribute(this.colours, 4));
    this.material = new PointsMaterial({
      size: PUFF_SIZE,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: NormalBlending,
      ...(map ? { map } : {}),
    });
    this.points = new Points(this.geometry, this.material);
    this.points.name = 'oven-smoke';
    this.points.frustumCulled = false;
    anchor.add(this.points);
  }

  // timeS: running time (s); fire: the size of the fire (0 out, 1 normal).
  update(timeS: number, fire: number): void {
    this.points.visible = fire > 0;
    const density = DENSITY * Math.min(1.5, fire);
    for (let i = RISING; i < PUFFS; i++) {
      this.drift(i, timeS, HAZE_DENSITY * Math.min(1.5, fire));
    }
    for (let i = 0; i < RISING; i++) {
      const life = (timeS / (RISE_S * (0.85 + 0.3 * hash(i, 1))) + hash(i, 2)) % 1;
      const u = Math.min(1, life / 0.8);
      this.along(u, life > 0.8 ? (life - 0.8) / 0.2 : 0);
      // From all along the logs, closing in towards the chimney.
      const spread = 1 - 0.75 * u;
      this.point
        .addScaledVector(this.logs, (hash(i, 9) * 2 - 1) * LOGS_HALF * spread)
        .addScaledVector(this.inward, hash(i, 10) * 0.12 * spread);
      // It spreads and drifts as it rises.
      const drift = 0.03 + 0.14 * life;
      this.point
        .addScaledVector(this.xAxis, Math.sin(timeS * 0.9 + i * 2.3) * drift * (hash(i, 3) * 2 - 1))
        .addScaledVector(this.yAxis, Math.cos(timeS * 0.7 + i * 1.9) * drift * (hash(i, 4) * 2 - 1));
      this.positions.set([this.point.x, this.point.y, this.point.z], i * 3);

      const alpha = density * Math.min(1, life * 6) * Math.min(1, (1 - life) * 4);
      const colour = WARM.map((warm, c) => warm + (GREY[c] - warm) * Math.min(1, life * 2));
      this.colours.set([...colour, alpha], i * 4);
    }
    (this.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute('color') as BufferAttribute).needsUpdate = true;
  }

  // A haze puff: wandering slowly round the dome, inside it, thicker higher.
  private drift(i: number, timeS: number, density: number): void {
    const height = 0.15 + 0.75 * hash(i, 5);
    const angle = hash(i, 6) * Math.PI * 2 + timeS * (0.08 + 0.1 * hash(i, 7));
    // Room under the dome at that height, the puff kept off the shell.
    const room = this.radius * Math.sqrt(Math.max(0, 1 - height * height)) * 0.8;
    const out = room * (0.3 + 0.7 * hash(i, 8)) * (0.85 + 0.15 * Math.sin(timeS * 0.5 + i));
    const z = this.radius * DOME_SQUASH * height + 0.03 * Math.sin(timeS * 0.6 + i * 1.3);
    this.point.copy(this.hearth)
      .addScaledVector(this.xAxis, Math.cos(angle) * out)
      .addScaledVector(this.yAxis, Math.sin(angle) * out)
      .addScaledVector(this.zAxis, z);
    this.positions.set([this.point.x, this.point.y, this.point.z], i * 3);
    const breathe = 0.75 + 0.25 * Math.sin(timeS * 0.8 + i * 2.1);
    this.colours.set([...GREY, density * (0.4 + 0.6 * height) * breathe], i * 4);
  }

  dispose(): void {
    this.points.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }

  // Along the dome (a curve from the fire to the throat, u 0..1), then up
  // the chimney (v 0..1).
  private along(u: number, v: number): void {
    const a = (1 - u) * (1 - u);
    const b = 2 * u * (1 - u);
    const c = u * u;
    this.point.set(
      a * this.start.x + b * this.bend.x + c * this.throat.x,
      a * this.start.y + b * this.bend.y + c * this.throat.y,
      a * this.start.z + b * this.bend.z + c * this.throat.z,
    ).addScaledVector(this.up, v);
  }
}

// Where the chimney leaves the dome (world), just under its foot.
function chimneyThroat(anchor: Object3D): Vector3 | null {
  for (let node: Object3D | null = anchor.parent; node; node = node.parent) {
    const chimney = node.getObjectByName(OVEN_PARTS.chimney);
    if (chimney) {
      const box = new Box3().setFromObject(chimney);
      return box.getCenter(new Vector3()).setZ(box.min.z - 0.12);
    }
  }
  return null;
}
