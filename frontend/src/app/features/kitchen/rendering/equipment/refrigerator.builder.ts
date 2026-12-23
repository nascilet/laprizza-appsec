import {
    BoxGeometry,
    CylinderGeometry,
    Group,
    Mesh,
    MeshStandardMaterial,
} from 'three';

import type { KitchenEquipment } from '../../models/kitchen-config.model';

export function buildRefrigerator(equipment: KitchenEquipment): Group {

    const refrigerator = new Group();

    refrigerator.name = equipment.id;

    const { width, depth, height } = equipment.dimensions;

    const plinthHeight = 0.12;
    const grilleHeight = 0.16;
    const frame = 0.028;
    const doorGap = 0.018;
    const doorThickness = 0.04;

    const steelMaterial = new MeshStandardMaterial({
        color: 0xd7dce0,
        roughness: 0.32,
        metalness: 0.86
    });

    const gasketMaterial = new MeshStandardMaterial({
        color: 0x1a1e22,
        roughness: 0.6,
        metalness: 0.15
    });

    const bodyHeight = height - plinthHeight;

    const body = new Mesh(
        new BoxGeometry(width, depth, bodyHeight),
        steelMaterial
    );

    body.position.z = plinthHeight + bodyHeight / 2;
    refrigerator.add(body);

    const plinth = new Mesh(
        new BoxGeometry(width * 0.97, depth * 0.96, plinthHeight),
        gasketMaterial
    );

    plinth.position.set(0, depth * 0.015, plinthHeight / 2);
    refrigerator.add(plinth);

    const doorWidth = (width - frame * 2 - doorGap) / 2;
    const doorHeight = height - plinthHeight - grilleHeight - frame * 2;
    const doorZ = plinthHeight + frame + doorHeight / 2;
    const doorY = -depth / 2 - doorThickness / 2;

    for (const side of [-1, 1]) {
        const door = new Mesh(
            new BoxGeometry(doorWidth, doorThickness, doorHeight),
            steelMaterial
        );

        door.position.set(
            side * (doorGap + doorWidth) / 2,
            doorY,
            doorZ
        );

        refrigerator.add(door);

        const panel = new Mesh(
            new BoxGeometry(doorWidth - 0.05, 0.012, doorHeight - 0.08),
            steelMaterial
        );

        panel.position.set(
            door.position.x,
            doorY - doorThickness / 2 - 0.006,
            doorZ
        );

        refrigerator.add(panel);
    }

    const handleLength = doorHeight * 0.82;

    for (const side of [-1, 1]) {
        const handle = new Mesh(
            new CylinderGeometry(0.012, 0.012, handleLength, 16),
            steelMaterial
        );

        handle.rotation.x = Math.PI / 2;
        handle.position.set(
            side * 0.07,
            doorY - doorThickness / 2 - 0.028,
            doorZ
        );

        refrigerator.add(handle);
    }

    const grilleWidth = width - frame * 2;
    const grille = new Mesh(
        new BoxGeometry(grilleWidth, 0.018, grilleHeight),
        gasketMaterial
    );

    grille.position.set(0, -depth / 2 - 0.009, height - grilleHeight / 2);
    refrigerator.add(grille);

    const slatCount = 4;
    const slatSpacing = (grilleHeight - 0.04) / slatCount;

    for (let index = 0; index < slatCount; index++) {
        const slat = new Mesh(
            new BoxGeometry(grilleWidth - 0.04, 0.008, 0.012),
            steelMaterial
        );

        slat.position.set(
            0,
            grille.position.y - 0.01,
            height - 0.028 - slatSpacing * (index + 0.5)
        );

        refrigerator.add(slat);
    }

    return refrigerator;
}
