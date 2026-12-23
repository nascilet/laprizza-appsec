// VIS08: the arm that loads the ovens beside the belt (oven-feed.ts).

import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';

export const LOADER_PARTS = {
  column: 'loader-column',
  shoulder: 'loader-shoulder',
  elbow: 'loader-elbow',
  rod: 'loader-rod',
  peel: 'loader-peel',
} as const;

// Lengths of the two links, and how far the peel blade's centre is beyond the
// end of the second link (along it).
const LINK_1 = 0.72;
const LINK_2 = 0.5;
const PEEL_REACH = 0.24;
// Height of the links above the bench (clear of the mouth arches).
const LINK_HEIGHT = 0.78;
const PEEL_THICKNESS = 0.008;

export class OvenLoader {
  readonly group = new Group();
  private readonly shoulder = new Group();
  private readonly elbow = new Group();
  private readonly wrist = new Group();
  private readonly rod: Mesh;
  private readonly peel = new Group();
  private front = new Vector3(-1, 0, 0);
  private rest = new Vector3();

  // `position` is on the bench top, in the coordinates of the line.
  constructor(name: string, position: Vector3, steel: MeshStandardMaterial, dark: MeshStandardMaterial) {
    this.group.name = name;
    this.group.position.copy(position);
    const white = new MeshStandardMaterial({ color: 0xe9e6df, metalness: 0.1, roughness: 0.45 });

    const foot = shaded(new Mesh(new CylinderGeometry(0.14, 0.16, 0.05, 32), dark));
    foot.rotation.x = Math.PI / 2;
    foot.position.z = 0.025;
    const column = shaded(new Mesh(new CylinderGeometry(0.075, 0.09, LINK_HEIGHT, 32), white));
    column.name = LOADER_PARTS.column;
    column.rotation.x = Math.PI / 2;
    column.position.z = LINK_HEIGHT / 2;
    this.group.add(foot, column);

    this.shoulder.name = LOADER_PARTS.shoulder;
    this.shoulder.position.z = LINK_HEIGHT;
    this.group.add(this.shoulder);
    this.shoulder.add(link(LINK_1, 0.11, white, dark));

    this.elbow.name = LOADER_PARTS.elbow;
    this.elbow.position.set(LINK_1, 0, 0.07);
    this.shoulder.add(this.elbow);
    this.elbow.add(link(LINK_2, 0.09, white, dark));

    this.wrist.position.x = LINK_2;
    this.elbow.add(this.wrist);
    this.rod = shaded(new Mesh(new CylinderGeometry(0.022, 0.022, 1, 16), steel));
    this.rod.name = LOADER_PARTS.rod;
    this.rod.rotation.x = Math.PI / 2;
    this.wrist.add(this.rod);

    // The peel: a thin steel blade with a short neck back to the rod.
    this.peel.name = LOADER_PARTS.peel;
    const blade = shaded(new Mesh(new CylinderGeometry(0.2, 0.2, PEEL_THICKNESS, 40), steel));
    blade.rotation.x = Math.PI / 2;
    blade.position.set(PEEL_REACH, 0, PEEL_THICKNESS / 2);
    const neck = shaded(new Mesh(new BoxGeometry(PEEL_REACH - 0.15, 0.05, PEEL_THICKNESS * 1.5), steel));
    neck.position.set((PEEL_REACH - 0.15) / 2, 0, PEEL_THICKNESS);
    this.peel.add(blade, neck);
    this.wrist.add(this.peel);

    this.reachTo(position.clone().add(new Vector3(-0.6, 0, LINK_HEIGHT - 0.25)));
  }

  // The side of the arm towards the belt: the elbow bends that way, clear of
  // the ovens. The rest pose holds the peel there, raised.
  face(front: Vector3): void {
    this.front = front.clone().setZ(0).normalize();
    this.rest = this.group.position.clone().addScaledVector(this.front, 0.75);
    this.rest.z += LINK_HEIGHT - 0.2;
    this.reachTo(this.rest);
  }

  get restPoint(): Vector3 {
    return this.rest.clone();
  }

  // Puts the centre of the peel's blade (its top) at `target` (line
  // coordinates), the peel pointing away from the column.
  reachTo(target: Vector3): void {
    const base = this.group.position;
    const dx = target.x - base.x;
    const dy = target.y - base.y;
    const outer = LINK_2 + PEEL_REACH;
    const distance = Math.min(LINK_1 + outer - 1e-3, Math.max(Math.abs(LINK_1 - outer) + 1e-3, Math.hypot(dx, dy)));
    const heading = Math.atan2(dy, dx);
    const cosBend = (distance * distance - LINK_1 * LINK_1 - outer * outer) / (2 * LINK_1 * outer);
    const bend = Math.acos(Math.max(-1, Math.min(1, cosBend)));

    // Of the two ways to bend, the one with the elbow towards the belt.
    const solve = (sign: number) => {
      const shoulder = heading - Math.atan2(outer * Math.sin(sign * bend), LINK_1 + outer * Math.cos(sign * bend));
      const elbow = new Vector3(Math.cos(shoulder), Math.sin(shoulder), 0);
      return { shoulder, elbow: sign * bend, score: elbow.dot(this.front) };
    };
    const a = solve(1);
    const b = solve(-1);
    const pose = a.score >= b.score ? a : b;
    this.shoulder.rotation.z = pose.shoulder;
    this.elbow.rotation.z = pose.elbow;

    // The rod lowers the peel to the target height.
    const top = base.z + LINK_HEIGHT + this.elbow.position.z;
    const drop = Math.max(0.05, top - target.z);
    this.rod.scale.y = drop;
    this.rod.position.z = -drop / 2;
    this.peel.position.z = -drop - PEEL_THICKNESS;
  }

  dispose(): void {
    this.group.traverse(object => {
      if (object instanceof Mesh) {
        object.geometry.dispose();
      }
    });
  }
}

function link(length: number, width: number, white: MeshStandardMaterial, dark: MeshStandardMaterial): Group {
  const group = new Group();
  const body = shaded(new Mesh(new BoxGeometry(length, width, 0.07), white));
  body.position.x = length / 2;
  const joint = shaded(new Mesh(new CylinderGeometry(width * 0.62, width * 0.62, 0.09, 28), dark));
  joint.rotation.x = Math.PI / 2;
  const tip = joint.clone();
  tip.position.x = length;
  group.add(body, joint, tip);
  return group;
}

function shaded<T extends Mesh>(mesh: T): T {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
