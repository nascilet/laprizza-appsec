import {
  AmbientLight,
  Color,
  DirectionalLight,
  HemisphereLight,
  Light,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Scene,
  SpotLight,
  Vector3,
} from 'three';
import type {
  KitchenEnvironment,
  KitchenDimensions,
  WallSide,
} from '../../models/kitchen-config.model';

export type ExteriorWeatherMode = 'Day' | 'Cloudy' | 'Night';

export interface ExteriorPresetConfig {
  windowColor: string;
  windowIntensity: number;
  windowAmbientIntensity: number;
  elevationDeg: number;
  azimuthDeg: number;
  ambientColor: string;
  ambientIntensity: number;
  // The scene behind the windows until (or without) its street photo.
  sceneBackground: string;
}

// What is seen through the windows: the weather, and the colour and
// strength (1 as preset, 0 off) of the window light.
export interface ExteriorView {
  mode: ExteriorWeatherMode;
  color: string;
  brightness: number;
}

interface WindowLightAnchor {
  x: number;
  y: number;
  z: number;
  side: WallSide;
}

// The sun through the windows (windowIntensity) well above their soft fill
// (windowAmbientIntensity), so its patch and shadows on the floor stand out
// and follow the sun angle; overcast, the fill weighs more.
export const EXTERIOR_PRESETS: Record<ExteriorWeatherMode, ExteriorPresetConfig> = {
  Day: {
    windowColor: '#fff1d0',
    windowIntensity: 8.0,
    windowAmbientIntensity: 4.5,
    elevationDeg: 18,
    azimuthDeg: -8,
    ambientColor: '#fff8ee',
    ambientIntensity: 0.08,
    sceneBackground: '#ece4da',
  },
  Cloudy: {
    windowColor: '#cfe0f5',
    windowIntensity: 3.2,
    windowAmbientIntensity: 5.0,
    elevationDeg: 24,
    azimuthDeg: 0,
    ambientColor: '#dce6f2',
    ambientIntensity: 0.1,
    sceneBackground: '#dfe4ea',
  },
  Night: {
    windowColor: '#6d92ff',
    windowIntensity: 2.4,
    windowAmbientIntensity: 1.6,
    elevationDeg: 15,
    azimuthDeg: 10,
    ambientColor: '#1a2440',
    ambientIntensity: 0.04,
    sceneBackground: '#181d2c',
  },
};

const BASE_ENVIRONMENT_INTENSITY = 0.12;
const BLACKOUT_AMBIENT_INTENSITY = 0.03;
const BLACKOUT_ENVIRONMENT_INTENSITY = 0.015;
const MAX_SPOTLIGHT_ANGLE = 1.15;
// Each of the 9 ceiling fixtures (candela): bright enough to light a working
// kitchen evenly at night, with the window light by day.
const DEFAULT_CEILING_SPOT_INTENSITY = 24;
const UNLIT_DIFFUSER_COLOR = new Color(0x55585c);

function hasAncestorNamed(object: Object3D, targetName: string): boolean {
  let current: Object3D | null = object;
  while (current) {
    if (current.name === targetName) {
      return true;
    }
    current = current.parent;
  }
  return false;
}

export interface KitchenLightingLayout {
  dimensions: KitchenDimensions;
  environment?: Pick<KitchenEnvironment, 'walls'>;
}

function isKitchenLightingLayout(
  value: KitchenLightingLayout | KitchenDimensions,
): value is KitchenLightingLayout {
  return 'dimensions' in value;
}

export class KitchenLights {
  public windowLight!: DirectionalLight;

  public windowAmbientLights: SpotLight[] = [];

  public ambientLight!: AmbientLight;

  public ceilingSpotLights: SpotLight[] = [];

  public ceilingBounceLight!: HemisphereLight;

  public hemisphereLight!: HemisphereLight;

  // The fire light of each oven, in oven order.
  public readonly ovenFireLights: Light[] = [];

  public exteriorMode: ExteriorWeatherMode = 'Day';

  public exteriorEnabled = true;

  public sunElevationDeg = EXTERIOR_PRESETS.Day.elevationDeg;

  public sunAzimuthDeg = EXTERIOR_PRESETS.Day.azimuthDeg;

  private exteriorIntensityScale = 1;

  private readonly dimensions: KitchenDimensions;
  private readonly config?: KitchenLightingLayout;
  private readonly windowAnchors: WindowLightAnchor[] = [];

  private exteriorVisualListeners: Array<(preset: ExteriorPresetConfig) => void> = [];
  private exteriorViewListeners: Array<(view: ExteriorView) => void> = [];

