
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mkdir, writeFile } from 'node:fs/promises';

// Polyfill FileReader for Node.js.
// GLTFExporter uses FileReader internally.
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class {
    constructor() {
      this.result = null;
      this.onload = null;
      this.onloadend = null;
      this.onerror = null;
      this.error = null;
    }

    async readAsArrayBuffer(blob) {
      try {
        this.result = await blob.arrayBuffer();

        this.onload?.({ target: this });
        this.onloadend?.({ target: this });
      } catch (error) {
        this.error = error;
        this.onerror?.({ target: this });
        this.onloadend?.({ target: this });
      }
    }

    async readAsDataURL(blob) {
      try {
        const buffer = Buffer.from(
          await blob.arrayBuffer()
        );

        const mimeType =
          blob.type || 'application/octet-stream';

        this.result =
          `data:${mimeType};base64,${buffer.toString('base64')}`;

        this.onload?.({ target: this });
        this.onloadend?.({ target: this });
      } catch (error) {
        this.error = error;
        this.onerror?.({ target: this });
        this.onloadend?.({ target: this });
      }
    }
  };
}

const output = './public/models/assembly-line';

await mkdir(output, { recursive: true });

// -----------------------------------------
// MATERIALS
// -----------------------------------------

const metal = new THREE.MeshStandardMaterial({
  color: 0xa7b0b6,
  metalness: 0.8,
  roughness: 0.3
});

const dark = new THREE.MeshStandardMaterial({
  color: 0x292d32,
  metalness: 0.3,
  roughness: 0.7
});

const orange = new THREE.MeshStandardMaterial({
  color: 0xe77828,
  metalness: 0.4,
  roughness: 0.4
});

const brick = new THREE.MeshStandardMaterial({
  color: 0xa75c42,
  roughness: 0.95
});

const doughMaterial = new THREE.MeshStandardMaterial({
  color: 0xe5c28c,
  roughness: 0.95
});

const fireMaterial = new THREE.MeshStandardMaterial({
  color: 0xff8b25,
  emissive: 0xf45a05,
  emissiveIntensity: 1.2
});

// -----------------------------------------
// HELPERS
// -----------------------------------------

function box(
  group,
  w,
  h,
  d,
  x,
  y,
  z,
  material = metal
) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    material
  );

  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  group.add(mesh);
  return mesh;
}

function cylinder(
  group,
  radius,
  height,
  x,
  y,
  z,
  material = metal
) {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(
      radius,
      radius,
      height,
      32
    ),
    material
  );

  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  group.add(mesh);
  return mesh;
}

// -----------------------------------------
// 1. INDUSTRIAL COUNTER
// -----------------------------------------

function createCounter() {
  const group = new THREE.Group();
  group.name = 'industrial-counter';

  // Stainless steel countertop
  box(
    group,
    7,
    0.12,
    1.6,
    0,
    0.95,
    0
  );

  // Four metal legs
  for (const x of [-3.2, 3.2]) {
    for (const z of [-0.65, 0.65]) {
      box(
        group,
        0.09,
        0.9,
        0.09,
        x,
        0.45,
        z
      );
    }
  }

  // Lower shelf
  box(
    group,
    6.6,
    0.06,
    1.35,
    0,
    0.25,
    0
  );

  // Rear protection rail
  box(
    group,
    7,
    0.25,
    0.06,
    0,
    1.12,
    -0.77
  );

  return group;
}

// -----------------------------------------
// 2. CONVEYOR BELT
// -----------------------------------------

function createConveyor() {
  const group = new THREE.Group();
  group.name = 'conveyor-belt';

  // Black conveyor surface
  box(
    group,
    5.3,
    0.12,
    1.1,
    0,
    0.95,
    0,
    dark
  );

  // Side rails
  for (const z of [-0.6, 0.6]) {
    box(
      group,
      5.5,
      0.15,
      0.08,
      0,
      1.02,
      z
    );
  }

  // Metal rollers
  for (let x = -2.4; x <= 2.4; x += 0.4) {
    const roller = cylinder(
      group,
      0.075,
      1.1,
      x,
      0.83,
      0
    );

    roller.rotation.x = Math.PI / 2;
  }

  // Support legs
  for (const x of [-2.3, 2.3]) {
    for (const z of [-0.5, 0.5]) {
      box(
        group,
        0.1,
        0.85,
        0.1,
        x,
        0.425,
        z
      );
    }
  }

  // Motor
  box(
    group,
    0.5,
    0.35,
    0.35,
    2.3,
    0.65,
    0.8,
    orange
  );

  // Motor shaft
  const shaft = cylinder(
    group,
    0.09,
    0.4,
    2.3,
    0.65,
    0.55,
    dark
  );

  shaft.rotation.x = Math.PI / 2;

  return group;
}

// -----------------------------------------
// 3. ROBOTIC ARM
// -----------------------------------------

