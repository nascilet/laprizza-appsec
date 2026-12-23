// VIS08: who is working where.

import {
  CircleGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector3,
} from 'three';

import type { KitchenConfiguration } from '../../models/kitchen-config.model';
import type { KitchenSchedule, ScheduleResource } from '../../domain/kitchen-schedule';
import type { PlaybackFrame } from '../../domain/plan-playback';
import type { AssemblyLineRig } from '../assembly-line/assembly-line-rig';
import { LabelSprite } from './label-sprite';

const EMPLOYEE_COLOURS = ['#2f80ed', '#eb5757', '#27ae60', '#f2994a', '#9b51e0', '#00a3a3'];
const OVEN_LABEL_COLOUR = '#e2582b';

interface EmployeeMarker {
  name: string;
  group: Group;
  label: LabelSprite;
  disc: MeshBasicMaterial;
  ring: MeshStandardMaterial;
}

interface OvenLabel {
  resource: ScheduleResource;
  label: LabelSprite;
}

export class StationMarkers {
  private readonly employees = new Map<string, EmployeeMarker>();
  private readonly ovens = new Map<number, OvenLabel>();
  private readonly heat = new Map<number, number>();
  private readonly disc = new CircleGeometry(0.3, 32);

  constructor(
    private readonly rig: AssemblyLineRig,
    private readonly config: KitchenConfiguration,
    private readonly layer: Group,
  ) {}

  // The assembly employees of an AI plan get a marker on the floor with their
  // name and the pizza they are assembling. The local simulation has no
  // employees (its one "local line" is the whole belt, already shown by the
  // timeline), so it gets none: a marker would stand for nobody.
  build(schedule: KitchenSchedule): void {
    const employees = schedule.mode === 'STANDALONE'
      ? []
      : schedule.resources.filter(resource => resource.type === 'ASSEMBLY_EMPLOYEE');
    employees.forEach((resource, index) => {
      const colour = EMPLOYEE_COLOURS[index % EMPLOYEE_COLOURS.length];
      const group = new Group();
      group.name = `station-marker-${resource.id}`;
      const disc = new MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.55, depthWrite: false });
      const mesh = new Mesh(this.disc, disc);
      mesh.position.z = 0.005;
      group.add(mesh);

      const label = new LabelSprite(colour);
      label.sprite.position.z = 2.05;
      group.add(label.sprite);
      group.position.copy(this.stationPosition(resource, index, employees.length));
      this.layer.add(group);

      const ring = new MeshStandardMaterial({ color: colour, roughness: 0.4, emissive: colour, emissiveIntensity: 0.35 });
      this.employees.set(resource.id, { name: resource.name, group, label, disc, ring });
    });

    for (const oven of this.rig.ovens) {
      const resource = schedule.resources.find(item => item.type === 'OVEN' && item.ovenIndex === oven.index);
      if (resource) {
        const label = new LabelSprite(OVEN_LABEL_COLOUR);
        label.sprite.position.copy(oven.top).setZ(oven.top.z + 0.35);
        this.layer.add(label.sprite);
        this.ovens.set(oven.index, { resource, label });
      }
    }
  }

  // The ring material of an employee (for the pizzas they assemble).
  ringOf(resourceId: string): MeshStandardMaterial | null {
    return this.employees.get(resourceId)?.ring ?? null;
  }

  // How full an oven is now (busy slots / capacity), for its fire.
  heatOf(ovenIndex: number): number {
    return this.heat.get(ovenIndex) ?? 0;
  }

  update(frame: PlaybackFrame): void {
    const busy = new Map(frame.resources.map(resource => [resource.resourceId, resource.busyWith]));
    for (const [id, marker] of this.employees) {
      const work = busy.get(id);
      if (work) {
        marker.label.setLines(marker.name, work[0] ?? '—');
        marker.disc.opacity = work.length > 0 ? 0.8 : 0.35;
      }
    }
    for (const [index, { resource, label }] of this.ovens) {
      const slots = busy.get(resource.id);
      if (slots) {
        const used = slots.filter(Boolean).length;
        label.setLines(resource.name, `${used}/${resource.capacity}`);
        this.heat.set(index, used / Math.max(1, resource.capacity));
      }
    }
  }

  clear(): void {
    for (const marker of this.employees.values()) {
      marker.label.dispose();
      marker.disc.dispose();
      marker.ring.dispose();
      marker.group.removeFromParent();
    }
    this.employees.clear();
    this.ovens.forEach(({ label }) => label.dispose());
    this.ovens.clear();
    this.heat.clear();
  }

  dispose(): void {
    this.clear();
    this.disc.dispose();
  }

  // In front of the counter the employee works at, or spread along the line.
  private stationPosition(resource: ScheduleResource, index: number, count: number): Vector3 {
    const equipment = resource.equipmentId
      ? this.config.equipment.find(item => item.id === resource.equipmentId)
      : undefined;
    const side = this.frontSide();
    if (equipment) {
      const depth = equipment.dimensions.depth * equipment.scale.y;
      return new Vector3(equipment.position.x, equipment.position.y, 0).addScaledVector(side, depth / 2 + 0.45);
    }
    const s = (index + 0.5) / Math.max(1, count);
    return this.rig.trackPoint(s * 0.6).setZ(0).addScaledVector(side, 0.95);
  }

  // The side of the line where people stand: away from the arms.
  private frontSide(): Vector3 {
    const arm = this.rig.arms[0];
    const along = this.rig.trackEnd.clone().sub(this.rig.trackStart).setZ(0).normalize();
    const normal = new Vector3(-along.y, along.x, 0);
    if (arm && arm.position.clone().sub(this.rig.trackStart).setZ(0).dot(normal) > 0) {
      normal.negate();
    }
    return normal;
  }
}
