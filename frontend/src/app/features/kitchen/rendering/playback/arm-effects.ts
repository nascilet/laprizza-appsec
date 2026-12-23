// VIS08: what the arms carry and let fall, drawn over the line.

import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Mesh,
  Group,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type Material,
} from 'three';

import { noise01 } from '../../../../shared/math/numeric';
import { GRIPPER_PIECES } from '../../domain/assembly-track';

// The gripper carries a few pieces on each trip.
const MAX_CARRIED = GRIPPER_PIECES;

// Bits falling from a hopper or a shaker at once, and how long one takes to
// fall (simulated seconds).
const POUR_BITS = 36;
const FALL_S = 0.32;
const GRAVITY_SHAPE = 2;

const pieceGeometry = new PlaneGeometry(1, 1);
// Until a bin's material is given.
const placeholder = new MeshStandardMaterial();
const shredGeometry = new BoxGeometry(0.022, 0.004, 0.003);
// A stream of sauce: a unit-high cylinder along Z, thinner at the bottom
// (the sauce speeds up as it falls), scaled to the drop each frame.
const streamGeometry = new CylinderGeometry(1, 0.55, 1, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.5);
const STREAM_RADIUS = 0.0055;
const speckGeometry = new BoxGeometry(0.004, 0.003, 0.002);

export interface Carried {
  material: Material;
  size: number;
  // Pieces still held between the gripper pads.
  held: number;
  // The piece just let go: 0..1 of its fall, and where it ends up on the
  // pizza (line coordinates): it falls onto that very spot, where the pizza
  // then shows it.
  falling: { fall: number; landAt: Vector3 | null } | null;
  // Between the gripper pads (line coordinates).
  tip: Vector3;
  // Top of the pizza below.
  floorZ: number;
  // Which trip (for its own scatter).
  trip: number;
}

export interface Pour {
  kind: 'cheese' | 'herbs';
  colour: Color;
  // Where the bits leave the tool, and the top of the pizza below.
  source: Vector3;
  floorZ: number;
  // Spread of the bits (metres): the hopper grid, the shaker lid.
  spread: number;
}

export interface SauceStream {
  colour: Color;
  // The tip of the nozzle and where the sauce lands on the pizza (line
  // coordinates).
  source: Vector3;
  lands: Vector3;
  // 0..1: thin as it starts and ends, full in between.
  flow: number;
}

export class ArmEffects {
  readonly group = new Group();
  private readonly streams = new Map<number, Mesh<CylinderGeometry, MeshStandardMaterial>>();
  private readonly carried = new Map<number, InstancedMesh>();
  private readonly pours = new Map<number, { mesh: InstancedMesh; material: MeshStandardMaterial; kind: Pour['kind'] }>();
  private readonly matrix = new Matrix4();
  private readonly rotation = new Quaternion();
  private readonly spin = new Quaternion();
  private readonly axis = new Vector3();
  private readonly at = new Vector3();
  private readonly scale = new Vector3();

  constructor() {
    this.group.name = 'arm-effects';
  }

  // Hides everything; the frame then shows what it needs.
  clear(): void {
    this.carried.forEach(mesh => { mesh.visible = false; });
    this.pours.forEach(({ mesh }) => { mesh.visible = false; });
    this.streams.forEach(mesh => { mesh.visible = false; });
  }

  // The sauce falling from the nozzle onto the pizza, as a glossy stream.
  showSauce(arm: number, stream: SauceStream): void {
    let mesh = this.streams.get(arm);
    if (!mesh) {
      mesh = new Mesh(streamGeometry, new MeshStandardMaterial({ roughness: 0.25, metalness: 0 }));
      mesh.name = `arm-${arm + 1}-sauce-stream`;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.streams.set(arm, mesh);
    }
    mesh.material.color.copy(stream.colour);
    this.axis.copy(stream.lands).sub(stream.source);
    const drop = this.axis.length();
    mesh.visible = drop > 0.005 && stream.flow > 0;
    const width = STREAM_RADIUS * Math.min(1, stream.flow * 6, (1 - stream.flow) * 6);
    mesh.position.copy(stream.source);
    // The stream (along -Z in its geometry) from the nozzle to where it lands.
    mesh.quaternion.setFromUnitVectors(DOWN, this.axis.divideScalar(drop || 1));
    mesh.scale.set(width, width, Math.max(0.001, drop));
  }

