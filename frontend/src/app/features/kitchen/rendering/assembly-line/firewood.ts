// VIS08: split firewood stacked under the ovens, as in a pizzeria: wedges (halves, thirds and
// quarters of a log) with the bark on the round side, the pale split wood on the flat ones and the
// end grain, with its rings, at the ends.

import {
  BufferAttribute,
  Color,
  Euler,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Shape,
  Vector3,
  type BufferGeometry,
} from 'three';

import { seededRandom } from '../../../../shared/math/numeric';

const BARK = new Color(0x3f2c1e);
const SPLIT_WOOD = new Color(0xb58a5a);
const END_GRAIN = new Color(0xd9b88c);
const HEARTWOOD = new Color(0xa9773f);

function splitLogGeometry(radius: number, length: number, sweep: number, seed: number): BufferGeometry {
  const random = seededRandom(seed);
  const shape = new Shape();
  const steps = Math.max(4, Math.round(sweep / 0.3));
  const round = sweep >= Math.PI * 1.99;
  if (!round) {
    shape.moveTo(0, 0);
  }
  for (let index = 0; index <= steps - (round ? 1 : 0); index++) {
    const angle = -sweep / 2 + (sweep * index) / steps;
    const r = radius * (0.94 + random() * 0.1);
    if (round && index === 0) {
      shape.moveTo(Math.cos(angle) * r, Math.sin(angle) * r);
    } else {
      shape.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
    }
  }
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, { depth: length, bevelEnabled: false, steps: 1 }).toNonIndexed();
  geometry.center();

  // A colour per vertex: the triangles of the ends are end grain (darker at
  // the heart), the round side bark, the flat sides split wood.
  const position = geometry.getAttribute('position');
  const colours = new Float32Array(position.count * 3);
  const corners = [new Vector3(), new Vector3(), new Vector3()];
  const [a, b, c] = corners;
  const normal = new Vector3();
  const edge = new Vector3();
  const centre = new Vector3();
  const colour = new Color();
  for (let index = 0; index < position.count; index += 3) {
    a.fromBufferAttribute(position, index);
    b.fromBufferAttribute(position, index + 1);
    c.fromBufferAttribute(position, index + 2);
    normal.subVectors(c, b).cross(edge.subVectors(b, a)).normalize();
    centre.copy(a).add(b).add(c).divideScalar(3).setZ(0);
    const outward = centre.lengthSq() > 1e-8 && Math.abs(normal.dot(centre.normalize())) > 0.75;
    corners.forEach((vertex, corner) => {
      if (Math.abs(normal.z) > 0.9) {
        colour.copy(HEARTWOOD).lerp(END_GRAIN, Math.min(1, (Math.hypot(vertex.x, vertex.y) / radius) * 1.4));
      } else {
        colour.copy(outward ? BARK : SPLIT_WOOD).multiplyScalar(0.9 + random() * 0.18);
      }
      colour.toArray(colours, (index + corner) * 3);
    });
  }
  geometry.setAttribute('color', new BufferAttribute(colours, 3));
  // Along x.
  geometry.rotateY(Math.PI / 2);
  geometry.computeVertexNormals();
  return geometry;
}

// The log shapes and their material are made once and shared by every pile.
let logs: { shapes: BufferGeometry[]; material: MeshStandardMaterial } | null = null;

function logParts() {
  logs ??= {
    shapes: [
      splitLogGeometry(0.062, 0.44, Math.PI, 3),
      splitLogGeometry(0.072, 0.42, (Math.PI * 2) / 3, 5),
      splitLogGeometry(0.08, 0.43, Math.PI / 2, 7),
      splitLogGeometry(0.048, 0.4, Math.PI * 2, 9),
    ],
    material: new MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }),
  };
  return logs;
}

// A neat stack of split logs, `length` along x (two logs end to end), `width`
// across, up to `height`; standing on z = 0.
export function firewoodPile(length: number, width: number, height: number, seed: number): Group {
  const { shapes, material } = logParts();
  const pile = new Group();
  pile.name = 'firewood-pile';
  const random = seededRandom(seed * 7919);
  const cell = 0.115;
  const across = Math.max(1, Math.floor(width / cell));
  const layers = Math.max(1, Math.floor(height / 0.095));
  const columns = length > 0.9 ? [-0.23, 0.23] : [0];
  const places: Matrix4[][] = shapes.map(() => []);
  for (let layer = 0; layer < layers; layer++) {
    const count = across - (layer % 2);
    for (const column of columns) {
      for (let index = 0; index < count; index++) {
        const y = -width / 2 + cell / 2 + (layer % 2 ? cell / 2 : 0) + index * cell + (random() - 0.5) * 0.015;
        const x = column + (random() - 0.5) * 0.05;
        const z = 0.05 + layer * 0.092 + random() * 0.006;
        const shape = Math.floor(random() * shapes.length);
        const rotation = new Quaternion().setFromEuler(new Euler(random() * Math.PI * 2, (random() - 0.5) * 0.06,
          (random() - 0.5) * 0.08));
        const size = 0.9 + random() * 0.2;
        places[shape].push(new Matrix4().compose(new Vector3(x, y, z), rotation, new Vector3(1, size, size)));
      }
    }
  }
  places.forEach((matrices, kind) => {
    if (matrices.length === 0) {
      return;
    }
    const mesh = new InstancedMesh(shapes[kind], material, matrices.length);
    mesh.name = 'split-logs';
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    pile.add(mesh);
  });
  return pile;
}
