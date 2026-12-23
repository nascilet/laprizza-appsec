import {
    BoxGeometry,
    Group,
    Mesh,
    MeshStandardMaterial,
} from 'three';

import type { KitchenEquipment } from '../../models/kitchen-config.model';

export function buildDishwasher(equipment: KitchenEquipment): Group {

    const dishwasher = new Group();

    dishwasher.name = equipment.id;

    const { width, depth, height } = equipment.dimensions;

    const bodyHeight = height;
    const doorHeight = bodyHeight * 0.72;
    const doorThickness = 0.035;

    const steelMaterial = new MeshStandardMaterial({
        color: 0xbfc5ca,
        roughness: 0.35,
        metalness: 0.8
    });

    const darkMaterial = new MeshStandardMaterial({
        color: 0x30383e,
        roughness: 0.4,
        metalness: 0.5
    });

    const controlMaterial = new MeshStandardMaterial({
        color: 0x161c20,
        roughness: 0.3,
        metalness: 0.3
    });

    const body = new Mesh(
        new BoxGeometry(
            width,
            depth,
            bodyHeight
        ),
        steelMaterial
    );

    body.position.z = bodyHeight / 2;

    dishwasher.add(body);

    const door = new Mesh(
        new BoxGeometry(
            width * 0.88,
            doorThickness,
            doorHeight
        ),
        steelMaterial
    );

    door.position.set(
        0,
        -depth / 2 - doorThickness / 2,
        bodyHeight / 2
    );

    dishwasher.add(door);

    const controlPanel = new Mesh(
        new BoxGeometry(
            width * 0.75,
            0.04,
            height * 0.10
        ),
        controlMaterial
    );

    controlPanel.position.set(
        0,
        -depth / 2 - 0.025,
        bodyHeight * 0.88
    );

    dishwasher.add(controlPanel);

    const handle = new Mesh(
        new BoxGeometry(
            width * 0.30,
            0.045,
            0.035
        ),
        steelMaterial
    );

    handle.position.set(
        0,
        -depth / 2 - doorThickness - 0.025,
        bodyHeight * 0.78
    );

    dishwasher.add(handle);

    const footThickness = Math.min(width, depth) * 0.08;
    const footHeight = height * 0.06;

    const footGeometry = new BoxGeometry(
        footThickness,
        footThickness,
        footHeight
    );

    const insetX = width * 0.12;
    const insetY = depth * 0.12;

    const footPositions = [
        { x: -width / 2 + insetX, y: -depth / 2 + insetY },
        { x: -width / 2 + insetX, y: depth / 2 - insetY },
        { x: width / 2 - insetX, y: -depth / 2 + insetY },
        { x: width / 2 - insetX, y: depth / 2 - insetY }
    ];

    for (const position of footPositions) {

        const foot = new Mesh(
            footGeometry,
            darkMaterial
        );

        foot.position.set(
            position.x,
            position.y,
            footHeight / 2
        );

        dishwasher.add(foot);
    }

    return dishwasher;
}
