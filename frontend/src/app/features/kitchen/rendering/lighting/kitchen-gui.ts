import type { Light } from 'three';
import { GUI } from 'three/examples/jsm/libs/lil-gui.module.min.js';
import type { KitchenLightingLabels } from '../../application/kitchen-visualization.ports';
import { EXTERIOR_PRESETS, type ExteriorWeatherMode, KitchenLights } from './kitchen-lights';
import { MAX_FIRE_INTENSITY } from '../assembly-line/oven-fire';

type ExtraLightKey = 'hemisphereFolder' | 'ovenFireFolder';

interface ExtraLightFolder {
  key: ExtraLightKey;
  // Number shown after the title when there are several of the same kind (ovens).
  number: number | null;
  folder: GUI;
  enabled: LightController;
  color: LightController;
  intensity: LightController;
}

interface LightController {
  name(name: string): this;
  enable(enabled?: boolean): this;
  updateDisplay(): this;
}

const DEFAULT_LABELS: Required<KitchenLightingLabels> = {
  title: 'Lighting Controls',
  weatherMode: 'Time / Weather',
  sunElevation: 'Sun / Moon Angle',
  sunAzimuth: 'Horizontal Angle',
  ambientFolder: 'Ambient Light',
  spotFolder: 'Spotlight',
  hemisphereFolder: 'Hemisphere Light',
  ovenFireFolder: 'Oven Fire Light',
  enabled: 'Enabled / Disabled',
  color: 'Color',
  intensity: 'Intensity',
  angle: 'Cutoff Angle',
  penumbra: 'Penumbra',
};

export class KitchenGui {
  private gui: GUI | null = null;

  private ambientFolder!: GUI;
  private spotFolder!: GUI;

  private ambientControllers!: {
    mode: LightController;
    color: LightController;
    intensity: LightController;
    elevation: LightController;
    azimuth: LightController;
    enabled: LightController;
  };

  private spotControllers!: {
    enabled: LightController;
    color: LightController;
    intensity: LightController;
    angle: LightController;
    penumbra: LightController;
  };

  private readonly extraFolders: ExtraLightFolder[] = [];

  private labels: Required<KitchenLightingLabels> = { ...DEFAULT_LABELS };

  private dragging = false;
  private pointerOffsetX = 0;
  private pointerOffsetY = 0;

  private dragHeader: HTMLElement | null = null;

  // Told of every change made in the panel (the scene redraws its shadows).
  private readonly changeListeners: (() => void)[] = [];

  constructor(
    private readonly lights: KitchenLights,
    private readonly container?: HTMLElement,
  ) {
    this.setupGUI();
  }

  public onChange(listener: () => void): void {
    this.changeListeners.push(listener);
  }

