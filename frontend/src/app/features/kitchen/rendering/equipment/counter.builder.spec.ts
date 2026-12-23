
import { describe, it, expect } from 'vitest';
import { BoxGeometry, Group, Mesh } from 'three';

import { KitchenLayoutBuilder } from '../layout/kitchen-layout.builder';

import type { KitchenEquipmentLayout } from '../../models/kitchen-config.model';

function createCounterConfiguration(): KitchenEquipmentLayout {
    return {
        equipment: [
            {
                id: 'counter-01',
                name: 'Preparation Counter',
                type: 'counter',
                category: 'kitchen',
                position: { x: 0, y: 0, z: 0 },
                rotation: { x: 0, y: 0, z: 0 },
                dimensions: {
                    width: 1.5,
                    depth: 0.8,
                    height: 0.9
                },
                scale: { x: 1, y: 1, z: 1 },
                model: { type: 'procedural' }
            }
        ]
    };
}

describe('Counter Builder', () => {

    describe('buildCounter()', () => {

        it('should build a counter with ten mesh components', async () => {
            const config = createCounterConfiguration();

            const builder = new KitchenLayoutBuilder();
            const result = await builder.build(config);

            const equipmentGroup = result.children[0] as Group;
            const counterGroup = equipmentGroup.children[0] as Group;

            expect(counterGroup.name).toBe('counter-01');
            expect(counterGroup.children).toHaveLength(10);

            for (const component of counterGroup.children) {
                expect(component).toBeInstanceOf(Mesh);
            }
        });

        it('should create a countertop with the configured dimensions', async () => {
            const builder = new KitchenLayoutBuilder();
            const result = await builder.build(createCounterConfiguration());

            const counterGroup = result.children[0] as Group;
            const counterParts = counterGroup.children[0] as Group;

            const countertop = counterParts.children[0] as Mesh;

            expect((countertop.geometry as BoxGeometry).parameters.width).toBeCloseTo(1.5);
            expect((countertop.geometry as BoxGeometry).parameters.height).toBeCloseTo(0.8);
            expect((countertop.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.054);

            expect(countertop.position.z).toBeCloseTo(0.873);
        });

        it('should create a cabinet with the correct dimensions and position', async () => {
            const builder = new KitchenLayoutBuilder();
            const result = await builder.build(createCounterConfiguration());

            const counterGroup = result.children[0] as Group;
            const counterParts = counterGroup.children[0] as Group;

            const cabinet = counterParts.children[1] as Mesh;

            expect((cabinet.geometry as BoxGeometry).parameters.width).toBeCloseTo(1.404);
            expect((cabinet.geometry as BoxGeometry).parameters.height).toBeCloseTo(0.68);
            expect((cabinet.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.675);

            expect(cabinet.position.z).toBeCloseTo(0.5085);
        });

        it('should create two cabinet doors with the correct dimensions', async () => {
            const builder = new KitchenLayoutBuilder();
            const result = await builder.build(createCounterConfiguration());

            const counterGroup = result.children[0] as Group;
            const counterParts = counterGroup.children[0] as Group;

            const leftDoor = counterParts.children[2] as Mesh;
            const rightDoor = counterParts.children[3] as Mesh;

            expect((leftDoor.geometry as BoxGeometry).parameters.width).toBeCloseTo(0.682);
            expect((leftDoor.geometry as BoxGeometry).parameters.height).toBeCloseTo(0.025);
            expect((leftDoor.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.6075);

            expect((rightDoor.geometry as BoxGeometry).parameters.width).toBeCloseTo(0.682);
            expect((rightDoor.geometry as BoxGeometry).parameters.height).toBeCloseTo(0.025);
            expect((rightDoor.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.6075);

            expect(leftDoor.position.x).toBeCloseTo(-0.351);
            expect(rightDoor.position.x).toBeCloseTo(0.351);
        });

        it('should position the doors at the front of the cabinet', async () => {
            const builder = new KitchenLayoutBuilder();
            const result = await builder.build(createCounterConfiguration());

            const counterGroup = result.children[0] as Group;
            const counterParts = counterGroup.children[0] as Group;

            const leftDoor = counterParts.children[2] as Mesh;
            const rightDoor = counterParts.children[3] as Mesh;

            expect(leftDoor.position.y).toBeCloseTo(-0.3525);
            expect(rightDoor.position.y).toBeCloseTo(-0.3525);

            expect(leftDoor.position.z).toBeCloseTo(0.5085);
            expect(rightDoor.position.z).toBeCloseTo(0.5085);
        });

        it('should create two door handles with the correct dimensions', async () => {
            const builder = new KitchenLayoutBuilder();
            const result = await builder.build(createCounterConfiguration());

            const counterGroup = result.children[0] as Group;
            const counterParts = counterGroup.children[0] as Group;

            const leftHandle = counterParts.children[4] as Mesh;
            const rightHandle = counterParts.children[5] as Mesh;

            expect((leftHandle.geometry as BoxGeometry).parameters.width).toBeCloseTo(0.08424);
            expect((leftHandle.geometry as BoxGeometry).parameters.height).toBeCloseTo(0.035);
            expect((leftHandle.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.025);

            expect((rightHandle.geometry as BoxGeometry).parameters.width).toBeCloseTo(0.08424);
            expect((rightHandle.geometry as BoxGeometry).parameters.height).toBeCloseTo(0.035);
            expect((rightHandle.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.025);
        });

        it('should position the door handles correctly', async () => {
            const builder = new KitchenLayoutBuilder();
            const result = await builder.build(createCounterConfiguration());

            const counterGroup = result.children[0] as Group;
            const counterParts = counterGroup.children[0] as Group;

            const leftHandle = counterParts.children[4] as Mesh;
            const rightHandle = counterParts.children[5] as Mesh;

            expect(leftHandle.position.x).toBeCloseTo(-0.351);
            expect(rightHandle.position.x).toBeCloseTo(0.351);

            expect(leftHandle.position.y).toBeCloseTo(-0.3825);
            expect(rightHandle.position.y).toBeCloseTo(-0.3825);

            expect(leftHandle.position.z).toBeCloseTo(0.660375);
            expect(rightHandle.position.z).toBeCloseTo(0.660375);
        });

        it('should create four feet with the correct dimensions and positions', async () => {
            const builder = new KitchenLayoutBuilder();
            const result = await builder.build(createCounterConfiguration());

            const counterGroup = result.children[0] as Group;
            const counterParts = counterGroup.children[0] as Group;

            const feet = counterParts.children.slice(6, 10) as Mesh[];

            expect(feet).toHaveLength(4);

            for (const foot of feet) {
                expect((foot.geometry as BoxGeometry).parameters.width).toBeCloseTo(0.048);
                expect((foot.geometry as BoxGeometry).parameters.height).toBeCloseTo(0.048);
                expect((foot.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.171);

                expect(Math.abs(foot.position.x)).toBeCloseTo(0.678);
                expect(Math.abs(foot.position.y)).toBeCloseTo(0.328);
                expect(foot.position.z).toBeCloseTo(0.0855);
            }
        });

    });

});
