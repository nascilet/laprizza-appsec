import {
    BoxGeometry,
    Group,
    Mesh,
    MeshStandardMaterial,
} from 'three';

import type {
    KitchenEquipment,
    KitchenEquipmentLayout,
} from '../../models/kitchen-config.model';
import { loadGlb } from '../assembly-line/glb-loader';
import { disposeObjectResources } from '../dispose-object-resources';
import { buildCounter } from '../equipment/counter.builder';
import { buildDeepFryer } from '../equipment/deep-fryer.builder';
import { buildDishwasher } from '../equipment/dishwasher.builder';
import { buildExhaustHood } from '../equipment/exhaust-hood.builder';
import { buildGriddle } from '../equipment/griddle.builder';
import { buildGrill } from '../equipment/grill.builder';
import { buildRefrigerator } from '../equipment/refrigerator.builder';
import { buildTable } from '../equipment/table.builder';

export class KitchenLayoutBuilder {
    async build(config: KitchenEquipmentLayout): Promise<Group> {
        const kitchenGroup = new Group();
        kitchenGroup.name = 'kitchen-equipment';

        const results = await Promise.allSettled(config.equipment
            .filter(equipment => equipment.category !== 'assembly-line')
            .map(equipment => this.buildEquipment(equipment)));

        for (const result of results) {
            if (result.status === 'fulfilled') {
                kitchenGroup.add(result.value);
            }
        }
        const failed = results.find(result => result.status === 'rejected');
        if (failed) {
            disposeObjectResources(kitchenGroup);
            throw failed.reason;
        }

        return kitchenGroup;
    }

    private async buildEquipment(equipment: KitchenEquipment): Promise<Group> {
        const equipmentGroup = new Group();
        equipmentGroup.name = equipment.id;
        const geometry = equipment.model.type === 'gltf'
            ? await loadGlb(equipment.model.url, equipment.dimensions)
            : this.buildGeometry(equipment);
        equipmentGroup.add(geometry);

        equipmentGroup.position.set(
            equipment.position.x,
            equipment.position.y,
            equipment.position.z
        );

        equipmentGroup.rotation.set(
            equipment.rotation.x,
            equipment.rotation.y,
            equipment.rotation.z
        );

        equipmentGroup.scale.set(
            equipment.scale.x,
            equipment.scale.y,
            equipment.scale.z
        );

        return equipmentGroup;
    }

    private buildGeometry(equipment: KitchenEquipment): Group {
        switch (equipment.type) {
            case 'table':
                return buildTable(equipment);
            case 'counter':
                return buildCounter(equipment);
            case 'refrigerator':
                return buildRefrigerator(equipment);
            case 'dishwasher':
                return buildDishwasher(equipment);
            case 'deep-fryer':
                return buildDeepFryer(equipment);
            case 'grill':
                return buildGrill(equipment);
            case 'griddle':
                return buildGriddle(equipment);
            case 'exhaust-hood':
                return buildExhaustHood(equipment);
            default:
                return placeholder(equipment);
        }
    }
}

function placeholder(equipment: KitchenEquipment): Group {
    const { width, depth, height } = equipment.dimensions;
    const group = new Group();
    const mesh = new Mesh(
        new BoxGeometry(width, depth, height),
        new MeshStandardMaterial({
            color: 0x9b9b9b,
            roughness: 0.7,
            metalness: 0.2,
        })
    );
    mesh.position.z = height / 2;
    group.add(mesh);
    return group;
}
