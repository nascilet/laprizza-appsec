import { KitchenLayoutBuilder } from '../layout/kitchen-layout.builder';
import { KitchenConfiguration } from '../../models/kitchen-config.model';
import type {
  KitchenLightingLabels,
  KitchenSceneHandle,
  PlaybackSource,
} from '../../application/kitchen-visualization.ports';
import type { SceneCapabilities } from '../../domain/plan-contract.validator';
import { AssemblyLineRig } from '../assembly-line/assembly-line-rig';
import { KitchenAnimator } from '../playback/kitchen-animator';
import { KitchenSounds } from '../audio/kitchen-sounds';
import { whenAudioAllowed } from '../audio/audio-unlock';
import { OvenFire } from '../assembly-line/oven-fire';
import { KitchenLights } from '../lighting/kitchen-lights';
import { KitchenGui } from '../lighting/kitchen-gui';
import { StreetView } from './street-view';
import { createAssemblyLine } from '../assembly-line/assembly-line';
import { createKitchenWalls, KITCHEN_WALL_THICKNESS } from '../layout/kitchen-walls';
import { createKitchenDecor } from '../layout/kitchen-decor';
import { disposeMaterials, disposeObjectResources } from '../dispose-object-resources';
import { PizzaHighlight } from '../picking/pizza-highlight';
import { PizzaPickingController, type PickPointer } from '../picking/pizza-picking.controller';
import { PIZZA_HOVER_INFO, type PizzaHover, type PizzaHoverInfo } from '../../models/pizza-hover-info.model';
import { enableShadows } from '../shadows';
import {
  applyBrushedStainless,
  applySurfaceDetail,
  loadBrushedStainless,
  loadSurfaceDetail,
} from '../materials/stainless-material';
import { FALLBACK_FLOOR, warnMissingAsset } from '../asset-fallbacks';
import {
  cloneWithTiling,
  createPbrMaterialFromDefinition,
} from '../assembly-line/assembly-pbr-materials';

import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createKitchenCameraControls, keepCameraInsideKitchen } from '../camera/kitchen-camera';

import {
  Color,
  Group,
  Light,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  ACESFilmicToneMapping,
  PCFShadowMap,
  PMREMGenerator,
  SRGBColorSpace,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  WebGLRenderer,
} from 'three';

import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export interface KitchenSceneOptions {
  // Checks every shader for compile errors (development only: it is slow).
  checkShaderErrors?: boolean;
}

type SurfaceMaterials = Promise<[MeshStandardMaterial, MeshStandardMaterial]>;

export class KitchenScene implements KitchenSceneHandle {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(58, 1, 0.1, 100);

  private readonly controls: OrbitControls;

  private readonly lights: KitchenLights;
  private readonly street: StreetView;
  private readonly gui: KitchenGui;
  private readonly decor: Group;
  private readonly surfaceMaterials = new Set<MeshStandardMaterial>();
  private assetsReady: Promise<void> | null = null;

  private frameId: number | null = null;

  private disposed = false;

  private readonly preventContextMenu = (event: Event) => event.preventDefault();

  // VIS11
  private readonly pizzaHighlight = new PizzaHighlight();
  private pickingController: PizzaPickingController | null = null;
  private hoverListener: (hover: PizzaHover | null) => void = () => undefined;

  // VIS08
  private playback: PlaybackSource | null = null;
  private animator: KitchenAnimator | null = null;
  private fires: Array<{ ovenIndex: number; fire: OvenFire }> = [];
  private showcasePizzas: Group[] = [];
  private frameCount = 0;

  // VIS13
  private rig: AssemblyLineRig | null = null;
  private dishwashers: Object3D[] = [];
  private sounds: KitchenSounds | null = null;
  private stopWaitingForAudio: () => void = () => undefined;


