export interface KitchenConfiguration {
  id: string;
  name: string;
  version: number;

  units: 'meters';

  coordinateSystem: CoordinateSystem;

  dimensions: KitchenDimensions;

  assemblyLine: AssemblyLine;

  equipment: KitchenEquipment[];

  environment: KitchenEnvironment;

  // BCK13: assembly employees and ovens, with where they are in the scene.
  operationalResources?: OperationalResource[];
}

export interface OperationalResource {
  id: string;
  type: 'ASSEMBLY_EMPLOYEE' | 'OVEN';
  name: string;
  capacity: number;
  sceneBinding?: { placement: 'pizzaOven'; index: number } | { equipmentId: string };
}

export type WallFinish = 'brick' | 'painted';

export type WallSide = 'back' | 'front' | 'left' | 'right';

export type WallOpeningType = 'window' | 'door';

export interface KitchenWallOpening {
  id?: string;
  type: WallOpeningType;
  // Measure along the wall from its centre.
  offset: number;
  width: number;
  height: number;
  sillZ: number;
}

export interface KitchenWallSideConfig {
  finish?: WallFinish;
  openings?: KitchenWallOpening[];
}

export type KitchenWallsLayout = Partial<Record<WallSide, KitchenWallSideConfig>>;

export interface KitchenWallMaterials {
  brick: PbrMaterialDefinition;
  painted: PbrMaterialDefinition;
}

export interface KitchenEnvironment {
  walls?: Partial<KitchenWallMaterials> & KitchenWallsLayout;
  floor?: PbrMaterialDefinition & { tileSize?: number };
  decor: KitchenDecorPlacements;
  stainless?: Partial<PbrMaterialDefinition>;
  surfaceDetail?: PbrMaterialDefinition;
}

export type KitchenDecorPlacements = Record<
  'pantryShelves' | 'ingredientStation' | 'sink' | 'plateRack' | 'takeawayBoxes' | 'pizzaPeel',
  KitchenPlacement
> & {
  // Optional (added later): a row of crates of onions and mushrooms on the
  // floor, placed by its centre and running along its x.
  produceCrates?: KitchenPlacement;
};

export interface CoordinateSystem {
  widthAxis: 'x';
  depthAxis: 'y';
  upAxis: 'z';

  origin: 'floor-center';
  positionReference: 'base-center';
  rotationUnit: 'radians';
}

export interface KitchenDimensions {
  width: number;
  depth: number;
  height: number;
}

export interface AssemblyLineModels {
  doughDispenser?: string;
  robotArm?: string;
  pizzaOven?: string;
}

export interface PbrMaterialDefinition {
  colorMap: string;
  roughnessMap?: string;
  normalMap?: string;
  metalness?: number;
  roughness?: number;
  color?: number;
}

export type AssemblyLineMaterials = {
  stainless: PbrMaterialDefinition;
  darkMetal: PbrMaterialDefinition;
  cabinet: PbrMaterialDefinition;
  rubber: PbrMaterialDefinition;
  brick: PbrMaterialDefinition;
  robotOrange: PbrMaterialDefinition;
};

export interface AssemblyLinePlacements {
  counter: KitchenPlacement;
  receivingPlatform: KitchenPlacement;
  conveyor: KitchenPlacement;
  doughDispenser: KitchenPlacement;
  feedPipe: KitchenPlacement;
  // One oven, or several (VIS08: the ovens of the operational resources).
  pizzaOven: KitchenPlacement | KitchenPlacement[];
  chimney: KitchenPlacement;
  robotArms: KitchenPlacement[];
  exitRollers: KitchenPlacement;
}

export interface AssemblyLine {
  id: string;
  name: string;

  direction: 'positive-x' | 'negative-x';

  mainCounterId: string;

  flowEquipmentIds: string[];
  supportingEquipmentIds: string[];

  placements: AssemblyLinePlacements;

  models?: AssemblyLineModels;

  materials?: Partial<AssemblyLineMaterials>;
}

export type EquipmentCategory = 'kitchen' | 'assembly-line';

export interface KitchenEquipment extends KitchenPlacement {
  id: string;
  name: string;
  type: EquipmentType;
  category: EquipmentCategory;

  dimensions: EquipmentDimensions;

  model: EquipmentModel;
}

export type KitchenEquipmentLayout = Pick<KitchenConfiguration, 'equipment'>;

export interface KitchenPlacement {
  position: Vector3;
  rotation: Vector3;
  scale: Vector3;
}

export type EquipmentType =
  | 'counter'
  | 'table'
  | 'refrigerator'
  | 'dishwasher'
  | 'deep-fryer'
  | 'griddle'
  | 'grill'
  | 'exhaust-hood'
  | 'cooking-tool'

  | 'receiving-platform'
  | 'overhead-dispenser'
  | 'conveyor-belt'
  | 'robotic-arm'
  | 'wood-fired-oven';

export interface Vector3 {
  x: number;
  y: number;
  z: number;
}

export interface EquipmentDimensions {
  width: number;
  depth: number;
  height: number;
}

export type EquipmentModel =
  | {
      type: 'procedural';
    }
  | {
      type: 'gltf';
      url: string;
    };

export interface KitchenConfigurationRecord {
  code: string;
  name: string;
  content: KitchenConfiguration;
  isActive: boolean;
  revision: number;
  createdAt: string;
  updatedAt: string;
}
