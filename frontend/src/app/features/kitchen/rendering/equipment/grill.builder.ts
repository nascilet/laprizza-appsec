import {
    BoxGeometry,
    Group,
    Mesh,
    MeshStandardMaterial,
} from 'three';

import type { KitchenEquipment } from '../../models/kitchen-config.model';

export function buildGrill(equipment: KitchenEquipment): Group {

    const grill = new Group();

    grill.name = equipment.id;

    const { width, depth, height } = equipment.dimensions;

    const bodyHeight = height * 0.75;
    const grateHeight = height * 0.08;
    const grateWidth = width * 0.88;
    const grateDepth = depth * 0.82;

    const steelMaterial = new MeshStandardMaterial({
        color: 0xbfc5ca,
        roughness: 0.35,
        metalness: 0.8
    });

    const darkMaterial = new MeshStandardMaterial({
        color: 0x343a40,
        roughness: 0.4,
        metalness: 0.5
    });

    const grateMaterial = new MeshStandardMaterial({
        color: 0x555b60,
        roughness: 0.7,
        metalness: 0.8
    });

    const body = new Mesh(
        new BoxGeometry(width, depth, bodyHeight),
        steelMaterial
    );

    body.position.z = bodyHeight / 2;

    grill.add(body);

    const grate = new Group();

    const barThickness = 0.025;
    const barCount = 11;

    for (let i = 0; i < barCount; i++) {

        const y = -grateDepth / 2 +
            (i / (barCount - 1)) * grateDepth;

        const bar = new Mesh(
            new BoxGeometry(
                grateWidth,
                barThickness,
                barThickness
            ),
            grateMaterial
        );

        bar.position.set(0, y, 0);

        grate.add(bar);
    }

    for (const x of [-grateWidth / 2, grateWidth / 2]) {

        const support = new Mesh(
            new BoxGeometry(
                barThickness,
                grateDepth,
                barThickness
            ),
            steelMaterial
        );

        support.position.set(x, 0, 0);

        grate.add(support);
    }

    grate.position.z = bodyHeight + grateHeight / 2;

    grill.add(grate);

    const burnerCount = 3;
    const burnerWidth = grateWidth * 0.7 / burnerCount;
    const burnerDepth = grateDepth * 0.65;
    const burnerHeight = 0.04;

    for (let i = 0; i < burnerCount; i++) {

        const burner = new Mesh(
            new BoxGeometry(
                burnerWidth,
                burnerDepth,
                burnerHeight
            ),
            darkMaterial
        );

        const x = -grateWidth * 0.35 +
            i * (grateWidth * 0.35);

        burner.position.set(
            x,
            0,
            bodyHeight - 0.08
        );

        grill.add(burner);
    }

    const controlPanel = new Mesh(
        new BoxGeometry(
            width * 0.65,
            0.04,
            height * 0.12
        ),
        darkMaterial
    );

    controlPanel.position.set(
        0,
        -depth / 2 - 0.02,
        bodyHeight * 0.65
    );

    grill.add(controlPanel);

    const knobCount = 3;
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

        const x = (i - 1) * width * 0.18;

        knob.position.set(
            x,
            -depth / 2 - 0.045,
            bodyHeight * 0.65
        );

        grill.add(knob);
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

        grill.add(foot);
    }

    return grill;
}