  // The pieces of an arm: those held, stacked a little askew between the
  // pads, and the one falling onto its spot.
  showCarried(arm: number, carried: Carried): void {
    const mesh = this.carriedMesh(arm);
    mesh.material = carried.material;
    mesh.visible = true;
    const held = Math.min(MAX_CARRIED, carried.held);
    mesh.count = Math.min(MAX_CARRIED, held + (carried.falling ? 1 : 0));
    for (let index = 0; index < mesh.count; index++) {
      const falling = carried.falling && index === held ? carried.falling : null;
      const r = noise01((arm * 31 + carried.trip * 7 + index + 1) * 12.9898);
      const angle = r * Math.PI * 2 + index * 2.4;
      this.at.copy(carried.tip);
      this.at.x += Math.cos(angle) * 0.008;
      this.at.y += Math.sin(angle) * 0.008;
      // The lowest piece is the next one let go.
      this.at.z -= 0.012 + (held - index) * 0.005;
      let tilt = 0.5 + r * 0.6;
      if (falling) {
        const f = falling.fall;
        if (falling.landAt) {
          // Straight onto its spot: across a little, down faster and faster.
          this.at.x += (falling.landAt.x - this.at.x) * f;
          this.at.y += (falling.landAt.y - this.at.y) * f;
          this.at.z += (falling.landAt.z - this.at.z) * f ** GRAVITY_SHAPE;
        } else {
          this.at.z += (carried.floorZ + 0.004 - this.at.z) * f ** GRAVITY_SHAPE;
        }
        tilt *= 1 - f;
      }
      this.axis.set(Math.cos(angle + 1), Math.sin(angle + 1), 0);
      this.rotation.setFromAxisAngle(this.axis, tilt).multiply(this.spin.setFromAxisAngle(Z, angle * 3));
      const size = carried.size * (0.85 + r * 0.3);
      this.matrix.compose(this.at, this.rotation, this.scale.set(size, size, 1));
      mesh.setMatrixAt(index, this.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }

  // Bits falling from a tool, at simulation time t, while `amount` (0..1) of
  // the pouring is going on.
  showPour(arm: number, pour: Pour, t: number): void {
    const entry = this.pourMesh(arm, pour.kind);
    entry.material.color.copy(pour.colour);
    const mesh = entry.mesh;
    mesh.visible = true;
    const height = Math.max(0.02, pour.source.z - pour.floorZ);
    for (let index = 0; index < POUR_BITS; index++) {
      const r = noise01((index + 1) * 78.233 + arm * 3.17);
      const phase = (t / FALL_S + r) % 1;
      const angle = r * Math.PI * 2 * 7;
      const radius = pour.spread * Math.sqrt((r * 13.7) % 1);
      // They fan out a little as they fall.
      const out = 1 + phase * 0.8;
      this.at.set(pour.source.x + Math.cos(angle) * radius * out, pour.source.y + Math.sin(angle) * radius * out,
        pour.source.z - height * phase ** GRAVITY_SHAPE);
      this.rotation.setFromAxisAngle(this.axis.set(Math.cos(angle), Math.sin(angle), 0.4).normalize(), phase * 9 + r * 6);
      this.matrix.compose(this.at, this.rotation, this.scale.set(1, 1, 1));
      mesh.setMatrixAt(index, this.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }

  dispose(): void {
    this.carried.forEach(mesh => mesh.dispose());
    this.pours.forEach(({ mesh, material }) => {
      mesh.dispose();
      material.dispose();
    });
    this.streams.forEach(mesh => mesh.material.dispose());
    this.carried.clear();
    this.pours.clear();
    this.streams.clear();
    this.group.removeFromParent();
  }

  private carriedMesh(arm: number): InstancedMesh {
    let mesh = this.carried.get(arm);
    if (!mesh) {
      // The material is the bin's (shared): set each frame.
      mesh = new InstancedMesh(pieceGeometry, placeholder, MAX_CARRIED);
      mesh.name = `arm-${arm + 1}-carried-pieces`;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.carried.set(arm, mesh);
    }
    return mesh;
  }

  private pourMesh(arm: number, kind: Pour['kind']) {
    let entry = this.pours.get(arm);
    if (!entry || entry.kind !== kind) {
      if (entry) {
        entry.mesh.removeFromParent();
        entry.mesh.dispose();
        entry.material.dispose();
      }
      const material = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
      const mesh = new InstancedMesh(kind === 'cheese' ? shredGeometry : speckGeometry, material, POUR_BITS);
      mesh.name = `arm-${arm + 1}-falling-${kind}`;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      entry = { mesh, material, kind };
      this.pours.set(arm, entry);
    }
    return entry;
  }
}

const Z = new Vector3(0, 0, 1);
const DOWN = new Vector3(0, 0, -1);
