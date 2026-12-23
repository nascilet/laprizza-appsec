
import { describe, it, expect } from 'vitest';
import { BoxGeometry, Group, Mesh } from 'three';
import { KitchenLayoutBuilder } from '../layout/kitchen-layout.builder';
import type { KitchenEquipmentLayout } from '../../models/kitchen-config.model';

function createDeepFryerConfiguration(): KitchenEquipmentLayout {
    return {
        equipment: [
            {
                id: 'deep-fryer-01',
                name: 'Test Deep Fryer',
                type: 'deep-fryer',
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

describe('Deep Fryer Builder', () => {

    it('should build a deep fryer with eleven components', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDeepFryerConfiguration());

        const equipmentGroup = result.children[0] as Group;
        const deepFryer = equipmentGroup.children[0] as Group;

        expect(deepFryer.name).toBe('deep-fryer-01');
        expect(deepFryer.children).toHaveLength(11);

        expect(deepFryer.children[0]).toBeInstanceOf(Mesh);
        expect(deepFryer.children[1]).toBeInstanceOf(Group);
        expect(deepFryer.children[2]).toBeInstanceOf(Mesh);
        expect(deepFryer.children[3]).toBeInstanceOf(Group);
    });

    it('should create the main body with the correct dimensions', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDeepFryerConfiguration());

        const deepFryer = (result.children[0] as Group).children[0] as Group;
        const body = deepFryer.children[0] as Mesh;

        expect((body.geometry as BoxGeometry).parameters.width).toBeCloseTo(1.2);
        expect((body.geometry as BoxGeometry).parameters.height).toBeCloseTo(1);
        expect((body.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.65);

        expect(body.position.z).toBeCloseTo(0.325);
    });

    it('should create a vat with five mesh components', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDeepFryerConfiguration());

        const deepFryer = (result.children[0] as Group).children[0] as Group;
        const vat = deepFryer.children[1] as Group;

        expect(vat).toBeInstanceOf(Group);
        expect(vat.children).toHaveLength(5);

        for (const component of vat.children) {
            expect(component).toBeInstanceOf(Mesh);
        }
    });

    it('should create the vat bottom with the correct dimensions', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDeepFryerConfiguration());

        const deepFryer = (result.children[0] as Group).children[0] as Group;
        const vat = deepFryer.children[1] as Group;
        const vatBottom = vat.children[0] as Mesh;

        expect((vatBottom.geometry as BoxGeometry).parameters.width).toBeCloseTo(1.02);
        expect((vatBottom.geometry as BoxGeometry).parameters.height).toBeCloseTo(0.85);
        expect((vatBottom.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.04);

        expect(vatBottom.position.z).toBeCloseTo(0.02);
        expect(vat.position.z).toBeCloseTo(0.65);
    });

    it('should create the vat walls with the correct dimensions', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDeepFryerConfiguration());

        const deepFryer = (result.children[0] as Group).children[0] as Group;
        const vat = deepFryer.children[1] as Group;

        const frontWall = vat.children[1] as Mesh;
        const sideWall = vat.children[3] as Mesh;

        expect((frontWall.geometry as BoxGeometry).parameters.width).toBeCloseTo(1.02);
        expect((frontWall.geometry as BoxGeometry).parameters.height).toBeCloseTo(0.04);
        expect((frontWall.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.25);

        expect((sideWall.geometry as BoxGeometry).parameters.width).toBeCloseTo(0.04);
        expect((sideWall.geometry as BoxGeometry).parameters.height).toBeCloseTo(0.77);
        expect((sideWall.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.25);
    });

    it('should create the oil with the correct dimensions', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDeepFryerConfiguration());

        const deepFryer = (result.children[0] as Group).children[0] as Group;
        const oil = deepFryer.children[2] as Mesh;

        expect((oil.geometry as BoxGeometry).parameters.width).toBeCloseTo(0.836);
        expect((oil.geometry as BoxGeometry).parameters.height).toBeCloseTo(0.697);
        expect((oil.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.0625);
    });

    it('should position the oil correctly inside the vat', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDeepFryerConfiguration());

        const deepFryer = (result.children[0] as Group).children[0] as Group;
        const oil = deepFryer.children[2] as Mesh;

        expect(oil.position.x).toBeCloseTo(0);
        expect(oil.position.y).toBeCloseTo(0);
        expect(oil.position.z).toBeCloseTo(0.7875);
    });

    it('should create a basket with sixty-six mesh components', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDeepFryerConfiguration());

        const deepFryer = (result.children[0] as Group).children[0] as Group;
        const basket = deepFryer.children[3] as Group;

        expect(basket).toBeInstanceOf(Group);
        expect(basket.children).toHaveLength(66);

        for (const component of basket.children) {
            expect(component).toBeInstanceOf(Mesh);
        }
    });

    it('should create the basket base wires with the correct dimensions', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDeepFryerConfiguration());

        const deepFryer = (result.children[0] as Group).children[0] as Group;
        const basket = deepFryer.children[3] as Group;

        const firstWireX = basket.children[0] as Mesh;
        const firstWireY = basket.children[7] as Mesh;

        expect((firstWireX.geometry as BoxGeometry).parameters.width).toBeCloseTo(0.663);
        expect((firstWireX.geometry as BoxGeometry).parameters.height).toBeCloseTo(0.012);
        expect((firstWireX.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.012);

        expect((firstWireY.geometry as BoxGeometry).parameters.width).toBeCloseTo(0.012);
        expect((firstWireY.geometry as BoxGeometry).parameters.height).toBeCloseTo(0.5525);
        expect((firstWireY.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.012);
    });

    it('should create vertical basket wires with the correct height', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDeepFryerConfiguration());

        const deepFryer = (result.children[0] as Group).children[0] as Group;
        const basket = deepFryer.children[3] as Group;

        const firstVerticalWire = basket.children[14] as Mesh;

        expect((firstVerticalWire.geometry as BoxGeometry).parameters.width).toBeCloseTo(0.012);
        expect((firstVerticalWire.geometry as BoxGeometry).parameters.height).toBeCloseTo(0.012);
        expect((firstVerticalWire.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.1625);

        expect(firstVerticalWire.position.z).toBeCloseTo(0.08125);
    });

    it('should position the basket inside the vat', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDeepFryerConfiguration());

        const deepFryer = (result.children[0] as Group).children[0] as Group;
        const basket = deepFryer.children[3] as Group;

        expect(basket.position.z).toBeCloseTo(0.7875);
    });

    it('should create the basket handle bar with the correct dimensions', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDeepFryerConfiguration());

        const deepFryer = (result.children[0] as Group).children[0] as Group;
        const handleBar = deepFryer.children[4] as Mesh;

        expect((handleBar.geometry as BoxGeometry).parameters.width).toBeCloseTo(0.018);
        expect((handleBar.geometry as BoxGeometry).parameters.height).toBeCloseTo(0.45);
        expect((handleBar.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.018);
    });

    it('should position the basket handle bar correctly', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDeepFryerConfiguration());

        const deepFryer = (result.children[0] as Group).children[0] as Group;
        const handleBar = deepFryer.children[4] as Mesh;

        expect(handleBar.position.x).toBeCloseTo(0);
        expect(handleBar.position.y).toBeCloseTo(-0.50125);
        expect(handleBar.position.z).toBeCloseTo(0.941);
    });

    it('should create the insulating grip with the correct dimensions and position', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDeepFryerConfiguration());

        const deepFryer = (result.children[0] as Group).children[0] as Group;
        const grip = deepFryer.children[5] as Mesh;

        expect((grip.geometry as BoxGeometry).parameters.width).toBeCloseTo(0.16575);
        expect((grip.geometry as BoxGeometry).parameters.height).toBeCloseTo(0.12);
        expect((grip.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.045);

        expect(grip.position.x).toBeCloseTo(0);
        expect(grip.position.y).toBeCloseTo(-0.72625);
        expect(grip.position.z).toBeCloseTo(0.941);
    });

    it('should create the control panel with the correct dimensions', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDeepFryerConfiguration());

        const deepFryer = (result.children[0] as Group).children[0] as Group;
        const controlPanel = deepFryer.children[6] as Mesh;

        expect((controlPanel.geometry as BoxGeometry).parameters.width).toBeCloseTo(0.78);
        expect((controlPanel.geometry as BoxGeometry).parameters.height).toBeCloseTo(0.04);
        expect((controlPanel.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.08);
    });

    it('should position the control panel correctly', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDeepFryerConfiguration());

        const deepFryer = (result.children[0] as Group).children[0] as Group;
        const controlPanel = deepFryer.children[6] as Mesh;

        expect(controlPanel.position.x).toBeCloseTo(0);
        expect(controlPanel.position.y).toBeCloseTo(-0.52);
        expect(controlPanel.position.z).toBeCloseTo(0.5525);
    });

    it('should create four feet with the correct dimensions and positions', async () => {
        const builder = new KitchenLayoutBuilder();
        const result = await builder.build(createDeepFryerConfiguration());

        const deepFryer = (result.children[0] as Group).children[0] as Group;
        const feet = deepFryer.children.slice(7, 11) as Mesh[];

        expect(feet).toHaveLength(4);

        for (const foot of feet) {
            expect((foot.geometry as BoxGeometry).parameters.width).toBeCloseTo(0.08);
            expect((foot.geometry as BoxGeometry).parameters.height).toBeCloseTo(0.08);
            expect((foot.geometry as BoxGeometry).parameters.depth).toBeCloseTo(0.05);

            expect(Math.abs(foot.position.x)).toBeCloseTo(0.456);
            expect(Math.abs(foot.position.y)).toBeCloseTo(0.38);
            expect(foot.position.z).toBeCloseTo(0.025);
        }
    });
});
