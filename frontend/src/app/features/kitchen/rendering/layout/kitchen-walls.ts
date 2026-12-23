import {
  BoxGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
} from 'three';

import type {
  KitchenConfiguration,
  KitchenWallOpening,
  WallFinish,
  WallSide,
} from '../../models/kitchen-config.model';
import { cloneWithTiling } from '../assembly-line/assembly-pbr-materials';
import { loadKitchenWallPalette } from '../materials/kitchen-wall-materials';

export const KITCHEN_WALL_THICKNESS = 0.12;

export interface KitchenWallsResult {
  group: Group;
}

export async function createKitchenWalls(
  config: KitchenConfiguration,
): Promise<KitchenWallsResult> {
  const { width, depth, height } = config.dimensions;

  const palette = await loadKitchenWallPalette(config.environment?.walls);

  const walls = new Group();
  walls.name = 'kitchen-walls';

  const thickness = KITCHEN_WALL_THICKNESS;
  const surfaceOffset = 0.002;

  const structureMaterial = cloneWithTiling(palette.painted, 2, 2);


  function createWallBrickMaterial(
    totalWallWidth: number,
    totalWallHeight: number,
  ): MeshStandardMaterial {
    const totalRepeatU = Math.max(1.5, totalWallWidth * 0.55);
    const totalRepeatV = Math.max(1.2, totalWallHeight * 0.45);
    return cloneWithTiling(palette.brick, totalRepeatU, totalRepeatV);
  }

  function createWallPaintedMaterial(
    totalWallWidth: number,
    totalWallHeight: number,
  ): MeshStandardMaterial {
    return cloneWithTiling(
      palette.painted,
      Math.max(1, totalWallWidth * 0.35),
      Math.max(1, totalWallHeight * 0.32),
    );
  }

  // Map UVs across the whole wall to align brick rows around openings.
  function createWallSurface(
    surfaceMaterial: MeshStandardMaterial,
    panelWidth: number,
    panelHeight: number,
    uCenter: number,
    zCenter: number,
    totalWallWidth: number,
    totalWallHeight: number,
    interiorSide: 1 | -1,
  ): Mesh {
    const geometry = new PlaneGeometry(panelWidth, panelHeight);
    const pos = geometry.attributes['position'];
    const uv = geometry.attributes['uv'];

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);

      const uOnWall = uCenter + vx;
      const zOnWall = interiorSide === 1 ? zCenter - vy : zCenter + vy;

      const uNorm = (uOnWall + totalWallWidth / 2) / totalWallWidth;
      const vNorm = interiorSide === 1 ? 1 - zOnWall / totalWallHeight : zOnWall / totalWallHeight;

      uv.setXY(i, uNorm, vNorm);
    }

    uv.needsUpdate = true;

    const surface = new Mesh(geometry, surfaceMaterial);
    surface.rotation.x = interiorSide === -1 ? Math.PI / 2 : -Math.PI / 2;
    surface.receiveShadow = true;

    return surface;
  }

  function createDoorAssembly(
    opening: KitchenWallOpening,
    doorCenterU: number,
    doorWidth: number,
    doorHeight: number,
    sillZ: number,
    interiorSide: 1 | -1,
    index: number,
  ): Group {
    const frameMaterial = new MeshStandardMaterial({
      color: 0x26292e,
      roughness: 0.4,
      metalness: 0.75,
    });

    const doorLeafMaterial = new MeshStandardMaterial({
      color: 0x7a5234,
      roughness: 0.65,
      metalness: 0.05,
    });

    const steelHardwareMaterial = new MeshStandardMaterial({
      color: 0xc9ced2,
      roughness: 0.3,
      metalness: 0.85,
    });

    const visionGlassMaterial = new MeshStandardMaterial({
      color: 0xd5e6f2,
      roughness: 0.15,
      metalness: 0.1,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      side: DoubleSide,
    });

    const doorGroup = new Group();
    doorGroup.name = opening.id ?? (index === 0 ? 'kitchen-door' : `kitchen-door-${index + 1}`);

    const frameThickness = 0.055;
    const frameDepth = thickness + 0.024;
    const headZ = sillZ + doorHeight;

    const topFrame = new Mesh(
      new BoxGeometry(doorWidth, frameDepth, frameThickness),
      frameMaterial,
    );
    topFrame.position.set(doorCenterU, 0, headZ - frameThickness / 2);
    topFrame.castShadow = true;
    topFrame.receiveShadow = true;
    doorGroup.add(topFrame);

    for (const side of [-1, 1]) {
      const jamb = new Mesh(
        new BoxGeometry(frameThickness, frameDepth, doorHeight - frameThickness),
        frameMaterial,
      );
      jamb.position.set(
        doorCenterU + side * (doorWidth / 2 - frameThickness / 2),
        0,
        sillZ + (doorHeight - frameThickness) / 2,
      );
      jamb.castShadow = true;
      jamb.receiveShadow = true;
      doorGroup.add(jamb);
    }

    const innerWidth = doorWidth - frameThickness * 2;
    const threshold = new Mesh(
      new BoxGeometry(innerWidth, thickness + 0.02, 0.012),
      steelHardwareMaterial,
    );
    threshold.position.set(doorCenterU, 0, sillZ + 0.006);
    threshold.receiveShadow = true;
    doorGroup.add(threshold);

    const leafWidth = innerWidth - 0.008;
    const leafHeight = doorHeight - frameThickness - 0.014;
    const leafThickness = 0.048;
    const leafCenterZ = sillZ + 0.012 + leafHeight / 2;
    const leafCenterY = interiorSide * 0.008;

    const leaf = new Mesh(new BoxGeometry(leafWidth, leafThickness, leafHeight), doorLeafMaterial);
    leaf.name = 'kitchen-door-leaf';
    leaf.position.set(doorCenterU, leafCenterY, leafCenterZ);
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    doorGroup.add(leaf);

    const interiorFaceY = leafCenterY + interiorSide * (leafThickness / 2);

    const kickplateHeight = 0.24;
    const kickplate = new Mesh(
      new BoxGeometry(leafWidth * 0.92, 0.004, kickplateHeight),
      steelHardwareMaterial,
    );
    kickplate.position.set(
      doorCenterU,
      interiorFaceY + interiorSide * 0.002,
      sillZ + 0.02 + kickplateHeight / 2,
    );
    kickplate.receiveShadow = true;
    doorGroup.add(kickplate);

    const visionW = 0.24;
    const visionH = 0.5;
    const visionZ = sillZ + Math.min(1.62, leafHeight - 0.42);
    const visionBorder = 0.022;

    const visionTop = new Mesh(
      new BoxGeometry(visionW + visionBorder * 2, 0.01, visionBorder),
      frameMaterial,
    );
    visionTop.position.set(
      doorCenterU,
      interiorFaceY + interiorSide * 0.004,
      visionZ + visionH / 2 + visionBorder / 2,
    );
    doorGroup.add(visionTop);

    const visionBottom = new Mesh(
      new BoxGeometry(visionW + visionBorder * 2, 0.01, visionBorder),
      frameMaterial,
    );
    visionBottom.position.set(
      doorCenterU,
      interiorFaceY + interiorSide * 0.004,
      visionZ - visionH / 2 - visionBorder / 2,
    );
    doorGroup.add(visionBottom);

    for (const side of [-1, 1]) {
      const visionSide = new Mesh(new BoxGeometry(visionBorder, 0.01, visionH), frameMaterial);
      visionSide.position.set(
        doorCenterU + side * (visionW / 2 + visionBorder / 2),
        interiorFaceY + interiorSide * 0.004,
        visionZ,
      );
      doorGroup.add(visionSide);
    }

    const visionPane = new Mesh(new PlaneGeometry(visionW, visionH), visionGlassMaterial);
    visionPane.rotation.x = interiorSide === -1 ? Math.PI / 2 : -Math.PI / 2;
    visionPane.position.set(doorCenterU, interiorFaceY + interiorSide * 0.002, visionZ);
    doorGroup.add(visionPane);

    const handleU = doorCenterU + leafWidth / 2 - 0.085;
    const handleZ = sillZ + 1.02;

    const escutcheon = new Mesh(new BoxGeometry(0.036, 0.006, 0.16), steelHardwareMaterial);
    escutcheon.position.set(handleU, interiorFaceY + interiorSide * 0.003, handleZ);
    doorGroup.add(escutcheon);

    const handleSpindle = new Mesh(new BoxGeometry(0.018, 0.038, 0.018), steelHardwareMaterial);
    handleSpindle.position.set(handleU, interiorFaceY + interiorSide * 0.022, handleZ + 0.03);
    doorGroup.add(handleSpindle);

    const handleLever = new Mesh(new BoxGeometry(0.115, 0.014, 0.02), steelHardwareMaterial);
    handleLever.position.set(handleU - 0.048, interiorFaceY + interiorSide * 0.042, handleZ + 0.03);
    handleLever.castShadow = true;
    doorGroup.add(handleLever);

    const hingeU = doorCenterU - leafWidth / 2 + 0.006;
    for (const hingeOffsetZ of [0.38, leafHeight - 0.34]) {
      const hinge = new Mesh(new BoxGeometry(0.014, 0.016, 0.09), steelHardwareMaterial);
      hinge.position.set(hingeU, interiorFaceY + interiorSide * 0.006, sillZ + hingeOffsetZ);
      doorGroup.add(hinge);
    }

    return doorGroup;
  }

  function createWindowAssembly(
    opening: KitchenWallOpening,
    uCenter: number,
    winWidth: number,
    winHeight: number,
    sillZ: number,
    interiorSide: 1 | -1,
    index: number,
  ): Group {
    const frameMaterial = new MeshStandardMaterial({
      color: 0x26292e,
      roughness: 0.4,
      metalness: 0.75,
    });

    const sillMaterial = new MeshStandardMaterial({
      color: 0xb8bec4,
      roughness: 0.35,
      metalness: 0.8,
    });

    const glassMaterial = new MeshStandardMaterial({
      color: 0xdff2ff,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      side: DoubleSide,
    });

    const winGroup = new Group();
    winGroup.name = opening.id ?? `kitchen-window-${index + 1}`;
    const headZ = sillZ + winHeight;
    const zCenter = sillZ + winHeight / 2;

    const frameThickness = 0.055;
    const frameDepth = thickness + 0.015;
    const mullionThickness = 0.032;

    const topBar = new Mesh(new BoxGeometry(winWidth, frameDepth, frameThickness), frameMaterial);
    topBar.position.set(uCenter, 0, headZ - frameThickness / 2);
    topBar.castShadow = true;
    topBar.receiveShadow = true;
    winGroup.add(topBar);

    const bottomBar = new Mesh(
      new BoxGeometry(winWidth, frameDepth, frameThickness),
      frameMaterial,
    );
    bottomBar.position.set(uCenter, 0, sillZ + frameThickness / 2);
    bottomBar.castShadow = true;
    bottomBar.receiveShadow = true;
    winGroup.add(bottomBar);

    for (const side of [-1, 1]) {
      const jamb = new Mesh(
        new BoxGeometry(frameThickness, frameDepth, winHeight - frameThickness * 2),
        frameMaterial,
      );
      jamb.position.set(uCenter + side * (winWidth / 2 - frameThickness / 2), 0, zCenter);
      jamb.castShadow = true;
      jamb.receiveShadow = true;
      winGroup.add(jamb);
    }

    const sillLedge = new Mesh(
      new BoxGeometry(winWidth + 0.06, thickness + 0.04, 0.028),
      sillMaterial,
    );
    sillLedge.position.set(uCenter, interiorSide * 0.015, sillZ + 0.014);
    sillLedge.castShadow = true;
    sillLedge.receiveShadow = true;
    winGroup.add(sillLedge);

    const verticalMullion = new Mesh(
      new BoxGeometry(mullionThickness, frameDepth * 0.7, winHeight - frameThickness * 2),
      frameMaterial,
    );
    verticalMullion.position.set(uCenter, 0, zCenter);
    verticalMullion.castShadow = true;
    verticalMullion.receiveShadow = true;
    winGroup.add(verticalMullion);

    const horizontalTransom = new Mesh(
      new BoxGeometry(winWidth - frameThickness * 2, frameDepth * 0.7, mullionThickness),
      frameMaterial,
    );
    horizontalTransom.position.set(uCenter, 0, zCenter + winHeight * 0.08);
    horizontalTransom.castShadow = true;
    horizontalTransom.receiveShadow = true;
    winGroup.add(horizontalTransom);

    const glass = new Mesh(
      new PlaneGeometry(winWidth - frameThickness * 2, winHeight - frameThickness * 2),
      glassMaterial,
    );
    glass.rotation.x = interiorSide === -1 ? Math.PI / 2 : -Math.PI / 2;
    glass.position.set(uCenter, 0, zCenter);
    glass.castShadow = false;
    glass.receiveShadow = false;
    winGroup.add(glass);

    return winGroup;
  }

  function buildWall(
    side: WallSide,
    wallWidth: number,
    wallHeight: number,
    x: number,
    y: number,
    rotationZ: number,
    interiorSide: 1 | -1,
  ): void {
    const sideConfig = config.environment?.walls?.[side];
    const finish: WallFinish = sideConfig?.finish ?? 'brick';
    const rawOpenings = sideConfig?.openings ?? [];

    const wall = new Group();
    wall.name = `${side}-${finish}-wall`;

    const surfaceMaterial =
      finish === 'brick'
        ? createWallBrickMaterial(wallWidth, wallHeight)
        : createWallPaintedMaterial(wallWidth, wallHeight);

    const uStart = -wallWidth / 2;
    const uEnd = wallWidth / 2;

    const addWallSegment = (segName: string, u0: number, u1: number, z0: number, z1: number) => {
      const segW = u1 - u0;
      const segH = z1 - z0;
      if (segW <= 0.001 || segH <= 0.001) {
        return;
      }

      const uCenter = (u0 + u1) / 2;
      const zCenter = (z0 + z1) / 2;

      const block = new Mesh(new BoxGeometry(segW, thickness, segH), structureMaterial);
      block.name = `${segName}-structure`;
      block.position.set(uCenter, 0, zCenter);
      block.castShadow = true;
      block.receiveShadow = true;
      wall.add(block);

      const face = createWallSurface(
        surfaceMaterial,
        segW,
        segH,
        uCenter,
        zCenter,
        wallWidth,
        wallHeight,
        interiorSide,
      );
      face.name = `${segName}-${finish}`;
      face.position.set(uCenter, interiorSide * (thickness / 2 + surfaceOffset), zCenter);
      wall.add(face);
    };

    const sortedOpenings = [...rawOpenings].sort((a, b) => a.offset - b.offset);

    let cursorU = uStart;
    let doorCount = 0;
    let windowCount = 0;

    sortedOpenings.forEach((opening, idx) => {
      const openW = Math.min(wallWidth - 0.1, Math.max(0.2, opening.width));
      const sillZ = Math.max(0, Math.min(wallHeight - 0.25, opening.sillZ));
      const openH = Math.min(wallHeight - sillZ - 0.05, Math.max(0.2, opening.height));
      const headZ = sillZ + openH;

      const minAllowedCenter = cursorU + openW / 2;
      const maxAllowedCenter = uEnd - openW / 2;
      if (minAllowedCenter > maxAllowedCenter) {
        return;
      }

      const centerU = Math.min(Math.max(opening.offset, minAllowedCenter), maxAllowedCenter);
      const minU = centerU - openW / 2;
      const maxU = centerU + openW / 2;

      addWallSegment(`pier-${idx}`, cursorU, minU, 0, wallHeight);
      addWallSegment(`opening-${idx}-sill`, minU, maxU, 0, sillZ);
      addWallSegment(`opening-${idx}-header`, minU, maxU, headZ, wallHeight);

      if (opening.type === 'door') {
        wall.add(
          createDoorAssembly(opening, centerU, openW, openH, sillZ, interiorSide, doorCount++),
        );
      } else {
        wall.add(
          createWindowAssembly(opening, centerU, openW, openH, sillZ, interiorSide, windowCount++),
        );
      }

      cursorU = maxU;
    });

    addWallSegment('pier-end', cursorU, uEnd, 0, wallHeight);

    wall.position.set(x, y, 0);
    wall.rotation.z = rotationZ;
    wall.userData['isKitchenWall'] = true;
    wall.userData['wallFinish'] = finish;

    walls.add(wall);
  }

  buildWall('back', width, height, 0, depth / 2 - thickness / 2, 0, -1);

  buildWall('left', depth, height, -width / 2 + thickness / 2, 0, -Math.PI / 2, 1);

  buildWall('right', depth, height, width / 2 - thickness / 2, 0, Math.PI / 2, 1);

  buildWall('front', width, height, 0, -depth / 2 + thickness / 2, 0, 1);

  const ceilingMaterial = new MeshStandardMaterial({
    color: 0xf6f3ee,
    roughness: 0.92,
    metalness: 0,
  });
  const slab = new Mesh(new BoxGeometry(width, depth, 0.08), ceilingMaterial);
  slab.name = 'ceiling';
  slab.position.set(0, 0, height - 0.04);
  slab.receiveShadow = true;
  slab.castShadow = true;
  walls.add(slab);

  walls.add(createCeilingLights(width, depth, height));

  return { group: walls };
}

