
import { describe, it, expect, vi } from 'vitest';
import { Box3, BoxGeometry, Group, Mesh, Vector3 } from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';

import { KitchenLayoutBuilder } from './kitchen-layout.builder';
import type { KitchenEquipmentLayout, KitchenEquipment } from '../../models/kitchen-config.model';

const importedEquipment: KitchenEquipment = {
    id: 'imported-table',
    name: 'Imported table',
    type: 'table',
    category: 'kitchen',
    position: { x: 2, y: 1, z: 0 },
    rotation: { x: 0, y: 0, z: Math.PI / 2 },
    dimensions: { width: 3, depth: 1.5, height: 3 },
    scale: { x: 1, y: 2, z: 1 },
    model: { type: 'gltf', url: '/models/table.glb' },
};

const importConfiguration = {
    equipment: [importedEquipment],
};

describe('KitchenLayoutBuilder', () => {

    it('loads the configured model, fits it to the equipment and applies its transform', async () => {
        const scene = new Group();
        scene.add(new Mesh(new BoxGeometry(1, 2, 1)));
        const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockResolvedValue({ scene } as GLTF);

        try {
            const layout = await new KitchenLayoutBuilder().build(importConfiguration);
            const equipment = layout.getObjectByName(importedEquipment.id)!;
            const modelBounds = new Box3().setFromObject(equipment.children[0]);
            const size = modelBounds.getSize(new Vector3());

            expect(load).toHaveBeenCalledExactlyOnceWith('/models/table.glb');
            expect(size.x).toBeCloseTo(1.5);
            expect(size.y).toBeCloseTo(1.5);
            expect(size.z).toBeCloseTo(3);
            expect(modelBounds.min.z).toBeCloseTo(0);
            expect(equipment.position.toArray()).toEqual([2, 1, 0]);
            expect(equipment.rotation.z).toBeCloseTo(Math.PI / 2);
            expect(equipment.scale.toArray()).toEqual([1, 2, 1]);
        } finally {
            load.mockRestore();
        }
    });

    it('rejects a missing configured model without substituting procedural equipment', async () => {
        const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockRejectedValue(new Error('Model unavailable'));

        try {
            await expect(new KitchenLayoutBuilder().build(importConfiguration)).rejects.toThrow('Model unavailable');
        } finally {
            load.mockRestore();
        }
    });

    describe('build()', () => {

        it('should return a Three.js Group', async () => {

            const config: KitchenEquipmentLayout = {
                equipment: []
            };

            const builder = new KitchenLayoutBuilder();

            const result = await builder.build(config);

            expect(result).toBeInstanceOf(Group);
        });

        it('should assign the name kitchen-equipment to the group', async () => {

            const config: KitchenEquipmentLayout = {
                equipment: []
            };

            const builder = new KitchenLayoutBuilder();

            const result = await builder.build(config);

            expect(result.name).toBe('kitchen-equipment');
        });

        it('should add all configured equipment to the kitchen group', async () => {

            const config: KitchenEquipmentLayout = {
                equipment: [
                    {
                        id: 'table-01',
                        name: 'Preparation Table',
                        type: 'table',
                        category: 'kitchen',
                        position: { x: 0, y: 0, z: 0 },
                        rotation: { x: 0, y: 0, z: 0 },
                        dimensions: { width: 2, depth: 1, height: 1 },
                        scale: { x: 1, y: 1, z: 1 },
                        model: { type: 'procedural' }
                    },
                    {
                        id: 'counter-01',
                        name: 'Preparation Counter',
                        type: 'counter',
                        category: 'assembly-line',
                        position: { x: 2, y: 0, z: 0 },
                        rotation: { x: 0, y: 0, z: 0 },
                        dimensions: { width: 1.5, depth: 0.8, height: 0.9 },
                        scale: { x: 1, y: 1, z: 1 },
                        model: { type: 'procedural' }
                    },
                    {
                        id: 'fridge-01',
                        name: 'Refrigerator',
                        type: 'refrigerator',
                        category: 'kitchen',
                        position: { x: -2, y: 0, z: 0 },
                        rotation: { x: 0, y: 0, z: 0 },
                        dimensions: { width: 1, depth: 1, height: 2 },
                        scale: { x: 1, y: 1, z: 1 },
                        model: { type: 'procedural' }
                    }
                ]
            };

            const builder = new KitchenLayoutBuilder();

            const result = await builder.build(config);

            expect(result.children).toHaveLength(2);
        });

        it('should preserve the identifiers of all equipment groups', async () => {

            const config: KitchenEquipmentLayout = {
                equipment: [
                    {
                        id: 'table-01',
                        name: 'Preparation Table',
                        type: 'table',
                        category: 'kitchen',
                        position: { x: 0, y: 0, z: 0 },
                        rotation: { x: 0, y: 0, z: 0 },
                        dimensions: { width: 2, depth: 1, height: 1 },
                        scale: { x: 1, y: 1, z: 1 },
                        model: { type: 'procedural' }
                    },
                    {
                        id: 'counter-01',
                        name: 'Preparation Counter',
                        type: 'counter',
                        category: 'assembly-line',
                        position: { x: 2, y: 0, z: 0 },
                        rotation: { x: 0, y: 0, z: 0 },
                        dimensions: { width: 1.5, depth: 0.8, height: 0.9 },
                        scale: { x: 1, y: 1, z: 1 },
                        model: { type: 'procedural' }
                    },
                    {
                        id: 'fridge-01',
                        name: 'Refrigerator',
                        type: 'refrigerator',
                        category: 'kitchen',
                        position: { x: -2, y: 0, z: 0 },
                        rotation: { x: 0, y: 0, z: 0 },
                        dimensions: { width: 1, depth: 1, height: 2 },
                        scale: { x: 1, y: 1, z: 1 },
                        model: { type: 'procedural' }
                    }
                ]
            };

            const builder = new KitchenLayoutBuilder();

            const result = await builder.build(config);

            expect(result.children.map(child => child.name)).toEqual([
                'table-01',
                'fridge-01'
            ]);
        });

        it('should return an empty group when no equipment is configured', async () => {

            const config: KitchenEquipmentLayout = {
                equipment: []
            };

            const builder = new KitchenLayoutBuilder();

            const result = await builder.build(config);

            expect(result).toBeInstanceOf(Group);
            expect(result.name).toBe('kitchen-equipment');
            expect(result.children).toHaveLength(0);
        });

        it('should preserve the X, Y and Z position of an equipment group', async () => {
            const config: KitchenEquipmentLayout = {
                equipment: [
                    {
                        id: 'table-01',
                        name: 'Preparation Table',
                        type: 'table',
                        category: 'kitchen',
                        position: { x: 2, y: 1, z: 0 },
                        rotation: { x: 0, y: 0, z: 0 },
                        dimensions: { width: 2, depth: 1, height: 1 },
                        scale: { x: 1, y: 1, z: 1 },
                        model: { type: 'procedural' }
                    }
                ]
            };

            const builder = new KitchenLayoutBuilder();

            const result = await builder.build(config);
            const equipmentGroup = result.children[0] as Group;

            expect(equipmentGroup.position.x).toBe(2);
            expect(equipmentGroup.position.y).toBe(1);
            expect(equipmentGroup.position.z).toBe(0);
        });

        it('should preserve the rotation of an equipment group', async () => {
            const config: KitchenEquipmentLayout = {
                equipment: [
                    {
                        id: 'table-01',
                        name: 'Preparation Table',
                        type: 'table',
                        category: 'kitchen',
                        position: { x: 0, y: 0, z: 0 },
                        rotation: {
                            x: Math.PI / 4,
                            y: Math.PI / 6,
                            z: Math.PI / 2
                        },
                        dimensions: { width: 2, depth: 1, height: 1 },
                        scale: { x: 1, y: 1, z: 1 },
                        model: { type: 'procedural' }
                    }
                ]
            };

            const builder = new KitchenLayoutBuilder();

            const result = await builder.build(config);
            const equipmentGroup = result.children[0] as Group;

            expect(equipmentGroup.rotation.x).toBeCloseTo(Math.PI / 4);
            expect(equipmentGroup.rotation.y).toBeCloseTo(Math.PI / 6);
            expect(equipmentGroup.rotation.z).toBeCloseTo(Math.PI / 2);
        });

        it('should preserve the position of each equipment independently', async () => {
            const config: KitchenEquipmentLayout = {
                equipment: [
                    {
                        id: 'table-01',
                        name: 'Preparation Table',
                        type: 'table',
                        category: 'kitchen',
                        position: { x: 2, y: 1, z: 0 },
                        rotation: { x: 0, y: 0, z: 0 },
                        dimensions: { width: 2, depth: 1, height: 1 },
                        scale: { x: 1, y: 1, z: 1 },
                        model: { type: 'procedural' }
                    },
                    {
                        id: 'counter-01',
                        name: 'Preparation Counter',
                        type: 'counter',
                        category: 'kitchen',
                        position: { x: -2, y: 3, z: 0 },
                        rotation: { x: 0, y: 0, z: 0 },
                        dimensions: { width: 1.5, depth: 0.8, height: 0.9 },
                        scale: { x: 1, y: 1, z: 1 },
                        model: { type: 'procedural' }
                    }
                ]
            };

            const builder = new KitchenLayoutBuilder();

            const result = await builder.build(config);

            const tableGroup = result.children[0] as Group;
            const counterGroup = result.children[1] as Group;

            expect(tableGroup.position.x).toBe(2);
            expect(tableGroup.position.y).toBe(1);

            expect(counterGroup.position.x).toBe(-2);
            expect(counterGroup.position.y).toBe(3);
        });

        it('should preserve the rotation of each equipment independently', async () => {
            const config: KitchenEquipmentLayout = {
                equipment: [
                    {
                        id: 'table-01',
                        name: 'Preparation Table',
                        type: 'table',
                        category: 'kitchen',
                        position: { x: 0, y: 0, z: 0 },
                        rotation: { x: 0, y: 0, z: 0 },
                        dimensions: { width: 2, depth: 1, height: 1 },
                        scale: { x: 1, y: 1, z: 1 },
                        model: { type: 'procedural' }
                    },
                    {
                        id: 'counter-01',
                        name: 'Preparation Counter',
                        type: 'counter',
                        category: 'kitchen',
                        position: { x: 2, y: 0, z: 0 },
                        rotation: { x: 0, y: 0, z: Math.PI / 2 },
                        dimensions: { width: 1.5, depth: 0.8, height: 0.9 },
                        scale: { x: 1, y: 1, z: 1 },
                        model: { type: 'procedural' }
                    }
                ]
            };

            const builder = new KitchenLayoutBuilder();

            const result = await builder.build(config);

            const tableGroup = result.children[0] as Group;
            const counterGroup = result.children[1] as Group;

            expect(tableGroup.rotation.z).toBeCloseTo(0);
            expect(counterGroup.rotation.z).toBeCloseTo(Math.PI / 2);
        });

        it('should preserve both position and rotation when building multiple equipment types', async () => {
            const config: KitchenEquipmentLayout = {
                equipment: [
                    {
                        id: 'table-01',
                        name: 'Preparation Table',
                        type: 'table',
                        category: 'kitchen',
                        position: { x: 1, y: 2, z: 0 },
                        rotation: { x: 0, y: 0, z: 0 },
                        dimensions: { width: 2, depth: 1, height: 1 },
                        scale: { x: 1, y: 1, z: 1 },
                        model: { type: 'procedural' }
                    },
                    {
                        id: 'fridge-01',
                        name: 'Refrigerator',
                        type: 'refrigerator',
                        category: 'kitchen',
                        position: { x: -2, y: -1, z: 0 },
                        rotation: { x: 0, y: 0, z: Math.PI },
                        dimensions: { width: 1, depth: 1, height: 2 },
                        scale: { x: 1, y: 1, z: 1 },
                        model: { type: 'procedural' }
                    }
                ]
            };

            const builder = new KitchenLayoutBuilder();

            const result = await builder.build(config);

            const tableGroup = result.children[0] as Group;
            const fridgeGroup = result.children[1] as Group;

            expect(tableGroup.position.x).toBe(1);
            expect(tableGroup.position.y).toBe(2);
            expect(tableGroup.rotation.z).toBeCloseTo(0);

            expect(fridgeGroup.position.x).toBe(-2);
            expect(fridgeGroup.position.y).toBe(-1);
            expect(fridgeGroup.rotation.z).toBeCloseTo(Math.PI);
        });

    });

});
