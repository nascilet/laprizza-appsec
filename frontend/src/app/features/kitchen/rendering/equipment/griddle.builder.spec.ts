
import { describe, it, expect } from 'vitest';
import { BoxGeometry, Group, Mesh } from 'three';

import { KitchenLayoutBuilder } from '../layout/kitchen-layout.builder';
import type { KitchenEquipmentLayout } from '../../models/kitchen-config.model';

function createGriddleConfiguration(): KitchenEquipmentLayout {
    return {
        equipment: [
            {
                id: 'griddle-01',
                name: 'Test Griddle',
                type: 'griddle',
                category: 'kitchen',
                position: { x: 0, y: 0, z: 0 },
                rotation: { x: 0, y: 0, z: 0 },
                dimensions: {
                    width: 1.2,
                    depth: 1,
                    height: 1,
                },
                scale: { x: 1, y: 1, z: 1 },
                model: { type: 'procedural' },
            },
        ]
    };
}

describe('Griddle Builder', () => {
    const builder = new KitchenLayoutBuilder();

    async function getGriddle(): Promise<Group> {
        const result = await builder.build(createGriddleConfiguration());

        const equipmentGroup = result.children[0] as Group;
        return equipmentGroup.children[0] as Group;
    }

    it('should build a griddle with eleven direct components', async () => {
        const griddle = await getGriddle();

        expect(griddle).toBeInstanceOf(Group);
        expect(griddle.name).toBe('griddle-01');
        expect(griddle.children).toHaveLength(11);

        for (const component of griddle.children) {
            expect(component).toBeInstanceOf(Mesh);
        }
    });

    it('should create the main body with the correct dimensions and position', async () => {
        const griddle = await getGriddle();
        const body = griddle.children[0] as Mesh;

        const geometry = body.geometry as BoxGeometry;

        expect(geometry.parameters.width).toBeCloseTo(1.2);
        expect(geometry.parameters.height).toBeCloseTo(1);
        expect(geometry.parameters.depth).toBeCloseTo(0.72);

        expect(body.position.z).toBeCloseTo(0.36);
    });

    it('should create the cooking plate with the correct dimensions', async () => {
        const griddle = await getGriddle();
        const cookingPlate = griddle.children[1] as Mesh;

        const geometry = cookingPlate.geometry as BoxGeometry;

        expect(geometry.parameters.width).toBeCloseTo(1.104);
        expect(geometry.parameters.height).toBeCloseTo(0.88);
        expect(geometry.parameters.depth).toBeCloseTo(0.06);
    });

    it('should position the cooking plate above the main body', async () => {
        const griddle = await getGriddle();
        const cookingPlate = griddle.children[1] as Mesh;

        expect(cookingPlate.position.x).toBeCloseTo(0);
        expect(cookingPlate.position.y).toBeCloseTo(0);
        expect(cookingPlate.position.z).toBeCloseTo(0.75);
    });

    it('should create the rear guard with the correct dimensions', async () => {
        const griddle = await getGriddle();
        const rearGuard = griddle.children[2] as Mesh;

        const geometry = rearGuard.geometry as BoxGeometry;

        expect(geometry.parameters.width).toBeCloseTo(1.104);
        expect(geometry.parameters.height).toBeCloseTo(0.04);
        expect(geometry.parameters.depth).toBeCloseTo(0.12);
    });

    it('should position the rear guard behind the cooking plate', async () => {
        const griddle = await getGriddle();
        const rearGuard = griddle.children[2] as Mesh;

        expect(rearGuard.position.x).toBeCloseTo(0);
        expect(rearGuard.position.y).toBeCloseTo(0.42);
        expect(rearGuard.position.z).toBeCloseTo(0.84);
    });

    it('should create the grease tray with the correct dimensions', async () => {
        const griddle = await getGriddle();
        const greaseTray = griddle.children[3] as Mesh;

        const geometry = greaseTray.geometry as BoxGeometry;

        expect(geometry.parameters.width).toBeCloseTo(0.8832);
        expect(geometry.parameters.height).toBeCloseTo(0.08);
        expect(geometry.parameters.depth).toBeCloseTo(0.035);
    });

    it('should position the grease tray at the front of the griddle', async () => {
        const griddle = await getGriddle();
        const greaseTray = griddle.children[3] as Mesh;

        expect(greaseTray.position.x).toBeCloseTo(0);
        expect(greaseTray.position.y).toBeCloseTo(-0.54);
        expect(greaseTray.position.z).toBeCloseTo(0.252);
    });

    it('should create the control panel with the correct dimensions and position', async () => {
        const griddle = await getGriddle();
        const controlPanel = griddle.children[4] as Mesh;

        const geometry = controlPanel.geometry as BoxGeometry;

        expect(geometry.parameters.width).toBeCloseTo(0.84);
        expect(geometry.parameters.height).toBeCloseTo(0.04);
        expect(geometry.parameters.depth).toBeCloseTo(0.12);

        expect(controlPanel.position.x).toBeCloseTo(0);
        expect(controlPanel.position.y).toBeCloseTo(-0.52);
        expect(controlPanel.position.z).toBeCloseTo(0.5184);
    });

    it('should create two temperature control knobs with the correct dimensions', async () => {
        const griddle = await getGriddle();
        const knobs = griddle.children.slice(5, 7) as Mesh[];

        expect(knobs).toHaveLength(2);

        for (const knob of knobs) {
            const geometry = knob.geometry as BoxGeometry;

            expect(geometry.parameters.width).toBeCloseTo(0.07);
            expect(geometry.parameters.height).toBeCloseTo(0.035);
            expect(geometry.parameters.depth).toBeCloseTo(0.07);
        }
    });

    it('should position the two temperature control knobs correctly', async () => {
        const griddle = await getGriddle();
        const knobs = griddle.children.slice(5, 7) as Mesh[];

        expect(knobs[0].position.x).toBeCloseTo(-0.12);
        expect(knobs[1].position.x).toBeCloseTo(0.12);

        for (const knob of knobs) {
            expect(knob.position.y).toBeCloseTo(-0.545);
            expect(knob.position.z).toBeCloseTo(0.5184);
        }
    });

    it('should create four feet with the correct dimensions', async () => {
        const griddle = await getGriddle();
        const feet = griddle.children.slice(7, 11) as Mesh[];

        expect(feet).toHaveLength(4);

        for (const foot of feet) {
            const geometry = foot.geometry as BoxGeometry;

            expect(geometry.parameters.width).toBeCloseTo(0.08);
            expect(geometry.parameters.height).toBeCloseTo(0.08);
            expect(geometry.parameters.depth).toBeCloseTo(0.05);
        }
    });

    it('should position the four feet correctly', async () => {
        const griddle = await getGriddle();
        const feet = griddle.children.slice(7, 11) as Mesh[];

        const expectedPositions = [
            { x: -0.456, y: -0.38 },
            { x: -0.456, y: 0.38 },
            { x: 0.456, y: -0.38 },
            { x: 0.456, y: 0.38 },
        ];

        feet.forEach((foot, index) => {
            expect(foot.position.x).toBeCloseTo(expectedPositions[index].x);
            expect(foot.position.y).toBeCloseTo(expectedPositions[index].y);
            expect(foot.position.z).toBeCloseTo(0.025);
        });
    });
});
