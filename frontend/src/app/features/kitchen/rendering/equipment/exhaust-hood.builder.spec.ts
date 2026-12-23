
import { describe, it, expect } from 'vitest';
import { BoxGeometry, Group, Mesh } from 'three';

import { KitchenLayoutBuilder } from '../layout/kitchen-layout.builder';
import type { KitchenEquipmentLayout } from '../../models/kitchen-config.model';

function createExhaustHoodConfiguration(): KitchenEquipmentLayout {
    return {
        equipment: [
            {
                id: 'exhaust-hood-01',
                name: 'Test Exhaust Hood',
                type: 'exhaust-hood',
                category: 'kitchen',
                position: { x: 0, y: 0, z: 0 },
                rotation: { x: 0, y: 0, z: 0 },
                dimensions: {
                    width: 2,
                    depth: 1,
                    height: 2,
                },
                scale: { x: 1, y: 1, z: 1 },
                model: { type: 'procedural' },
            },
        ]
    };
}

describe('Exhaust Hood Builder', () => {
    const builder = new KitchenLayoutBuilder();

    async function getExhaustHood(): Promise<Group> {
        const result = await builder.build(createExhaustHoodConfiguration());

        const equipmentGroup = result.children[0] as Group;
        return equipmentGroup.children[0] as Group;
    }

    it('should build an exhaust hood with six direct components', async () => {
        const hood = await getExhaustHood();

        expect(hood).toBeInstanceOf(Group);
        expect(hood.name).toBe('exhaust-hood-01');
        expect(hood.children).toHaveLength(6);

        for (const component of hood.children) {
            expect(component).toBeInstanceOf(Mesh);
        }
    });

    it('should create a solid canopy with the correct dimensions and position', async () => {
        const hood = await getExhaustHood();
        const body = hood.children[0] as Mesh;

        const geometry = body.geometry as BoxGeometry;

        expect(geometry.parameters.width).toBeCloseTo(2);
        expect(geometry.parameters.height).toBeCloseTo(1);
        expect(geometry.parameters.depth).toBeCloseTo(1.24);

        expect(body.position.x).toBeCloseTo(0);
        expect(body.position.y).toBeCloseTo(0);
        expect(body.position.z).toBeCloseTo(1.38);
    });

    it('should create four grease filters with the correct dimensions', async () => {
        const hood = await getExhaustHood();
        const filters = hood.children.slice(1, 5) as Mesh[];

        expect(filters).toHaveLength(4);

        for (const filter of filters) {
            const geometry = filter.geometry as BoxGeometry;

            expect(geometry.parameters.width).toBeCloseTo(0.4);
            expect(geometry.parameters.height).toBeCloseTo(0.55);
            expect(geometry.parameters.depth).toBeCloseTo(0.02);
        }
    });

    it('should position the four grease filters under the canopy', async () => {
        const hood = await getExhaustHood();
        const filters = hood.children.slice(1, 5) as Mesh[];

        const expectedXPositions = [-0.75, -0.25, 0.25, 0.75];

        filters.forEach((filter, index) => {
            expect(filter.position.x).toBeCloseTo(expectedXPositions[index]);
            expect(filter.position.y).toBeCloseTo(-0.08);
            expect(filter.position.z).toBeCloseTo(0.772);
        });
    });

    it('should create a short extraction duct centred on top', async () => {
        const hood = await getExhaustHood();
        const duct = hood.children[5] as Mesh;

        const geometry = duct.geometry as BoxGeometry;

        expect(geometry.parameters.width).toBeCloseTo(0.44);
        expect(geometry.parameters.height).toBeCloseTo(0.28);
        expect(geometry.parameters.depth).toBeCloseTo(0.44);

        expect(duct.position.x).toBeCloseTo(0);
        expect(duct.position.y).toBeCloseTo(0);
        expect(duct.position.z).toBeCloseTo(2.22);
    });
});
