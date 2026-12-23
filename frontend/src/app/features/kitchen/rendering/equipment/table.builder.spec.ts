
import { describe, it, expect } from 'vitest';
import { BoxGeometry, Group, Mesh } from 'three';

import { KitchenLayoutBuilder } from '../layout/kitchen-layout.builder';

import type { KitchenEquipmentLayout } from '../../models/kitchen-config.model';

function createTableConfiguration(): KitchenEquipmentLayout {
    return {
        equipment: [
            {
                id: 'table-01',
                name: 'Preparation Table',
                type: 'table',
                category: 'kitchen',
                position: { x: 0, y: 0, z: 0 },
                rotation: { x: 0, y: 0, z: 0 },
                dimensions: {
                    width: 2,
                    depth: 1,
                    height: 1
                },
                scale: { x: 1, y: 1, z: 1 },
                model: { type: 'procedural' }
            }
        ]
    };
}

describe('Table Builder', () => {

    describe('buildTable()', () => {

        it('should build a table with six mesh components', async () => {
            const config = createTableConfiguration();

            const builder = new KitchenLayoutBuilder();
            const result = await builder.build(config);

            const equipmentGroup = result.children[0] as Group;
            const tableGroup = equipmentGroup.children[0] as Group;

            expect(tableGroup.name).toBe('table-01');
            expect(tableGroup.children).toHaveLength(6);

            for (const component of tableGroup.children) {
                expect(component).toBeInstanceOf(Mesh);
            }
        });

        it('should create a tabletop with the configured dimensions', async () => {
            const config = createTableConfiguration();

            const builder = new KitchenLayoutBuilder();
            const result = await builder.build(config);

            const tableGroup = (result.children[0] as Group)
                .children[0] as Group;

            const tabletop = tableGroup.children[0] as Mesh;

            const geometry = tabletop.geometry as BoxGeometry;

            expect(geometry.parameters.width).toBe(2);
            expect(geometry.parameters.height).toBe(1);
            expect(geometry.parameters.depth).toBeCloseTo(0.06);
        });

        it('should position the four legs at the corners of the table', async () => {
            const config = createTableConfiguration();

            const builder = new KitchenLayoutBuilder();
            const result = await builder.build(config);

            const tableGroup = (result.children[0] as Group)
                .children[0] as Group;

            const legs = tableGroup.children.slice(1, 5) as Mesh[];

            expect(legs).toHaveLength(4);

            const expectedPositions = [
                { x: -0.97, y: -0.47 },
                { x: -0.97, y: 0.47 },
                { x: 0.97, y: -0.47 },
                { x: 0.97, y: 0.47 }
            ];

            legs.forEach((leg, index) => {
                expect(leg.position.x).toBeCloseTo(expectedPositions[index].x);
                expect(leg.position.y).toBeCloseTo(expectedPositions[index].y);
            });
        });

        it('should create legs with the correct height and vertical position', async () => {
            const config = createTableConfiguration();

            const builder = new KitchenLayoutBuilder();
            const result = await builder.build(config);

            const tableGroup = (result.children[0] as Group)
                .children[0] as Group;

            const legs = tableGroup.children.slice(1, 5) as Mesh[];

            for (const leg of legs) {
                expect((leg.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.94);

                expect(leg.position.z).toBeCloseTo(0.47);
            }
        });

        it('should create the lower shelf with the correct dimensions and position', async () => {
            const config = createTableConfiguration();

            const builder = new KitchenLayoutBuilder();
            const result = await builder.build(config);

            const tableGroup = (result.children[0] as Group)
                .children[0] as Group;

            const shelf = tableGroup.children[5] as Mesh;

            const geometry = shelf.geometry as BoxGeometry;

            expect(geometry.parameters.width).toBeCloseTo(1.88);
            expect(geometry.parameters.height).toBeCloseTo(0.88);
            expect(geometry.parameters.depth).toBeCloseTo(0.042);

            expect(shelf.position.x).toBe(0);
            expect(shelf.position.y).toBe(0);
            expect(shelf.position.z).toBeCloseTo(0.35);
        });

    });

});