  constructor(
    private readonly scene: Scene,
    configOrDimensions?: KitchenLightingLayout | KitchenDimensions,
  ) {
    if (configOrDimensions && isKitchenLightingLayout(configOrDimensions)) {
      this.config = configOrDimensions;
      this.dimensions = configOrDimensions.dimensions;
    } else {
      this.dimensions = configOrDimensions ?? { width: 10, depth: 8, height: 3 };
    }

    this.buildLights();
  }

  public get spotLight(): SpotLight {
    return this.ceilingSpotLights[4] ?? this.ceilingSpotLights[0];
  }

  private resolveWindowAnchors(): WindowLightAnchor[] {
    const { width, depth } = this.dimensions;
    const inset = 0.28;
    const sides: WallSide[] = ['front', 'back', 'left', 'right'];
    const anchors: WindowLightAnchor[] = [];

    for (const side of sides) {
      const openings = this.config?.environment?.walls?.[side]?.openings ?? [];

      for (const opening of openings) {
        if (opening.type !== 'window') {
          continue;
        }

        const z = opening.sillZ + opening.height / 2;

        if (side === 'front') {
          anchors.push({ x: opening.offset, y: -depth / 2 + inset, z, side });
        } else if (side === 'back') {
          anchors.push({ x: opening.offset, y: depth / 2 - inset, z, side });
        } else if (side === 'left') {
          anchors.push({ x: -width / 2 + inset, y: -opening.offset, z, side });
        } else {
          anchors.push({ x: width / 2 - inset, y: opening.offset, z, side });
        }
      }
    }

    return anchors;
  }

  private buildLights(): void {
    const day = EXTERIOR_PRESETS.Day;
    const { width, depth, height } = this.dimensions;

    this.windowLight = new DirectionalLight(day.windowColor, day.windowIntensity);
    this.windowLight.name = 'window-directional-light';
    this.windowLight.target.position.set(0, 0.5, 0.35);
    this.windowLight.castShadow = true;
    this.windowLight.shadow.mapSize.width = 2048;
    this.windowLight.shadow.mapSize.height = 2048;
    this.windowLight.shadow.camera.near = 1;
    this.windowLight.shadow.camera.far = 28;
    this.windowLight.shadow.camera.left = -7;
    this.windowLight.shadow.camera.right = 7;
    this.windowLight.shadow.camera.top = 7;
    this.windowLight.shadow.camera.bottom = -7;
    this.windowLight.shadow.bias = -0.0003;
    this.windowLight.shadow.normalBias = 0.015;

    this.scene.add(this.windowLight);
    this.scene.add(this.windowLight.target);

    this.windowAnchors.push(...this.resolveWindowAnchors());

    this.windowAmbientLights = this.windowAnchors.map((anchor, index) => {
      const fill = new SpotLight(day.windowColor, day.windowAmbientIntensity);
      fill.name = `window-ambient-light-${index + 1}`;
      fill.position.set(anchor.x, anchor.y, anchor.z);
      fill.angle = Math.PI / 3;
      fill.penumbra = 1.0;
      fill.decay = 1.0;
      fill.distance = 0;

      fill.castShadow = true;
      fill.shadow.mapSize.width = 1024;
      fill.shadow.mapSize.height = 1024;
      fill.shadow.camera.near = 0.25;
      fill.shadow.camera.far = 18;
      fill.shadow.bias = -0.0005;
      fill.shadow.normalBias = 0.02;

      this.scene.add(fill);
      this.scene.add(fill.target);
      return fill;
    });

    this.setWindowLightAngles(day.elevationDeg, day.azimuthDeg);

    this.ambientLight = new AmbientLight(day.ambientColor, day.ambientIntensity);
    this.ambientLight.name = 'ambient-light';
    this.scene.add(this.ambientLight);

    this.hemisphereLight = new HemisphereLight(0xffe9d2, 0x5f5750, 0.25);
    this.hemisphereLight.position.set(0, 0, 6);
    this.hemisphereLight.name = 'hemisphere-light';
    this.scene.add(this.hemisphereLight);

    const columns = [-width * 0.34, 0, width * 0.34];
    const rows = [-depth * 0.3, 0, depth * 0.3];
    const fixtureBottomZ = Math.max(0.5, height - 0.14);

    let fixtureIndex = 0;
    for (const clusterX of columns) {
      for (const clusterY of rows) {
        const fixtureSpot = new SpotLight(0xfff2e0, DEFAULT_CEILING_SPOT_INTENSITY);
        fixtureSpot.name = `ceiling-spotlight-${fixtureIndex + 1}`;
        fixtureSpot.position.set(clusterX, clusterY, fixtureBottomZ);
        fixtureSpot.target.position.set(clusterX, clusterY, 0);
        fixtureSpot.angle = Math.PI / 3.4;
        fixtureSpot.penumbra = 0.55;
        fixtureSpot.decay = 2;
        fixtureSpot.distance = height + 3;

        fixtureSpot.castShadow = false;
        fixtureSpot.shadow.mapSize.width = 1024;
        fixtureSpot.shadow.mapSize.height = 1024;
        fixtureSpot.shadow.camera.near = 0.25;
        fixtureSpot.shadow.camera.far = height + 3;
        fixtureSpot.shadow.bias = -0.0003;
        fixtureSpot.shadow.normalBias = 0.025;
        fixtureSpot.shadow.radius = 2;

        this.scene.add(fixtureSpot);
        this.scene.add(fixtureSpot.target);
        this.ceilingSpotLights.push(fixtureSpot);
        fixtureIndex++;
      }
    }

    this.ceilingBounceLight = new HemisphereLight(0xfff2e0, 0xc9beae, 0.4);
    this.ceilingBounceLight.position.set(0, 0, height);
    this.ceilingBounceLight.name = 'ceiling-bounce-light';
    this.scene.add(this.ceilingBounceLight);

    this.updateCeilingBounce();
    this.applyExteriorIntensities();
  }