function createCeilingLights(width: number, depth: number, height: number): Group {
  const lights = new Group();
  lights.name = 'ceiling-lights';

  const housingMaterial = new MeshStandardMaterial({
    color: 0x2b2e31,
    roughness: 0.45,
    metalness: 0.75,
  });
  const capMaterial = new MeshStandardMaterial({
    color: 0xb9bec2,
    roughness: 0.35,
    metalness: 0.85,
  });
  const diffuserMaterial = new MeshStandardMaterial({
    color: 0xfffaf0,
    emissive: 0xfff3dc,
    emissiveIntensity: 2.4,
    roughness: 0.6,
  });

  const stripLength = 1.3;
  const stripWidth = 0.075;
  const housingHeight = 0.045;
  const pitch = 0.16;
  const housingGeometry = new BoxGeometry(stripWidth, stripLength, housingHeight);
  const diffuserGeometry = new BoxGeometry(stripWidth - 0.016, stripLength - 0.04, 0.006);
  const capGeometry = new BoxGeometry(stripWidth + 0.006, 0.02, housingHeight + 0.004);

  const ceilingUnderside = height - 0.08;
  const columns = [-width * 0.34, 0, width * 0.34];
  const rows = [-depth * 0.3, 0, depth * 0.3];

  for (const clusterX of columns) {
    for (const clusterY of rows) {
      const cluster = new Group();
      cluster.name = 'ceiling-light-cluster';
      cluster.position.set(clusterX, clusterY, 0);

      for (const lane of [-1, 0, 1]) {
        const strip = new Group();
        strip.name = 'ceiling-light';
        strip.position.set(lane * pitch, 0, ceilingUnderside - housingHeight / 2);

        const housing = new Mesh(housingGeometry, housingMaterial);
        strip.add(housing);

        const diffuser = new Mesh(diffuserGeometry, diffuserMaterial);
        diffuser.position.z = -housingHeight / 2;
        strip.add(diffuser);

        for (const side of [-1, 1]) {
          const cap = new Mesh(capGeometry, capMaterial);
          cap.position.y = side * (stripLength / 2 + 0.008);
          strip.add(cap);
        }

        strip.traverse((object) => {
          object.castShadow = false;
          object.receiveShadow = false;
        });
        cluster.add(strip);
      }

      lights.add(cluster);
    }
  }

  return lights;
}
