// VIS05: the street outside the windows, modelled to scale in Blender
// (scripts/blender/generate_street.py) so it is seen in true perspective from anywhere in
// the kitchen, with its daylight baked in; the sky behind is a 360° photo
// (Poly Haven, CC0). It follows the window light: its weather and colour,
// darker as it dims, and at night the windows across the road, the shops and
// the street lamps are lit.

import {
  AdditiveBlending,
  Color,
  EquirectangularReflectionMapping,
  Group,
  Mesh,
  MeshBasicMaterial,
  SRGBColorSpace,
  TextureLoader,
  type Material,
  type MeshStandardMaterial,
  type Object3D,
  type Scene,
  type Texture,
} from 'three';

import { loadGltfScene } from '../assembly-line/glb-loader';
import { disposeObjectResources } from '../dispose-object-resources';
import { EXTERIOR_PRESETS, type ExteriorView, type ExteriorWeatherMode } from '../lighting/kitchen-lights';

export const STREET_MODEL = '/models/street/street.glb';
const SKIES: Record<ExteriorWeatherMode, string> = {
  Day: '/textures/street/sky-day.jpg',
  Cloudy: '/textures/street/sky-cloudy.jpg',
  Night: '/textures/street/sky-night.jpg',
};
// How lit the street is in each weather (1: as baked, overcast daylight),
// and how much of what is lit at night is on.
const DAYLIGHT: Record<ExteriorWeatherMode, number> = { Day: 1.15, Cloudy: 0.85, Night: 0.14 };
const LIGHTS_ON: Record<ExteriorWeatherMode, number> = { Day: 0, Cloudy: 0.15, Night: 1 };
// How dark it gets with the window light off.
const MIN_BRIGHTNESS = 0.15;
// The photos of the sky and the model are y-up; the kitchen is z-up.
const Z_UP = Math.PI / 2;

export class StreetView {
  readonly group = new Group();
  // Lit by the daylight from their own colour, and what is lit at night.
  private readonly daylit: Array<{ material: MeshBasicMaterial; colour: Color }> = [];
  private readonly nightLights: MeshBasicMaterial[] = [];
  private readonly skies = new Map<ExteriorWeatherMode, Promise<Texture | null>>();
  private view: ExteriorView | null = null;
  private disposed = false;

  // `front`: the outside face of the front wall (y), where the model starts.
  constructor(
    private readonly scene: Scene,
    front: number,
    private readonly loadModel: (url: string) => Promise<Object3D> = loadGltfScene,
    private readonly loader = new TextureLoader(),
  ) {
    this.group.name = 'street';
    this.group.position.y = front;
    scene.backgroundRotation.set(Z_UP, 0, 0);
    scene.add(this.group);
  }

  // Starts loading the street model; it appears when it arrives, or never if it cannot.
  load(): void {
    this.loadModel(STREET_MODEL).then(
      model => this.place(model),
      (error: unknown) => console.warn('Street model unavailable:', error),
    );
  }

  show(view: ExteriorView): void {
    const previous = this.view;
    this.view = view;
    const brightness = Math.max(MIN_BRIGHTNESS, view.brightness);
    const light = new Color(view.color).multiplyScalar(DAYLIGHT[view.mode] * brightness);
    this.scene.backgroundIntensity = brightness;
    this.daylit.forEach(({ material, colour }) => material.color.copy(colour).multiply(light));
    this.nightLights.forEach(material => (material.opacity = LIGHTS_ON[view.mode]));
    if (previous?.mode === view.mode) {
      return;
    }
    // Its plain colour until the photo of the sky arrives, or if it cannot.
    this.scene.background = new Color(EXTERIOR_PRESETS[view.mode].sceneBackground);
    void this.sky(view.mode).then(sky => {
      if (sky && !this.disposed && this.view?.mode === view.mode) {
        this.scene.background = sky;
      }
    });
  }

  dispose(): void {
    this.disposed = true;
    this.group.removeFromParent();
    disposeObjectResources(this.group);
    for (const sky of this.skies.values()) {
      void sky.then(texture => texture?.dispose());
    }
  }

  private place(model: Object3D): void {
    if (this.disposed) {
      disposeObjectResources(model);
      return;
    }
    model.traverse(object => {
      if (object instanceof Mesh) {
        object.material = this.unlit(object.material as MeshStandardMaterial);
      }
    });
    model.rotation.x = Z_UP;
    this.group.add(model);
    if (this.view) {
      this.show(this.view);
    }
  }

  // Unlit, as its light is baked: tinted by the window light instead. What is
  // lit at night ("lit-*") glows in its own colour (the light of the lamps on
  // the ground fading out in its texture).
  private unlit(original: MeshStandardMaterial): Material {
    original.dispose();
    if (original.name.startsWith('lit')) {
      const lit = new MeshBasicMaterial({
        color: original.emissive, map: original.emissiveMap, transparent: true, opacity: 0,
        blending: AdditiveBlending, depthWrite: false,
      });
      this.nightLights.push(lit);
      return lit;
    }
    const material = new MeshBasicMaterial({ map: original.map });
    this.daylit.push({ material, colour: original.color.clone() });
    return material;
  }

  // Each sky is loaded once, the first time its weather is shown.
  private sky(mode: ExteriorWeatherMode): Promise<Texture | null> {
    let sky = this.skies.get(mode);
    if (!sky) {
      sky = this.loader.loadAsync(SKIES[mode]).then(texture => {
        texture.mapping = EquirectangularReflectionMapping;
        texture.colorSpace = SRGBColorSpace;
        return texture;
      }).catch((error: unknown) => {
        console.warn(`Street sky ${mode} unavailable:`, error);
        return null;
      });
      this.skies.set(mode, sky);
    }
    return sky;
  }
}