  private setupGUI(): void {
    const labels = this.labels;

    this.gui = new GUI({
      title: labels.title,
      container: this.container,
    });
    // lil-gui reports here the changes of every folder of the panel.
    this.gui.onChange(() => this.changeListeners.forEach(listener => listener()));

    const panel = this.gui.domElement;

    panel.style.position = 'absolute';
    panel.style.top = '12px';
    panel.style.right = '12px';
    panel.style.left = 'auto';
    panel.style.zIndex = '20';
    panel.style.width = '255px';
    panel.style.maxWidth = 'calc(100% - 24px)';
    panel.style.boxSizing = 'border-box';

    panel.addEventListener('pointerdown', this.stopPanelPointer);
    panel.addEventListener('wheel', this.stopPanelWheel, {
      passive: false,
    });

    const { windowLight, spotLight } = this.lights;

    this.ambientFolder = this.gui.addFolder(labels.ambientFolder);

    const ambientParams = {
      mode: this.lights.exteriorMode,
      color: '#' + windowLight.color.getHexString(),
      intensity: windowLight.intensity,
      elevation: this.lights.sunElevationDeg,
      azimuth: this.lights.sunAzimuthDeg,
      enabled: this.lights.exteriorEnabled,
    };

    this.ambientControllers = {
      mode: this.ambientFolder
        .add(ambientParams, 'mode', ['Day', 'Cloudy', 'Night'])
        .name(labels.weatherMode)
        .onChange((mode: ExteriorWeatherMode) => {
          const preset = this.lights.applyExteriorPreset(mode);
          ambientParams.color = preset.windowColor;
          ambientParams.intensity = preset.windowIntensity;
          ambientParams.elevation = preset.elevationDeg;
          ambientParams.azimuth = preset.azimuthDeg;

          this.ambientControllers.color.updateDisplay();
          this.ambientControllers.intensity.updateDisplay();
          this.ambientControllers.elevation.updateDisplay();
          this.ambientControllers.azimuth.updateDisplay();
        }),

      color: this.ambientFolder
        .addColor(ambientParams, 'color')
        .name(labels.color)
        .onChange((value: string) => {
          this.lights.setAmbientAndSunColor(value);
        }),

      intensity: this.ambientFolder
        .add(ambientParams, 'intensity', 0.0, 10.0, 0.1)
        .name(labels.intensity)
        .onChange((value: number) => {
          this.lights.setAmbientAndSunIntensity(value);
        }),

      elevation: this.ambientFolder
        .add(ambientParams, 'elevation', 5, 45, 1)
        .name(labels.sunElevation)
        .onChange((value: number) => {
          this.lights.setWindowLightAngles(value, ambientParams.azimuth);
        }),

      azimuth: this.ambientFolder
        .add(ambientParams, 'azimuth', -45, 45, 1)
        .name(labels.sunAzimuth)
        .onChange((value: number) => {
          this.lights.setWindowLightAngles(ambientParams.elevation, value);
        }),

      enabled: this.ambientFolder
        .add(ambientParams, 'enabled')
        .name(labels.enabled)
        .onChange((enabled: boolean) => {
          this.lights.setAmbientAndSunEnabled(enabled);

          this.ambientControllers.mode.enable(enabled);
          this.ambientControllers.color.enable(enabled);
          this.ambientControllers.intensity.enable(enabled);
          this.ambientControllers.elevation.enable(enabled);
          this.ambientControllers.azimuth.enable(enabled);
        }),
    };

    this.spotFolder = this.gui.addFolder(labels.spotFolder);

    const spotParams = {
      enabled: spotLight.visible,
      color: '#' + spotLight.color.getHexString(),
      intensity: spotLight.intensity,
      angle: spotLight.angle,
      penumbra: spotLight.penumbra,
    };

    this.spotControllers = {
      color: this.spotFolder
        .addColor(spotParams, 'color')
        .name(labels.color)
        .onChange((value: string) => {
          this.lights.setSpotLightsColor(value);
        }),

      intensity: this.spotFolder
        .add(spotParams, 'intensity', 0.0, 40.0, 0.5)
        .name(labels.intensity)
        .onChange((value: number) => {
          this.lights.setSpotLightsIntensity(value);
        }),

      angle: this.spotFolder
        .add(spotParams, 'angle', 0.1, 1.15, 0.01)
        .name(labels.angle)
        .onChange((value: number) => {
          this.lights.setSpotLightsAngle(value);
        }),

      penumbra: this.spotFolder
        .add(spotParams, 'penumbra', 0.0, 1.0, 0.05)
        .name(labels.penumbra)
        .onChange((value: number) => {
          this.lights.setSpotLightsPenumbra(value);
        }),

      enabled: this.spotFolder
        .add(spotParams, 'enabled')
        .name(labels.enabled)
        .onChange((enabled: boolean) => {
          this.lights.setSpotLightsEnabled(enabled);

          this.spotControllers.color.enable(enabled);
          this.spotControllers.intensity.enable(enabled);
          this.spotControllers.angle.enable(enabled);
          this.spotControllers.penumbra.enable(enabled);
        }),
    };

    this.addLightFolder('hemisphereFolder', this.lights.hemisphereLight, 1.5, 0.05);

    this.ambientFolder.open();
    this.spotFolder.open();

    this.setupDragging();
  }

  // One folder per oven: "Oven Fire Light 1", "Oven Fire Light 2"...
  public addOvenFireLight(light: Light, number: number): void {
    if (!this.gui || this.lights.ovenFireLights.includes(light)) {
      return;
    }

    this.lights.addOvenFireLight(light);
    this.addLightFolder('ovenFireFolder', light, MAX_FIRE_INTENSITY, 1, number);
  }

  private addLightFolder(
    key: ExtraLightKey,
    light: Light,
    maxIntensity: number,
    step: number,
    number: number | null = null,
  ): void {
    if (!this.gui) {
      return;
    }

    const folder = this.gui.addFolder(this.folderTitle(key, number));
    const params = {
      enabled: light.visible,
      color: '#' + light.color.getHexString(),
      intensity: light.intensity,
    };

    const color = folder
      .addColor(params, 'color')
      .name(this.labels.color)
      .onChange((value: string) => {
        light.color.set(value);
      });

    const intensity = folder
      .add(params, 'intensity', 0, maxIntensity, step)
      .name(this.labels.intensity)
      .onChange((value: number) => {
        light.intensity = value;
      });

    const enabled = folder
      .add(params, 'enabled')
      .name(this.labels.enabled)
      .onChange((value: boolean) => {
        light.visible = value;
        color.enable(value);
        intensity.enable(value);
        this.lights.syncEmissiveState();
      });

    folder.open();
    this.extraFolders.push({ key, number, folder, enabled, color, intensity });
  }

  private folderTitle(key: ExtraLightKey, number: number | null): string {
    const title = this.labels[key] ?? DEFAULT_LABELS[key] ?? key;
    return number === null ? title : `${title} ${number}`;
  }

  private readonly stopPanelPointer = (event: PointerEvent): void => {
    event.stopPropagation();
  };

  private readonly stopPanelWheel = (event: WheelEvent): void => {
    event.stopPropagation();
  };

