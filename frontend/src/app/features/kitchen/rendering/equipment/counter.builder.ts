import {
    BoxGeometry,
    ExtrudeGeometry,
    Group,
    Mesh,
    MeshStandardMaterial,
    Path,
    Shape,
} from 'three';

import type { KitchenEquipment } from '../../models/kitchen-config.model';
import { BASIN_DEPTH, isSinkCounter, sinkBasins } from './sink-basins';

// The top of a sink counter, with a hole for each basin (rounded corners).
function sinkTop(width: number, depth: number, thickness: number): ExtrudeGeometry {
    const outline = new Shape();
    outline.moveTo(-width / 2, -depth / 2);
    outline.lineTo(width / 2, -depth / 2);
    outline.lineTo(width / 2, depth / 2);
    outline.lineTo(-width / 2, depth / 2);
    outline.closePath();
    const corner = 0.03;
    for (const basin of sinkBasins(width, depth)) {
        const left = basin.x - basin.width / 2;
        const right = basin.x + basin.width / 2;
        const front = basin.y - basin.depth / 2;
        const back = basin.y + basin.depth / 2;
        const hole = new Path();
        hole.moveTo(left + corner, front);
        hole.lineTo(right - corner, front);
        hole.quadraticCurveTo(right, front, right, front + corner);
        hole.lineTo(right, back - corner);
        hole.quadraticCurveTo(right, back, right - corner, back);
        hole.lineTo(left + corner, back);
        hole.quadraticCurveTo(left, back, left, back - corner);
        hole.lineTo(left, front + corner);
        hole.quadraticCurveTo(left, front, left + corner, front);
        outline.holes.push(hole);
    }
    return new ExtrudeGeometry(outline, { depth: thickness, bevelEnabled: false, curveSegments: 4 });
}

export function buildCounter(equipment: KitchenEquipment): Group {

    const counter = new Group();

    counter.name = equipment.id;

    const { width, depth, height } = equipment.dimensions;

    const topThickness = height * 0.06;
    const legThickness = Math.min(width, depth) * 0.06;

    const cabinetHeight = height * 0.75;
    const cabinetDepth = depth * 0.85;

    const steelMaterial = new MeshStandardMaterial({
        color: 0xbfc5ca,
        roughness: 0.35,
        metalness: 0.8
    });

    const cabinetMaterial = new MeshStandardMaterial({
        color: 0x929ba2,
        roughness: 0.5,
        metalness: 0.65
    });

    const handleMaterial = new MeshStandardMaterial({
        color: 0x555b60,
        roughness: 0.3,
        metalness: 0.9
    });

    const sink = isSinkCounter(equipment);

    // A sink counter has holes in its top for the basins, which go down into
    // the cabinet: the cabinet stops below them, closed round by panels.
    const countertop = new Mesh(
        sink ? sinkTop(width, depth, topThickness) : new BoxGeometry(width, depth, topThickness),
        steelMaterial
    );

    countertop.position.z = sink ? height - topThickness : height - topThickness / 2;

    counter.add(countertop);

    const legHeight = height - cabinetHeight - topThickness;
    const bodyHeight = sink ? Math.max(0.1, cabinetHeight - BASIN_DEPTH - 0.03) : cabinetHeight;

    const cabinet = new Mesh(
        new BoxGeometry(
            width - 2 * legThickness,
            cabinetDepth,
            bodyHeight
        ),
        cabinetMaterial
    );

    cabinet.position.set(
        0,
        0,
        legHeight + bodyHeight / 2
    );

    counter.add(cabinet);

    if (sink) {
        const skirt = cabinetHeight - bodyHeight;
        const skirtZ = legHeight + bodyHeight + skirt / 2;
        const panels: Array<[number, number, number, number]> = [
            [width - 2 * legThickness, 0.012, 0, -cabinetDepth / 2 + 0.006],
            [width - 2 * legThickness, 0.012, 0, cabinetDepth / 2 - 0.006],
            [0.012, cabinetDepth, -(width - 2 * legThickness) / 2 + 0.006, 0],
            [0.012, cabinetDepth, (width - 2 * legThickness) / 2 - 0.006, 0],
        ];
        for (const [w, d, x, y] of panels) {
            const panel = new Mesh(new BoxGeometry(w, d, skirt), cabinetMaterial);
            panel.position.set(x, y, skirtZ);
            counter.add(panel);
        }
    }

    // The doors cover the whole front of the cabinet (of a sink counter too).
    const doorZ = legHeight + cabinetHeight / 2;
    const doorCount = Math.max(2, Math.round(width / 0.75));
    const cabinetWidth = width - 2 * legThickness;
    const doorWidth = cabinetWidth / doorCount;
    const doorHeight = cabinetHeight * 0.9;
    const doorThickness = 0.025;

    const doorGeometry = new BoxGeometry(
        doorWidth - 0.02,
        doorThickness,
        doorHeight
    );

    const doorPositions = Array.from(
        { length: doorCount },
        (_, i) => -cabinetWidth / 2 + doorWidth * (i + 0.5)
    );

    const cabinetFront = -cabinetDepth / 2;

    for (const x of doorPositions) {

        const door = new Mesh(
            doorGeometry,
            steelMaterial
        );

        door.position.set(
            x,
            cabinetFront - doorThickness / 2,
            doorZ
        );

        counter.add(door);
    }

    const handleGeometry = new BoxGeometry(
        doorWidth * 0.12,
        0.035,
        0.025
    );

    for (const x of doorPositions) {

        const handle = new Mesh(
            handleGeometry,
            handleMaterial
        );

        handle.position.set(
            x,
            cabinetFront - doorThickness - 0.0175,
            doorZ + doorHeight * 0.25
        );

        counter.add(handle);
    }

    const legGeometry = new BoxGeometry(
        legThickness,
        legThickness,
        legHeight
    );

    const legInset = legThickness * 1.5;

    const legX = width / 2 - legInset;
    const legY = depth / 2 - legInset;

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
            legHeight / 2
        );

        counter.add(leg);
    }

    return counter;
}
