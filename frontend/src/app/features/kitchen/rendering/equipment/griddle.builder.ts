import {
    BoxGeometry,
    Group,
    Mesh,
    MeshStandardMaterial,
} from 'three';

import type { KitchenEquipment } from '../../models/kitchen-config.model';

export function buildGriddle(equipment: KitchenEquipment): Group {

    const griddle = new Group();

    griddle.name = equipment.id;

    const { width, depth, height } = equipment.dimensions;

    const bodyHeight = height * 0.72;
    const plateThickness = height * 0.06;
    const plateWidth = width * 0.92;
    const plateDepth = depth * 0.88;

    const steelMaterial = new MeshStandardMaterial({
        color: 0xbfc5ca,
        roughness: 0.35,
        metalness: 0.8
    });

    const plateMaterial = new MeshStandardMaterial({
        color: 0x555b60,
        roughness: 0.65,
        metalness: 0.85
    });

    const darkMaterial = new MeshStandardMaterial({
        color: 0x343a40,
        roughness: 0.4,
        metalness: 0.5
    });

    const body = new Mesh(
        new BoxGeometry(width, depth, bodyHeight),
        steelMaterial
    );

    body.position.z = bodyHeight / 2;

    griddle.add(body);

    const cookingPlate = new Mesh(
        new BoxGeometry(
            plateWidth,
            plateDepth,
            plateThickness
        ),
        plateMaterial
    );

    cookingPlate.position.set(
        0,
        0,
        bodyHeight + plateThickness / 2
    );

    griddle.add(cookingPlate);

    const rearGuardHeight = height * 0.12;
    const rearGuardThickness = 0.04;

    const rearGuard = new Mesh(
        new BoxGeometry(
            plateWidth,
            rearGuardThickness,
            rearGuardHeight
        ),
        steelMaterial
    );

    rearGuard.position.set(
        0,
        plateDepth / 2 - rearGuardThickness / 2,
        bodyHeight + plateThickness + rearGuardHeight / 2
    );

    griddle.add(rearGuard);

    const trayWidth = plateWidth * 0.8;
    const trayDepth = 0.08;
    const trayHeight = 0.035;

    const greaseTray = new Mesh(
        new BoxGeometry(
            trayWidth,
            trayDepth,
            trayHeight
        ),
        darkMaterial
    );

    greaseTray.position.set(
        0,
        -depth / 2 - trayDepth / 2,
        bodyHeight * 0.35
    );

    griddle.add(greaseTray);

    const controlPanel = new Mesh(
        new BoxGeometry(
            width * 0.7,
            0.04,
            height * 0.12
        ),
        darkMaterial
    );

    controlPanel.position.set(
        0,
        -depth / 2 - 0.02,
        bodyHeight * 0.72
    );

    griddle.add(controlPanel);

    const knobCount = 2;
    const knobRadius = 0.035;

    for (let i = 0; i < knobCount; i++) {

        const knob = new Mesh(
            new BoxGeometry(
                knobRadius * 2,
                0.035,
                knobRadius * 2
            ),
            steelMaterial
        );

        const x = (i - (knobCount - 1) / 2) * width * 0.2;

        knob.position.set(
            x,
            -depth / 2 - 0.045,
            bodyHeight * 0.72
        );

        griddle.add(knob);
    }

    const footThickness = Math.min(width, depth) * 0.08;
    const footHeight = height * 0.05;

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

        griddle.add(foot);
    }

    return griddle;
}