  private setupDragging(): void {
    if (!this.gui) {
      return;
    }

    const panel = this.gui.domElement;
    const header = panel.querySelector(':scope > .title') as HTMLElement | null;

    if (!header) {
      return;
    }

    this.dragHeader = header;
    header.style.cursor = 'grab';
    header.style.userSelect = 'none';
    header.style.touchAction = 'none';
    header.addEventListener('pointerdown', this.onDragStart);
  }

  private readonly onDragStart = (event: PointerEvent): void => {
    if (!this.gui || event.button !== 0) {
      return;
    }

    const panel = this.gui.domElement;
    const rect = panel.getBoundingClientRect();

    this.dragging = true;
    this.pointerOffsetX = event.clientX - rect.left;
    this.pointerOffsetY = event.clientY - rect.top;

    const containerRect = panel.offsetParent?.getBoundingClientRect();
    const originX = containerRect?.left ?? 0;
    const originY = containerRect?.top ?? 0;

    panel.style.left = `${rect.left - originX}px`;
    panel.style.top = `${rect.top - originY}px`;
    panel.style.right = 'auto';

    if (this.dragHeader) {
      this.dragHeader.style.cursor = 'grabbing';
    }

    window.addEventListener('pointermove', this.onDragMove);
    window.addEventListener('pointerup', this.onDragEnd);
    window.addEventListener('pointercancel', this.onDragEnd);
    event.stopPropagation();
  };

  private readonly onDragMove = (event: PointerEvent): void => {
    if (!this.gui || !this.dragging) {
      return;
    }

    const panel = this.gui.domElement;
    const parent = panel.offsetParent as HTMLElement | null;

    if (!parent) {
      return;
    }

    const bounds = parent.getBoundingClientRect();
    const maxLeft = Math.max(0, bounds.width - panel.offsetWidth);
    const maxTop = Math.max(0, bounds.height - panel.offsetHeight);

    const left = event.clientX - bounds.left - this.pointerOffsetX;
    const top = event.clientY - bounds.top - this.pointerOffsetY;

    panel.style.left = `${Math.max(0, Math.min(left, maxLeft))}px`;
    panel.style.top = `${Math.max(0, Math.min(top, maxTop))}px`;

    event.preventDefault();
  };

  private readonly onDragEnd = (): void => {
    this.dragging = false;

    if (this.dragHeader) {
      this.dragHeader.style.cursor = 'grab';
    }

    window.removeEventListener('pointermove', this.onDragMove);
    window.removeEventListener('pointerup', this.onDragEnd);
    window.removeEventListener('pointercancel', this.onDragEnd);
  };

  // Moves the panel out of the 3D view into `host` (a column beside it): it
  // keeps its place there, so it can no longer be dragged and never covers
  // the kitchen.
  public dockIn(host: HTMLElement): void {
    if (!this.gui) {
      return;
    }
    this.onDragEnd();
    const panel = this.gui.domElement;
    if (this.dragHeader) {
      this.dragHeader.removeEventListener('pointerdown', this.onDragStart);
      this.dragHeader.style.cursor = '';
      this.dragHeader = null;
    }
    for (const property of ['position', 'top', 'right', 'left', 'zIndex', 'maxWidth'] as const) {
      panel.style[property] = '';
    }
    panel.style.width = '100%';
    host.appendChild(panel);
  }

  public setLabels(labels: KitchenLightingLabels): void {
    if (!this.gui || !labels || typeof labels !== 'object') {
      return;
    }

    this.labels = { ...DEFAULT_LABELS, ...labels };

    this.gui.title(this.labels.title);

    this.ambientFolder.title(this.labels.ambientFolder);
    this.ambientControllers.mode.name(this.labels.weatherMode);
    this.ambientControllers.color.name(this.labels.color);
    this.ambientControllers.intensity.name(this.labels.intensity);
    this.ambientControllers.elevation.name(this.labels.sunElevation);
    this.ambientControllers.azimuth.name(this.labels.sunAzimuth);
    this.ambientControllers.enabled.name(this.labels.enabled);

    this.spotFolder.title(this.labels.spotFolder);
    this.spotControllers.enabled.name(this.labels.enabled);
    this.spotControllers.color.name(this.labels.color);
    this.spotControllers.intensity.name(this.labels.intensity);
    this.spotControllers.angle.name(this.labels.angle);
    this.spotControllers.penumbra.name(this.labels.penumbra);

    for (const entry of this.extraFolders) {
      entry.folder.title(this.folderTitle(entry.key, entry.number));
      entry.enabled.name(this.labels.enabled);
      entry.color.name(this.labels.color);
      entry.intensity.name(this.labels.intensity);
    }
  }

  public destroy(): void {
    this.onDragEnd();

    if (this.gui) {
      const panel = this.gui.domElement;

      panel.removeEventListener('pointerdown', this.stopPanelPointer);
      panel.removeEventListener('wheel', this.stopPanelWheel);

      if (this.dragHeader) {
        this.dragHeader.removeEventListener('pointerdown', this.onDragStart);
      }

      this.gui.destroy();
      this.gui = null;
    }

    this.dragHeader = null;
  }
}

export { EXTERIOR_PRESETS };