function createRobot() {
  const group = new THREE.Group();
  group.name = 'robotic-arm';

  // Base
  cylinder(
    group,
    0.22,
    0.16,
    0,
    0.08,
    0,
    dark
  );

  // Rotating base
  const basePivot = new THREE.Group();
  basePivot.name = 'base-pivot';
  basePivot.position.y = 0.16;
  group.add(basePivot);

  cylinder(
    basePivot,
    0.14,
    0.2,
    0,
    0.1,
    0,
    orange
  );

  // Shoulder joint
  const shoulder = new THREE.Group();
  shoulder.name = 'shoulder-pivot';
  shoulder.position.set(0, 0.22, 0);
  basePivot.add(shoulder);

  const shoulderJoint = cylinder(
    shoulder,
    0.15,
    0.25,
    0,
    0,
    0,
    dark
  );
  shoulderJoint.rotation.x = Math.PI / 2;

  // Upper arm
  box(
    shoulder,
    0.2,
    0.65,
    0.2,
    0,
    0.325,
    0,
    orange
  );

  // Elbow
  const elbow = new THREE.Group();
  elbow.name = 'elbow-pivot';
  elbow.position.y = 0.65;
  shoulder.add(elbow);

  const elbowJoint = cylinder(
    elbow,
    0.14,
    0.24,
    0,
    0,
    0,
    dark
  );
  elbowJoint.rotation.x = Math.PI / 2;

  // Forearm
  box(
    elbow,
    0.16,
    0.55,
    0.16,
    0,
    0.275,
    0,
    metal
  );

  // Wrist
  const wrist = new THREE.Group();
  wrist.name = 'wrist-pivot';
  wrist.position.y = 0.55;
  elbow.add(wrist);

  cylinder(
    wrist,
    0.1,
    0.18,
    0,
    0.09,
    0,
    orange
  );

  // Tool
  box(
    wrist,
    0.08,
    0.25,
    0.08,
    0,
    0.29,
    0,
    dark
  );

  // Initial articulated pose
  shoulder.rotation.z = -0.45;
  elbow.rotation.z = 0.9;
  wrist.rotation.z = -0.45;

  return group;
}

// -----------------------------------------
// 4. DOUGH DISPENSER
// -----------------------------------------

function createDispenser() {
  const group = new THREE.Group();
  group.name = 'dough-dispenser';

  // Metal support structure
  for (const x of [-0.5, 0.5]) {
    for (const z of [-0.45, 0.45]) {
      box(
        group,
        0.07,
        1.6,
        0.07,
        x,
        0.8,
        z
      );
    }
  }

  // Upper housing
  box(
    group,
    1.2,
    0.2,
    1.1,
    0,
    1.65,
    0
  );

  // Dough container
  cylinder(
    group,
    0.38,
    0.65,
    0,
    1.25,
    0,
    metal
  );

  // Dispenser nozzle
  cylinder(
    group,
    0.16,
    0.3,
    0,
    0.8,
    0,
    dark
  );

  // Dough bases
  for (let i = 0; i < 4; i++) {
    cylinder(
      group,
      0.38,
      0.035,
      0,
      0.2 + i * 0.07,
      0,
      doughMaterial
    );
  }

  // Control panel
  box(
    group,
    0.3,
    0.25,
    0.08,
    0.65,
    1.35,
    0,
    dark
  );

  return group;
}

// -----------------------------------------
// 5. WOOD-FIRED PIZZA OVEN
// -----------------------------------------

function createOven() {
  const group = new THREE.Group();
  group.name = 'wood-fired-oven';

  // Brick base
  box(
    group,
    1.7,
    0.8,
    1.6,
    0,
    0.4,
    0,
    brick
  );

  // Dome
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(
      0.95,
      32,
      20,
      0,
      Math.PI * 2,
      0,
      Math.PI / 2
    ),
    brick
  );

  dome.position.set(0, 0.8, 0);
  dome.scale.set(1, 1.2, 0.9);

  dome.castShadow = true;
  dome.receiveShadow = true;

  group.add(dome);

  // Dark oven entrance
  box(
    group,
    0.85,
    0.55,
    0.06,
    0,
    1.02,
    0.83,
    dark
  );

  // Entrance arch
  const arch = new THREE.Mesh(
    new THREE.TorusGeometry(
      0.43,
      0.09,
      12,
      32,
      Math.PI
    ),
    brick
  );

  arch.position.set(0, 1.28, 0.86);
  group.add(arch);

  // Fire glow
  box(
    group,
    0.55,
    0.08,
    0.08,
    0,
    0.83,
    0.88,
    fireMaterial
  );

  // Chimney
  cylinder(
    group,
    0.2,
    0.7,
    0.4,
    2.0,
    -0.25,
    dark
  );

  return group;
}

// -----------------------------------------
// EXPORT ALL MODELS TO GLB
// -----------------------------------------

const models = {
  'counter.glb': createCounter(),
  'conveyor.glb': createConveyor(),
  'robot-arm.glb': createRobot(),
  'dough-dispenser.glb': createDispenser(),
  'pizza-oven.glb': createOven()
};

const exporter = new GLTFExporter();

for (const [filename, model] of Object.entries(models)) {

  const result = await exporter.parseAsync(
    model,
    {
      binary: true,
      onlyVisible: true
    }
  );

  if (!(result instanceof ArrayBuffer)) {
    throw new Error(
      `Expected binary GLB output for ${filename}`
    );
  }

  await writeFile(
    `${output}/${filename}`,
    Buffer.from(result)
  );

  console.log(`Created: ${filename}`);
}

console.log(
  'All VIS03 GLB models generated successfully!'
);