  constructor(
    canvas: HTMLCanvasElement,
    private readonly config: KitchenConfiguration,
    options: KitchenSceneOptions = {},
  ) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
    });

    // Reading back every shader's compile log stalls until the GPU has
    // compiled it; only worth it while developing.
    this.renderer.debug.checkShaderErrors = options.checkShaderErrors ?? false;

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    // The kitchen does not move: its shadows are drawn again only when
    // something is added to it or a light changes, not at every frame.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;

    const pmrem = new PMREMGenerator(this.renderer);

    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.02).texture;
    this.scene.environmentIntensity = 0.12;
    pmrem.dispose();

    this.scene.background = new Color(0xece4da);

    this.controls = createKitchenCameraControls(
      this.camera,
      this.renderer.domElement,
      this.config.dimensions,
    );

    this.renderer.domElement.addEventListener('contextmenu', this.preventContextMenu);

    // The street starts at the outside face of the front wall.
    this.street = new StreetView(this.scene, -this.config.dimensions.depth / 2 - KITCHEN_WALL_THICKNESS);
    this.street.load();
    this.lights = new KitchenLights(this.scene, this.config);

    this.lights.onExteriorVisualChange(() => this.redrawShadows());
    this.lights.onExteriorViewChange(view => this.street.show(view));

    this.gui = new KitchenGui(this.lights, canvas.parentElement ?? undefined);
    this.gui.onChange(() => this.redrawShadows());

    this.decor = createKitchenDecor(this.config);
    enableShadows(this.decor);
    this.scene.add(this.decor);
  }

  private async keepSurfaceMaterial(request: Promise<MeshStandardMaterial>): Promise<MeshStandardMaterial> {
    const material = await request;
    if (this.disposed) {
      disposeMaterials([material]);
    } else {
      this.surfaceMaterials.add(material);
    }
    return material;
  }

  private async applyStainless(root: Object3D, materials: SurfaceMaterials): Promise<void> {
    const [stainless, detail] = await materials;

    if (!this.disposed) {
      applyBrushedStainless(root, stainless);
      applySurfaceDetail(root, stainless, detail);
    }
  }

  private async loadKitchenLayout(materials: SurfaceMaterials): Promise<void> {
    const layout = await new KitchenLayoutBuilder().build(this.config);

    if (this.disposed) {
      disposeObjectResources(layout);
      return;
    }

    enableShadows(layout);
    this.scene.add(layout);

    const [stainless, detail] = await materials;
    if (this.disposed) {
      return;
    }
    this.dishwashers = this.config.equipment
      .filter(equipment => equipment.type === 'dishwasher')
      .flatMap(equipment => layout.getObjectByName(equipment.id) ?? []);
    for (const equipment of this.config.equipment) {
      if (equipment.model.type === 'procedural' && equipment.category === 'kitchen') {
        const group = layout.getObjectByName(equipment.id);
        if (group) {
          applyBrushedStainless(group, stainless);
          applySurfaceDetail(group, stainless, detail);
        }
      }
    }
  }

  private async loadKitchenWalls(materials: SurfaceMaterials): Promise<void> {
    const wallsResult = await createKitchenWalls(this.config);

    if (this.disposed) {
      disposeObjectResources(wallsResult.group);
      return;
    }

    this.scene.add(wallsResult.group);
    this.lights.syncEmissiveState();


    await this.applyStainless(wallsResult.group, materials);
  }

  private async loadAssemblyLine(materials: SurfaceMaterials): Promise<void> {
    const assemblyLine = await createAssemblyLine(this.config);
    const line = assemblyLine.group;

    if (this.disposed) {
      disposeObjectResources(line);
      return;
    }

    this.scene.add(line);

    // Every oven has its own fire light, each with its own controls.
    const fireLights: Light[] = [];
    line.traverse(object => {
      if (object instanceof Light && object.name === 'oven-fire-light') {
        fireLights.push(object);
      }
    });
    fireLights.forEach((light, index) => this.gui.addOvenFireLight(light, index + 1));

    this.lights.syncEmissiveState();

    await this.applyStainless(line, materials);

    if (this.disposed) {
      return;
    }
    // The idle pizzas of the line, for picking.
    const pizzas: Group[] = [];
    line.traverse(object => {
      if (object instanceof Group && object.userData['isPizza'] === true) {
        pizzas.push(object);
      }
    });
    this.showcasePizzas = pizzas;

    // VIS08: the line animated from the playback, when it can be.
    const rig = AssemblyLineRig.discover(assemblyLine);
    if (rig) {
      this.animator = new KitchenAnimator(rig, this.config, pizza => this.pickingController?.release(pizza));
      this.fires = rig.ovens.flatMap(oven => oven.fires.length > 0
        ? [{ ovenIndex: oven.index, fire: new OvenFire(oven.fires, oven.worldCentre, oven.fireLight,
          // The open mouths (line coordinates): the entry and the top of the exit ramp.
          [oven.entry, oven.exitTop].map(point => line.localToWorld(point.clone()))) }]
        : []);
      this.rig = rig;
    }

    // Initialize pizza picking: the idle pizzas and those of the playback.
    this.pickingController = new PizzaPickingController(
      this.camera,
      this.renderer.domElement,
      () => [...this.showcasePizzas, ...(this.animator?.pizzas ?? [])],
      this.pizzaHighlight,
      (pizza, pointer) => this.reportHover(pizza, pointer),
    );
  }

  start(): Promise<void> {
    if (this.assetsReady || this.disposed) {
      return this.assetsReady ?? Promise.resolve();
    }

    const renderFrame = () => {
      if (this.disposed) {
        return;
      }

      this.controls.update();
      keepCameraInsideKitchen(this.camera, this.controls.target, this.config.dimensions);
      this.animate();

      this.renderer.render(this.scene, this.camera);

      this.frameId = requestAnimationFrame(renderFrame);
    };

    renderFrame();

    const materials = Promise.all([
      this.keepSurfaceMaterial(loadBrushedStainless(this.config.environment?.stainless)),
      this.keepSurfaceMaterial(loadSurfaceDetail(this.config.environment?.surfaceDetail)),
    ]);
    // Each part casts shadows as soon as it is in the kitchen.
    const shadowed = (part: Promise<void>) => part.then(() => this.redrawShadows());

    this.assetsReady = Promise.all([
      shadowed(this.loadKitchenLayout(materials)),
      shadowed(this.applyStainless(this.decor, materials)),
      shadowed(this.buildFloor()),
      shadowed(this.loadKitchenWalls(materials)),
      shadowed(this.loadAssemblyLine(materials)),
    ]).then(() => {
      // VIS13: the sounds once the whole kitchen is there.
      if (this.rig && !this.disposed) {
        this.stopWaitingForAudio = whenAudioAllowed(() => void this.startSounds());
      }
    });

    return this.assetsReady;
  }

  // VIS11: the information of the pizza under the cursor. The showcase
  // pizzas of the static viewer carry none (they are not real orders): they
  // are highlighted, without an overlay.
  onPizzaHover(listener: (hover: PizzaHover | null) => void): void {
    this.hoverListener = listener;
  }

  private reportHover(pizza: Group | null, pointer: PickPointer | null): void {
    const info = pizza?.userData[PIZZA_HOVER_INFO] as PizzaHoverInfo | undefined;
    this.hoverListener(info && pointer ? { info, ...pointer } : null);
  }

  attachPlayback(playback: PlaybackSource): void {
    this.playback = playback;
  }

  capabilities(): SceneCapabilities | null {
    const ovens = this.animator?.ovenSlots ?? null;
    return ovens ? { ovenSlots: ovens, equipmentIds: this.config.equipment.map(item => item.id) } : null;
  }

  // VIS13: without audio (not supported, or refused by the browser) the
  // kitchen is shown and animated all the same.
  private async startSounds(): Promise<void> {
    try {
      const sounds = await KitchenSounds.load(this.camera, this.rig!, this.dishwashers,
        ovenIndex => this.fires.find(fire => fire.ovenIndex === ovenIndex)?.fire.flameScale() ?? 1);
      if (this.disposed) {
        sounds.dispose();
      } else {
        this.sounds = sounds;
      }
    } catch (error) {
      console.warn('Kitchen sounds unavailable:', error);
    }
  }

  // VIS08: one frame of the shared clock drawn on the line. Moving parts
  // need their shadows redrawn; a few times per second is enough.
  private animate(): void {
    if (!this.animator) {
      return;
    }
    // The fire is part of the room: it flickers on the real time, and burns
    // higher while its oven has pizzas.
    const seconds = performance.now() / 1000;
    for (const { ovenIndex, fire } of this.fires) {
      fire.update(seconds, this.animator.ovenHeat(ovenIndex));
    }
    const schedule = this.playback?.schedule ?? null;
    this.animator.idleShowcase = this.playback === null;
    this.animator.update(schedule, schedule ? this.playback?.frame() ?? null : null);
    this.sounds?.update(this.animator.activity);
    if (this.animator.animating && this.frameCount++ % 4 === 0) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    // The pizzas move under a still cursor: pick again where it is.
    if (this.animator.animating && this.frameCount % 2 === 0) {
      this.pickingController?.refresh();
    }
  }

  private redrawShadows(): void {
    if (!this.disposed) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0 || this.disposed) {
      return;
    }

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.renderer.setSize(width, height, false);
  }

  setLightingLabels(labels: KitchenLightingLabels): void {
    this.gui.setLabels(labels);
  }

  mountLightingControls(host: HTMLElement): void {
    this.gui.dockIn(host);
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }

    this.disposed = true;

    if (this.frameId !== null) {
      cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }

    this.controls.dispose();
    this.renderer.domElement.removeEventListener('contextmenu', this.preventContextMenu);

    this.street.dispose();
    this.stopWaitingForAudio();
    this.sounds?.dispose();
    this.sounds = null;
    this.pickingController?.dispose();
    this.pickingController = null;
    this.fires.forEach(({ fire }) => fire.dispose());
    this.fires = [];
    this.animator?.dispose();
    this.animator = null;
    this.playback = null;

    this.gui.destroy();

    disposeObjectResources(this.scene, this.surfaceMaterials);
    this.surfaceMaterials.clear();
    this.scene.environment?.dispose();

    this.scene.clear();

    this.renderer.dispose();
  }

  private async buildFloor(): Promise<void> {
    const { width, depth } = this.config.dimensions;

    const floorFromConfig = this.config.environment?.floor;
    if (!floorFromConfig) {
      warnMissingAsset('environment.floor', FALLBACK_FLOOR.colorMap);
    }

    const definition = {
      ...FALLBACK_FLOOR,
      ...floorFromConfig,
    };

    const floorMaterial = await createPbrMaterialFromDefinition(definition);

    const tiledFloor = cloneWithTiling(
      floorMaterial,
      width / definition.tileSize,
      depth / definition.tileSize,
    );
    disposeMaterials([floorMaterial]);

    if (this.disposed) {
      disposeMaterials([tiledFloor]);
      return;
    }

    const floor = new Mesh(new PlaneGeometry(width, depth), tiledFloor);

    floor.name = 'kitchen-floor';
    floor.receiveShadow = true;

    this.scene.add(floor);
  }
}
