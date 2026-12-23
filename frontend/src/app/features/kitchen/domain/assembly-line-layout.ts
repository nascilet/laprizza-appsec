import type {
  AssemblyLine,
  KitchenDimensions,
  KitchenEquipment,
} from '../models/kitchen-config.model';

const SIDE_MARGIN = 2.35;
const OVEN_RESERVE = 1.4;
const MIN_LINE_LENGTH = 3;
const COUNTER_OVERHANG = 0.12;
const OVEN_GAP = 0.12;
const RECEIVING_LENGTH = 0.75;
const CONVEYOR_CLEARANCE = 0.05;
const EXIT_ROLLER_LENGTH = 0.95;
const EXIT_ROLLER_WIDTH = 0.42;

interface AssemblyLineDimensionInput {
  dimensions: KitchenDimensions;
  equipment: KitchenEquipment[];
  assemblyLine: Pick<AssemblyLine, 'direction' | 'mainCounterId' | 'flowEquipmentIds'>;
}

export function computeAssemblyLineDimensions(config: AssemblyLineDimensionInput) {
  const { mainCounterId, flowEquipmentIds, direction } = config.assemblyLine;
  const mainCounter = config.equipment.find(item => item.id === mainCounterId);
  if (!mainCounter) {
    throw new Error(`Main assembly counter not found: ${mainCounterId}`);
  }

  const stations = config.equipment.filter(item =>
    item.id === mainCounterId || flowEquipmentIds.includes(item.id)
  );
  const leftEdge = Math.min(
    ...stations.map(item => item.position.x - (item.dimensions.width * item.scale.x) / 2)
  );
  const rightEdge = Math.max(
    ...stations.map(item => item.position.x + (item.dimensions.width * item.scale.x) / 2)
  );

  const halfWidth = config.dimensions.width / 2;
  const leftReserve = direction === 'negative-x' ? OVEN_RESERVE : 0;
  const rightReserve = direction === 'positive-x' ? OVEN_RESERVE : 0;
  const clampedLeft = Math.max(leftEdge, -halfWidth + SIDE_MARGIN + leftReserve);
  const clampedRight = Math.min(rightEdge, halfWidth - SIDE_MARGIN - rightReserve);
  const lineLength = Math.max(clampedRight - clampedLeft, MIN_LINE_LENGTH);
  const counterDepth = Math.max(mainCounter.dimensions.depth * mainCounter.scale.y, 1.15);

  return {
    counterHeight: mainCounter.dimensions.height * mainCounter.scale.z,
    counterDepth,
    counterLength: lineLength + COUNTER_OVERHANG * 2,
    receivingLength: RECEIVING_LENGTH,
    conveyorWidth: Math.min(counterDepth - 0.14, 0.58),
    conveyorLength: lineLength - RECEIVING_LENGTH + OVEN_GAP - CONVEYOR_CLEARANCE,
    exitRollerLength: EXIT_ROLLER_LENGTH,
    exitRollerWidth: EXIT_ROLLER_WIDTH,
  };
}