  private updateCeilingBounce(): void {
    const primary = this.ceilingSpotLights[0];
    if (!primary || !this.ceilingBounceLight) {
      return;
    }

    const ceilingOn =
      this.ceilingSpotLights.some((light) => light.visible) && primary.intensity > 0;
    this.ceilingBounceLight.visible = ceilingOn;

    if (!ceilingOn) {
      this.ceilingBounceLight.intensity = 0;
      return;
    }

    const intensityFactor = primary.intensity / 32;
    const angleFactor = 0.5 + 0.5 * (primary.angle / MAX_SPOTLIGHT_ANGLE);

    this.ceilingBounceLight.intensity = Math.min(1.15, intensityFactor * angleFactor);
    this.ceilingBounceLight.color.copy(primary.color);
    this.ceilingBounceLight.groundColor.copy(primary.color).multiplyScalar(0.78);
  }

  // Alternate exterior and ceiling shadows to stay within WebGL texture limits.
  // At night the ceiling lights the kitchen, so they cast the shadows; the
  // faint moonlight through the windows does not.
  private syncShadowCastingState(): void {
    const ceilingOn = this.ceilingSpotLights.some((light) => light.visible && light.intensity > 0);
    const hasExteriorWindows = this.exteriorEnabled && this.windowAnchors.length > 0;
    const night = this.exteriorMode === 'Night';
    const exteriorCastsShadows = hasExteriorWindows && !(night && ceilingOn);

    this.windowLight.castShadow = exteriorCastsShadows;
    for (const fill of this.windowAmbientLights) {
      fill.castShadow = exteriorCastsShadows;
    }

    const ceilingCastsShadows = ceilingOn && !exteriorCastsShadows;
    for (const spot of this.ceilingSpotLights) {
      spot.castShadow = ceilingCastsShadows;
    }
  }

  private applyExteriorIntensities(): void {
    const preset = EXTERIOR_PRESETS[this.exteriorMode];
    const scale = this.exteriorIntensityScale;
    const hasExteriorWindows = this.exteriorEnabled && this.windowAnchors.length > 0;

    this.windowLight.visible = hasExteriorWindows;
    this.windowLight.intensity = hasExteriorWindows ? preset.windowIntensity * scale : 0;

    for (const fill of this.windowAmbientLights) {
      fill.visible = hasExteriorWindows;
      fill.intensity = hasExteriorWindows ? preset.windowAmbientIntensity * scale : 0;
    }

    this.ambientLight.visible = true;
    this.ambientLight.intensity = hasExteriorWindows
      ? preset.ambientIntensity * scale
      : BLACKOUT_AMBIENT_INTENSITY;

    this.syncShadowCastingState();
  }

  public addOvenFireLight(light: Light): void {
    if (!this.ovenFireLights.includes(light)) {
      this.ovenFireLights.push(light);
    }
    this.syncEmissiveState();
  }

