
import { describe, it, expect } from 'vitest';
import { BoxGeometry, Group, Mesh } from 'three';

import { KitchenLayoutBuilder } from '../layout/kitchen-layout.builder';
import type { KitchenEquipmentLayout } from '../../models/kitchen-config.model';

function createGrillConfiguration(): KitchenEquipmentLayout {
    return {
        equipment: [
            {
                id: 'grill-01',
                name: 'Test Grill',
                type: 'grill',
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

describe('Grill Builder', () => {

    it('should build a grill with twenty-three direct components', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createGrillConfiguration());

        const equipmentGroup = result.children[0] as Group;
        const grill = equipmentGroup.children[0] as Group;

        expect(grill.name).toBe('grill-01');
        expect(grill.children).toHaveLength(13);

        expect(grill.children[0]).toBeInstanceOf(Mesh);
        expect(grill.children[1]).toBeInstanceOf(Group);
        expect(grill.children[2]).toBeInstanceOf(Mesh);
    });

    it('should create the main body with the correct dimensions and position', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createGrillConfiguration());

        const grill = (result.children[0] as Group).children[0] as Group;
        const body = grill.children[0] as Mesh;

        const geometry = body.geometry as BoxGeometry;

        expect(geometry.parameters.width).toBeCloseTo(1.2);
        expect(geometry.parameters.height).toBeCloseTo(1);
        expect(geometry.parameters.depth).toBeCloseTo(0.75);

        expect(body.position.z).toBeCloseTo(0.375);
    });

    it('should create a grate with thirteen mesh components', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createGrillConfiguration());

        const grill = (result.children[0] as Group).children[0] as Group;
        const grate = grill.children[1] as Group;

        expect(grate).toBeInstanceOf(Group);
        expect(grate.children).toHaveLength(13);

        for (const component of grate.children) {
            expect(component).toBeInstanceOf(Mesh);
        }
    });

    it('should create eleven parallel grate bars with the correct dimensions', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createGrillConfiguration());

        const grill = (result.children[0] as Group).children[0] as Group;
        const grate = grill.children[1] as Group;

        const firstBar = grate.children[0] as Mesh;
        const lastBar = grate.children[10] as Mesh;

        const firstGeometry = firstBar.geometry as BoxGeometry;
        const lastGeometry = lastBar.geometry as BoxGeometry;

        expect(firstGeometry.parameters.width).toBeCloseTo(1.056);
        expect(firstGeometry.parameters.height).toBeCloseTo(0.025);
        expect(firstGeometry.parameters.depth).toBeCloseTo(0.025);

        expect(lastGeometry.parameters.width).toBeCloseTo(1.056);
        expect(lastGeometry.parameters.height).toBeCloseTo(0.025);
        expect(lastGeometry.parameters.depth).toBeCloseTo(0.025);

        expect(firstBar.position.y).toBeCloseTo(-0.41);
        expect(lastBar.position.y).toBeCloseTo(0.41);
    });

    it('should create two lateral grate supports', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createGrillConfiguration());

        const grill = (result.children[0] as Group).children[0] as Group;
        const grate = grill.children[1] as Group;

        const leftSupport = grate.children[11] as Mesh;
        const rightSupport = grate.children[12] as Mesh;

        const geometry = leftSupport.geometry as BoxGeometry;

        expect(geometry.parameters.width).toBeCloseTo(0.025);
        expect(geometry.parameters.height).toBeCloseTo(0.82);
        expect(geometry.parameters.depth).toBeCloseTo(0.025);

        expect(leftSupport.position.x).toBeCloseTo(-0.528);
        expect(rightSupport.position.x).toBeCloseTo(0.528);
    });

    it('should position the grate above the main body', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createGrillConfiguration());

        const grill = (result.children[0] as Group).children[0] as Group;
        const grate = grill.children[1] as Group;

        expect(grate.position.z).toBeCloseTo(0.79);
    });

    it('should create three burners with the correct dimensions', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createGrillConfiguration());

        const grill = (result.children[0] as Group).children[0] as Group;
        const burners = grill.children.slice(2, 5) as Mesh[];

        expect(burners).toHaveLength(3);

        for (const burner of burners) {
            const geometry = burner.geometry as BoxGeometry;

            expect(geometry.parameters.width).toBeCloseTo(0.2464);
            expect(geometry.parameters.height).toBeCloseTo(0.533);
            expect(geometry.parameters.depth).toBeCloseTo(0.04);
        }
    });

    it('should position the three burners correctly', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createGrillConfiguration());

        const grill = (result.children[0] as Group).children[0] as Group;
        const burners = grill.children.slice(2, 5) as Mesh[];

        expect(burners[0].position.x).toBeCloseTo(-0.3696);
        expect(burners[1].position.x).toBeCloseTo(0);
        expect(burners[2].position.x).toBeCloseTo(0.3696);

        for (const burner of burners) {
            expect(burner.position.y).toBeCloseTo(0);
            expect(burner.position.z).toBeCloseTo(0.67);
        }
    });

    it('should create the control panel with the correct dimensions and position', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createGrillConfiguration());

        const grill = (result.children[0] as Group).children[0] as Group;
        const controlPanel = grill.children[5] as Mesh;

        const geometry = controlPanel.geometry as BoxGeometry;

        expect(geometry.parameters.width).toBeCloseTo(0.78);
        expect(geometry.parameters.height).toBeCloseTo(0.04);
        expect(geometry.parameters.depth).toBeCloseTo(0.12);

        expect(controlPanel.position.x).toBeCloseTo(0);
        expect(controlPanel.position.y).toBeCloseTo(-0.52);
        expect(controlPanel.position.z).toBeCloseTo(0.4875);
    });

    it('should create three control knobs with the correct dimensions', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createGrillConfiguration());

        const grill = (result.children[0] as Group).children[0] as Group;
        const knobs = grill.children.slice(6, 9) as Mesh[];

        expect(knobs).toHaveLength(3);

        for (const knob of knobs) {
            const geometry = knob.geometry as BoxGeometry;

            expect(geometry.parameters.width).toBeCloseTo(0.07);
            expect(geometry.parameters.height).toBeCloseTo(0.035);
            expect(geometry.parameters.depth).toBeCloseTo(0.07);
        }
    });

    it('should position the three control knobs correctly', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createGrillConfiguration());

        const grill = (result.children[0] as Group).children[0] as Group;
        const knobs = grill.children.slice(6, 9) as Mesh[];

        expect(knobs[0].position.x).toBeCloseTo(-0.216);
        expect(knobs[1].position.x).toBeCloseTo(0);
        expect(knobs[2].position.x).toBeCloseTo(0.216);

        for (const knob of knobs) {
            expect(knob.position.y).toBeCloseTo(-0.545);
            expect(knob.position.z).toBeCloseTo(0.4875);
        }
    });

    it('should create four feet with the correct dimensions and positions', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createGrillConfiguration());

        const grill = (result.children[0] as Group).children[0] as Group;
        const feet = grill.children.slice(9, 13) as Mesh[];

        expect(feet).toHaveLength(4);

        for (const foot of feet) {
            const geometry = foot.geometry as BoxGeometry;

            expect(geometry.parameters.width).toBeCloseTo(0.08);
            expect(geometry.parameters.height).toBeCloseTo(0.08);
            expect(geometry.parameters.depth).toBeCloseTo(0.05);

            expect(Math.abs(foot.position.x)).toBeCloseTo(0.456);
            expect(Math.abs(foot.position.y)).toBeCloseTo(0.38);
            expect(foot.position.z).toBeCloseTo(0.025);
        }
    });
});
