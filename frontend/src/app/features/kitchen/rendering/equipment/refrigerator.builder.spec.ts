import { describe, it, expect } from 'vitest';
import { BoxGeometry, CylinderGeometry, Group, Mesh } from 'three';

import { KitchenLayoutBuilder } from '../layout/kitchen-layout.builder';
import type { KitchenEquipmentLayout } from '../../models/kitchen-config.model';

function createRefrigeratorConfiguration(): KitchenEquipmentLayout {
    return {
        equipment: [
            {
                id: 'refrigerator-01',
                name: 'Test Refrigerator',
                type: 'refrigerator',
                category: 'kitchen',
                position: { x: 0, y: 0, z: 0 },
                rotation: { x: 0, y: 0, z: 0 },
                dimensions: {
                    width: 1.2,
                    depth: 1,
                    height: 2,
                },
                scale: { x: 1, y: 1, z: 1 },
                model: { type: 'procedural' },
            },
        ]
    };
}

async function buildRefrigerator(): Promise<Group> {
    const builder = new KitchenLayoutBuilder();
    const result = await builder.build(createRefrigeratorConfiguration());
    const equipmentGroup = result.children[0] as Group;
    return equipmentGroup.children[0] as Group;
}

describe('Refrigerator Builder', () => {

    it('should build a refrigerator with body, plinth, doors, handles and vents', async () => {
        const refrigerator = await buildRefrigerator();

        expect(refrigerator.name).toBe('refrigerator-01');
        expect(refrigerator.children).toHaveLength(13);

        for (const component of refrigerator.children) {
            expect(component).toBeInstanceOf(Mesh);
        }
    });

    it('should create the carcass above the plinth', async () => {
        const body = (await buildRefrigerator()).children[0] as Mesh;
        const geometry = body.geometry as BoxGeometry;

        expect(geometry.parameters.width).toBeCloseTo(1.2);
        expect(geometry.parameters.height).toBeCloseTo(1);
        expect(geometry.parameters.depth).toBeCloseTo(1.88);
        expect(body.position.z).toBeCloseTo(1.06);
    });

    it('should create a full-width plinth instead of cabinet feet', async () => {
        const plinth = (await buildRefrigerator()).children[1] as Mesh;
        const geometry = plinth.geometry as BoxGeometry;

        expect(geometry.parameters.width).toBeCloseTo(1.164);
        expect(geometry.parameters.height).toBeCloseTo(0.96);
        expect(geometry.parameters.depth).toBeCloseTo(0.12);
        expect(plinth.position.z).toBeCloseTo(0.06);
    });

    it('should inset two doors inside a visible frame', async () => {
        const refrigerator = await buildRefrigerator();
        const [left, right] = [2, 4].map(
            (index) => refrigerator.children[index] as Mesh
        );

        for (const door of [left, right]) {
            const geometry = door.geometry as BoxGeometry;

            expect(geometry.parameters.width).toBeCloseTo(0.563);
            expect(geometry.parameters.height).toBeCloseTo(0.04);
            expect(geometry.parameters.depth).toBeCloseTo(1.664);
            expect(door.position.y).toBeCloseTo(-0.52);
            expect(door.position.z).toBeCloseTo(0.98);
        }

        expect(left.position.x).toBeCloseTo(-0.2905);
        expect(right.position.x).toBeCloseTo(0.2905);
    });

    it('should add a raised panel on each door', async () => {
        const refrigerator = await buildRefrigerator();
        const panels = [3, 5].map(
            (index) => refrigerator.children[index] as Mesh
        );

        for (const panel of panels) {
            const geometry = panel.geometry as BoxGeometry;

            expect(geometry.parameters.width).toBeCloseTo(0.513);
            expect(geometry.parameters.depth).toBeCloseTo(1.584);
            expect(panel.position.y).toBeCloseTo(-0.546);
        }
    });

    it('should place a long bar handle beside the door seam', async () => {
        const refrigerator = await buildRefrigerator();
        const [left, right] = [6, 7].map(
            (index) => refrigerator.children[index] as Mesh
        );

        for (const handle of [left, right]) {
            const geometry = handle.geometry as CylinderGeometry;

            expect(geometry.parameters.radiusTop).toBeCloseTo(0.012);
            expect(geometry.parameters.height).toBeCloseTo(1.36448);
            expect(handle.rotation.x).toBeCloseTo(Math.PI / 2);
            expect(handle.position.y).toBeCloseTo(-0.568);
            expect(handle.position.z).toBeCloseTo(0.98);
        }

        expect(left.position.x).toBeCloseTo(-0.07);
        expect(right.position.x).toBeCloseTo(0.07);
    });

    it('should vent the top with a grille and four louvers', async () => {
        const refrigerator = await buildRefrigerator();
        const grille = refrigerator.children[8] as Mesh;
        const geometry = grille.geometry as BoxGeometry;

        expect(geometry.parameters.width).toBeCloseTo(1.144);
        expect(geometry.parameters.depth).toBeCloseTo(0.16);
        expect(grille.position.z).toBeCloseTo(1.92);

        const louvers = refrigerator.children.slice(9) as Mesh[];

        expect(louvers).toHaveLength(4);

        for (const louver of louvers) {
            const louverGeometry = louver.geometry as BoxGeometry;

            expect(louverGeometry.parameters.width).toBeCloseTo(1.104);
            expect(louver.position.y).toBeCloseTo(-0.519);
        }
    });
});