  public syncEmissiveState(): void {
    const primarySpot = this.ceilingSpotLights[0];
    const spotIntensity = primarySpot ? primarySpot.intensity : 0;
    const ceilingActive =
      this.ceilingSpotLights.some((light) => light.visible) && spotIntensity > 0;
    const ceilingBrightnessFactor = ceilingActive
      ? Math.min(1.6, spotIntensity / DEFAULT_CEILING_SPOT_INTENSITY)
      : 0;
    const ceilingColorBlend = ceilingActive
      ? Math.min(1, spotIntensity / DEFAULT_CEILING_SPOT_INTENSITY)
      : 0;

    const hasExteriorWindows = this.exteriorEnabled && this.windowAnchors.length > 0;
    // Without fire lights (no oven loaded yet) the ovens keep their glow.
    const ovenOn = this.ovenFireLights.length === 0 || this.ovenFireLights.some((light) => light.visible);
    const allLightsOff =
      !hasExteriorWindows &&
      !ceilingActive &&
      !this.hemisphereLight.visible &&
      !this.ovenFireLights.some((light) => light.visible);

    this.scene.environmentIntensity = allLightsOff
      ? BLACKOUT_ENVIRONMENT_INTENSITY
      : BASE_ENVIRONMENT_INTENSITY;

    this.scene.traverse((object) => {
      if (!(object instanceof Mesh)) {
        return;
      }

      const materials = Array.isArray(object.material) ? object.material : [object.material];

      const isCeilingLight = hasAncestorNamed(object, 'ceiling-lights');
      const isOvenPart = hasAncestorNamed(object, 'wood-fired-oven');

      for (const material of materials) {
        if (!(material instanceof MeshStandardMaterial)) {
          continue;
        }

        if (
          material.userData['baseEmissiveIntensity'] === undefined &&
          material.emissiveIntensity > 0 &&
          material.emissive.getHex() !== 0
        ) {
          material.userData['baseEmissiveIntensity'] = material.emissiveIntensity;
        }

        const baseEmissive = material.userData['baseEmissiveIntensity'] as number | undefined;
        if (baseEmissive === undefined) {
          continue;
        }

        if (isCeilingLight) {
          material.emissiveIntensity = baseEmissive * ceilingBrightnessFactor;
          if (primarySpot && ceilingActive) {
            material.emissive.copy(primarySpot.color);
            material.color.copy(UNLIT_DIFFUSER_COLOR).lerp(primarySpot.color, ceilingColorBlend);
          } else {
            material.color.copy(UNLIT_DIFFUSER_COLOR);
          }
          continue;
        }

        const shouldGlow = isOvenPart ? ovenOn && !allLightsOff : !allLightsOff;
        material.emissiveIntensity = shouldGlow ? baseEmissive : 0;
      }
    });
  }

  public setSpotLightsColor(hex: string): void {
    for (const spot of this.ceilingSpotLights) {
      spot.color.set(hex);
    }
    this.updateCeilingBounce();
    this.syncEmissiveState();
  }

  public setSpotLightsIntensity(intensity: number): void {
    for (const spot of this.ceilingSpotLights) {
      spot.intensity = intensity;
    }
    this.updateCeilingBounce();
    this.syncShadowCastingState();
    this.syncEmissiveState();
  }

  public setSpotLightsAngle(angle: number): void {
    const clampedAngle = Math.max(0.1, Math.min(MAX_SPOTLIGHT_ANGLE, angle));
    for (const spot of this.ceilingSpotLights) {
      spot.angle = clampedAngle;
    }
    this.updateCeilingBounce();
  }

  public setSpotLightsPenumbra(penumbra: number): void {
    for (const spot of this.ceilingSpotLights) {
      spot.penumbra = penumbra;
    }
  }

  public setSpotLightsEnabled(enabled: boolean): void {
    for (const spot of this.ceilingSpotLights) {
      spot.visible = enabled;
    }
    this.updateCeilingBounce();
    this.syncShadowCastingState();
    this.syncEmissiveState();
  }

