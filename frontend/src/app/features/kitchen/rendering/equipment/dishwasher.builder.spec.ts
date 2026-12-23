
import { describe, it, expect } from 'vitest';
import { BoxGeometry, Group, Mesh } from 'three';
import { KitchenLayoutBuilder } from '../layout/kitchen-layout.builder';
import type { KitchenEquipmentLayout } from '../../models/kitchen-config.model';

function createDishwasherConfiguration(): KitchenEquipmentLayout {
    return {
        equipment: [
            {
                id: 'dishwasher-01',
                name: 'Test Dishwasher',
                type: 'dishwasher',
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

describe('Dishwasher Builder', () => {

    it('should build a dishwasher with eight mesh components', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDishwasherConfiguration());

        const equipmentGroup = result.children[0] as Group;
        const dishwasher = equipmentGroup.children[0] as Group;

        expect(dishwasher.name).toBe('dishwasher-01');
        expect(dishwasher.children).toHaveLength(8);

        for (const component of dishwasher.children) {
            expect(component).toBeInstanceOf(Mesh);
        }
    });

    it('should create the main body with the correct dimensions', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDishwasherConfiguration());

        const equipmentGroup = result.children[0] as Group;
        const dishwasher = equipmentGroup.children[0] as Group;

        const body = dishwasher.children[0] as Mesh;

        expect((body.geometry as BoxGeometry).parameters.width).toBeCloseTo(1.2);
        expect((body.geometry as BoxGeometry).parameters.height).toBeCloseTo(1);
        expect((body.geometry as BoxGeometry).parameters.depth).toBeCloseTo(1);
    });

    it('should position the main body correctly', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDishwasherConfiguration());

        const equipmentGroup = result.children[0] as Group;
        const dishwasher = equipmentGroup.children[0] as Group;

        const body = dishwasher.children[0] as Mesh;

        expect(body.position.x).toBeCloseTo(0);
        expect(body.position.y).toBeCloseTo(0);
        expect(body.position.z).toBeCloseTo(0.5);
    });

    it('should create the front door with the correct dimensions', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDishwasherConfiguration());

        const equipmentGroup = result.children[0] as Group;
        const dishwasher = equipmentGroup.children[0] as Group;

        const door = dishwasher.children[1] as Mesh;

        expect((door.geometry as BoxGeometry).parameters.width).toBeCloseTo(1.056);
        expect((door.geometry as BoxGeometry).parameters.height).toBeCloseTo(0.035);
        expect((door.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.72);
    });

    it('should position the front door correctly', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDishwasherConfiguration());

        const equipmentGroup = result.children[0] as Group;
        const dishwasher = equipmentGroup.children[0] as Group;

        const door = dishwasher.children[1] as Mesh;

        expect(door.position.x).toBeCloseTo(0);
        expect(door.position.y).toBeCloseTo(-0.5175);
        expect(door.position.z).toBeCloseTo(0.5);
    });

    it('should create the control panel with the correct dimensions', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDishwasherConfiguration());

        const equipmentGroup = result.children[0] as Group;
        const dishwasher = equipmentGroup.children[0] as Group;

        const controlPanel = dishwasher.children[2] as Mesh;

        expect((controlPanel.geometry as BoxGeometry).parameters.width).toBeCloseTo(0.9);
        expect((controlPanel.geometry as BoxGeometry).parameters.height).toBeCloseTo(0.04);
        expect((controlPanel.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.1);
    });

    it('should position the control panel correctly', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDishwasherConfiguration());

        const equipmentGroup = result.children[0] as Group;
        const dishwasher = equipmentGroup.children[0] as Group;

        const controlPanel = dishwasher.children[2] as Mesh;

        expect(controlPanel.position.x).toBeCloseTo(0);
        expect(controlPanel.position.y).toBeCloseTo(-0.525);
        expect(controlPanel.position.z).toBeCloseTo(0.88);
    });

    it('should create the handle with the correct dimensions', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDishwasherConfiguration());

        const equipmentGroup = result.children[0] as Group;
        const dishwasher = equipmentGroup.children[0] as Group;

        const handle = dishwasher.children[3] as Mesh;

        expect((handle.geometry as BoxGeometry).parameters.width).toBeCloseTo(0.36);
        expect((handle.geometry as BoxGeometry).parameters.height).toBeCloseTo(0.045);
        expect((handle.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.035);
    });

    it('should position the handle correctly', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDishwasherConfiguration());

        const equipmentGroup = result.children[0] as Group;
        const dishwasher = equipmentGroup.children[0] as Group;

        const handle = dishwasher.children[3] as Mesh;

        expect(handle.position.x).toBeCloseTo(0);
        expect(handle.position.y).toBeCloseTo(-0.56);
        expect(handle.position.z).toBeCloseTo(0.78);
    });

    it('should create four feet with the correct dimensions and positions', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDishwasherConfiguration());

        const equipmentGroup = result.children[0] as Group;
        const dishwasher = equipmentGroup.children[0] as Group;

        const feet = dishwasher.children.slice(4, 8) as Mesh[];

        expect(feet).toHaveLength(4);

        for (const foot of feet) {
            expect((foot.geometry as BoxGeometry).parameters.width).toBeCloseTo(0.08);
            expect((foot.geometry as BoxGeometry).parameters.height).toBeCloseTo(0.08);
            expect((foot.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.06);

            expect(Math.abs(foot.position.x)).toBeCloseTo(0.456);
            expect(Math.abs(foot.position.y)).toBeCloseTo(0.38);
            expect(foot.position.z).toBeCloseTo(0.03);
        }
    });
});
