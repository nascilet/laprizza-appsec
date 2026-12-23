import {
    BoxGeometry,
    Group,
    Mesh,
    MeshStandardMaterial,
} from 'three';

import type { KitchenEquipment } from '../../models/kitchen-config.model';

export function buildTable(equipment: KitchenEquipment): Group {

    const table = new Group();

    table.name = equipment.id;

    const { width, depth, height } = equipment.dimensions;

    const legThickness = Math.min(width, depth) * 0.06;
    const topThickness = height * 0.06;
    const shelfThickness = topThickness * 0.7;

    const steelMaterial = new MeshStandardMaterial({
        color: 0xbfc5ca,
        roughness: 0.35,
        metalness: 0.8
    });

    const shelfMaterial = new MeshStandardMaterial({
        color: 0x929ba2,
        roughness: 0.45,
        metalness: 0.7
    });

    const tabletopGeometry = new BoxGeometry(
        width,
        depth,
        topThickness
    );

    const tabletop = new Mesh(
        tabletopGeometry,
        steelMaterial
    );

    tabletop.position.set(
        0,
        0,
        height - topThickness / 2
    );

    table.add(tabletop);

    const legHeight = height - topThickness;

    const legGeometry = new BoxGeometry(
        legThickness,
        legThickness,
        legHeight
    );

    const legX = width / 2 - legThickness / 2;
    const legY = depth / 2 - legThickness / 2;

    const legZ = legHeight / 2;

    const legPositions = [
        { x: -legX, y: -legY },
        { x: -legX, y: legY },
        { x: legX, y: -legY },
        { x: legX, y: legY }
    ];

    for (const position of legPositions) {

        const leg = new Mesh(
            legGeometry,
            steelMaterial
        );

        leg.position.set(
            position.x,
            position.y,
            legZ
        );

        table.add(leg);
    }

    const shelfGeometry = new BoxGeometry(
        width - 2 * legThickness,
        depth - 2 * legThickness,
        shelfThickness
    );

    const shelf = new Mesh(
        shelfGeometry,
        shelfMaterial
    );

    shelf.position.set(
        0,
        0,
        height * 0.35
    );

    table.add(shelf);

    return table;
}