  public setWindowLightAngles(elevationDeg: number, azimuthDeg: number): void {
    this.sunElevationDeg = Math.max(5, Math.min(45, elevationDeg));
    this.sunAzimuthDeg = Math.max(-45, Math.min(45, azimuthDeg));

    const elRad = (this.sunElevationDeg * Math.PI) / 180;
    const azRad = (this.sunAzimuthDeg * Math.PI) / 180;
    const radius = 14;

    const target = this.windowLight.target.position;
    const dx = radius * Math.cos(elRad) * Math.sin(azRad);
    const dy = -radius * Math.cos(elRad) * Math.cos(azRad);
    const dz = radius * Math.sin(elRad);

    this.windowLight.position.set(target.x + dx, target.y + dy, target.z + dz);
    this.fitWindowShadowToKitchen();

    const reach = 4.5;
    const horizontal = Math.cos(elRad);
    const tangent = Math.sin(azRad);
    const inward = Math.cos(azRad);
    const rayZ = -Math.sin(elRad);

    this.windowAmbientLights.forEach((fill, index) => {
      const side = this.windowAnchors[index]?.side ?? 'front';
      let rayX = -horizontal * tangent;
      let rayY = horizontal * inward;

      if (side === 'back') {
        rayX = horizontal * tangent;
        rayY = -horizontal * inward;
      } else if (side === 'left') {
        rayX = horizontal * inward;
        rayY = horizontal * tangent;
      } else if (side === 'right') {
        rayX = -horizontal * inward;
        rayY = -horizontal * tangent;
      }

      fill.target.position.set(
        fill.position.x + reach * rayX,
        fill.position.y + reach * rayY,
        fill.position.z + reach * rayZ,
      );
      fill.target.updateMatrixWorld();
    });
  }

  public setAmbientAndSunColor(hex: string): void {
    this.windowLight.color.set(hex);

    for (const fill of this.windowAmbientLights) {
      fill.color.set(hex);
    }

    this.ambientLight.color.set(hex);
    this.notifyExteriorView();
  }

  public setAmbientAndSunIntensity(intensity: number): void {
    const preset = EXTERIOR_PRESETS[this.exteriorMode];
    this.exteriorIntensityScale =
      preset.windowIntensity > 0 ? intensity / preset.windowIntensity : 0;

    this.applyExteriorIntensities();
    this.syncEmissiveState();
    this.notifyExteriorView();
  }

  public setAmbientAndSunEnabled(enabled: boolean): void {
    this.exteriorEnabled = enabled;
    this.applyExteriorIntensities();
    this.syncEmissiveState();
    this.notifyExteriorView();
  }

  public applyExteriorPreset(mode: ExteriorWeatherMode): ExteriorPresetConfig {
    const preset = EXTERIOR_PRESETS[mode];
    this.exteriorMode = mode;
    this.exteriorIntensityScale = 1;

    this.windowLight.color.set(preset.windowColor);
    this.setWindowLightAngles(preset.elevationDeg, preset.azimuthDeg);

    for (const fill of this.windowAmbientLights) {
      fill.color.set(preset.windowColor);
    }

    this.ambientLight.color.set(preset.ambientColor);

    this.applyExteriorIntensities();
    this.syncEmissiveState();

    for (const listener of this.exteriorVisualListeners) {
      listener(preset);
    }
    this.notifyExteriorView();

    return preset;
  }

  // The shadow camera of the window light covers the whole room as seen from
  // the light: the corners of the room in light space give its bounds.
  private fitWindowShadowToKitchen(): void {
    const { width, depth, height } = this.dimensions;
    const camera = this.windowLight.shadow.camera;
    camera.position.copy(this.windowLight.position);
    camera.lookAt(this.windowLight.target.position);
    camera.updateMatrixWorld(true);

    const min = new Vector3(Infinity, Infinity, Infinity);
    const max = new Vector3(-Infinity, -Infinity, -Infinity);
    const corner = new Vector3();
    for (const x of [-width / 2, width / 2]) {
      for (const y of [-depth / 2, depth / 2]) {
        for (const z of [0, height]) {
          corner.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
          min.min(corner);
          max.max(corner);
        }
      }
    }

    const margin = 0.5;
    camera.left = min.x - margin;
    camera.right = max.x + margin;
    camera.bottom = min.y - margin;
    camera.top = max.y + margin;
    // The camera looks down -z: the nearest corner has the largest z.
    camera.near = Math.max(0.1, -max.z - margin);
    camera.far = -min.z + margin;
    camera.updateProjectionMatrix();
  }

  public onExteriorVisualChange(listener: (preset: ExteriorPresetConfig) => void): void {
    this.exteriorVisualListeners.push(listener);
    listener(EXTERIOR_PRESETS[this.exteriorMode]);
  }

  // Called now and on every change of the window light.
  public onExteriorViewChange(listener: (view: ExteriorView) => void): void {
    this.exteriorViewListeners.push(listener);
    listener(this.exteriorView());
  }

  private exteriorView(): ExteriorView {
    return {
      mode: this.exteriorMode,
      color: `#${this.windowLight.color.getHexString()}`,
      brightness: this.exteriorEnabled ? this.exteriorIntensityScale : 0,
    };
  }

  private notifyExteriorView(): void {
    const view = this.exteriorView();
    for (const listener of this.exteriorViewListeners) {
      listener(view);
    }
  }
}
