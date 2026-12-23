import { describe, it, expect } from 'vitest';
import { Group } from 'three';

import { KitchenLayoutBuilder } from './kitchen-layout.builder';
import type { KitchenEquipmentLayout } from '../../models/kitchen-config.model';

describe('KitchenLayoutBuilder - Integration Tests', () => {

    describe('build()', () => {

        it('should build a kitchen containing different equipment types', async () => {

            const config: KitchenEquipmentLayout = {
                equipment: [
                    {
                        id: 'table-01',
                        name: 'Preparation Table',
                        type: 'table',
                        category: 'kitchen',
                        position: { x: 1, y: 1, z: 0 },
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
                        position: { x: 3, y: 1, z: 0 },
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
                        position: { x: -2, y: 1, z: 0 },
                        rotation: { x: 0, y: 0, z: 0 },
                        dimensions: { width: 1, depth: 1, height: 2 },
                        scale: { x: 1, y: 1, z: 1 },
                        model: { type: 'procedural' }
                    },
                    {
                        id: 'grill-01',
                        name: 'Grill',
                        type: 'grill',
                        category: 'kitchen',
                        position: { x: -3, y: -1, z: 0 },
                        rotation: { x: 0, y: 0, z: 0 },
                        dimensions: { width: 1.2, depth: 1, height: 1 },
                        scale: { x: 1, y: 1, z: 1 },
                        model: { type: 'procedural' }
                    }
                ]
            };

            const builder = new KitchenLayoutBuilder();

            const result = await builder.build(config);

            expect(result).toBeInstanceOf(Group);
            expect(result.name).toBe('kitchen-equipment');
            expect(result.children).toHaveLength(3);
        });

        it('should create a separate group for each equipment item', async () => {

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
                        id: 'fridge-01',
                        name: 'Refrigerator',
                        type: 'refrigerator',
                        category: 'kitchen',
                        position: { x: 2, y: 0, z: 0 },
                        rotation: { x: 0, y: 0, z: 0 },
                        dimensions: { width: 1, depth: 1, height: 2 },
                        scale: { x: 1, y: 1, z: 1 },
                        model: { type: 'procedural' }
                    }
                ]
            };

            const builder = new KitchenLayoutBuilder();

            const result = await builder.build(config);

            expect(result.children[0]).toBeInstanceOf(Group);
            expect(result.children[1]).toBeInstanceOf(Group);

            expect(result.children[0].name).toBe('table-01');
            expect(result.children[1].name).toBe('fridge-01');
        });

        it('should create meshes inside each equipment group', async () => {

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
                        id: 'grill-01',
                        name: 'Grill',
                        type: 'grill',
                        category: 'kitchen',
                        position: { x: 2, y: 0, z: 0 },
                        rotation: { x: 0, y: 0, z: 0 },
                        dimensions: { width: 1.2, depth: 1, height: 1 },
                        scale: { x: 1, y: 1, z: 1 },
                        model: { type: 'procedural' }
                    }
                ]
            };

            const builder = new KitchenLayoutBuilder();

            const result = await builder.build(config);

            const tableGroup = result.children[0] as Group;
            const grillGroup = result.children[1] as Group;

            expect(tableGroup.children.length).toBeGreaterThan(0);
            expect(grillGroup.children.length).toBeGreaterThan(0);

            expect(tableGroup.getObjectsByProperty('type', 'Mesh').length).toBeGreaterThan(0);
            expect(grillGroup.getObjectsByProperty('type', 'Mesh').length).toBeGreaterThan(0);
        });

        it('should preserve the position and rotation of all equipment in the same kitchen', async () => {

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
                        id: 'counter-01',
                        name: 'Preparation Counter',
                        type: 'counter',
                        category: 'assembly-line',
                        position: { x: -2, y: 1, z: 0 },
                        rotation: { x: 0, y: 0, z: Math.PI / 2 },
                        dimensions: { width: 1.5, depth: 0.8, height: 0.9 },
                        scale: { x: 1, y: 1, z: 1 },
                        model: { type: 'procedural' }
                    },
                    {
                        id: 'fridge-01',
                        name: 'Refrigerator',
                        type: 'refrigerator',
                        category: 'kitchen',
                        position: { x: 3, y: -2, z: 0 },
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

            expect(fridgeGroup.position.x).toBe(3);
            expect(fridgeGroup.position.y).toBe(-2);
            expect(fridgeGroup.rotation.z).toBeCloseTo(Math.PI);
        });

        it('should not mix the meshes belonging to different equipment groups', async () => {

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
                        id: 'fridge-01',
                        name: 'Refrigerator',
                        type: 'refrigerator',
                        category: 'kitchen',
                        position: { x: 2, y: 0, z: 0 },
                        rotation: { x: 0, y: 0, z: 0 },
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

            expect(tableGroup.getObjectsByProperty('type', 'Mesh').length).toBeGreaterThan(0);
            expect(fridgeGroup.getObjectsByProperty('type', 'Mesh').length).toBeGreaterThan(0);

            expect(tableGroup.children).not.toBe(fridgeGroup.children);
            expect(tableGroup.children[0]).not.toBe(fridgeGroup.children[0]);
        });

    });

});
