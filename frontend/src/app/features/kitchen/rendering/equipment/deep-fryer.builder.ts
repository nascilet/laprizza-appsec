import {
    BoxGeometry,
    Group,
    Mesh,
    MeshStandardMaterial,
} from 'three';

import type { KitchenEquipment } from '../../models/kitchen-config.model';

export function buildDeepFryer(equipment: KitchenEquipment): Group {

    const deepFryer = new Group();

    deepFryer.name = equipment.id;

    const { width, depth, height } = equipment.dimensions;

    const bodyHeight = height * 0.65;
    const vatHeight = height * 0.25;
    const vatDepth = depth * 0.85;
    const vatWidth = width * 0.85;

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

    const oilMaterial = new MeshStandardMaterial({
        color: 0x9c681f,
        roughness: 0.25,
        metalness: 0
    });

    const body = new Mesh(
        new BoxGeometry(width, depth, bodyHeight),
        steelMaterial
    );

    body.position.z = bodyHeight / 2;

    deepFryer.add(body);

    const vat = new Group();

    const wallThickness = 0.04;
    const vatBottomThickness = 0.04;

    const innerWidth = vatWidth - 2 * wallThickness;
    const innerDepth = vatDepth - 2 * wallThickness;

    const vatBottomZ = bodyHeight;
    const vatCenterZ = vatBottomZ + vatHeight / 2;

    const vatMaterial = steelMaterial;

    const vatBottom = new Mesh(
        new BoxGeometry(
            vatWidth,
            vatDepth,
            vatBottomThickness
        ),
        vatMaterial
    );

    vatBottom.position.z = vatBottomThickness / 2;

    vat.add(vatBottom);

    for (const y of [
        -vatDepth / 2 + wallThickness / 2,
        vatDepth / 2 - wallThickness / 2
    ]) {

        const wall = new Mesh(
            new BoxGeometry(
                vatWidth,
                wallThickness,
                vatHeight
            ),
            vatMaterial
        );

        wall.position.set(
            0,
            y,
            vatHeight / 2
        );

        vat.add(wall);
    }

    for (const x of [
        -vatWidth / 2 + wallThickness / 2,
        vatWidth / 2 - wallThickness / 2
    ]) {

        const wall = new Mesh(
            new BoxGeometry(
                wallThickness,
                innerDepth,
                vatHeight
            ),
            vatMaterial
        );

        wall.position.set(
            x,
            0,
            vatHeight / 2
        );

        vat.add(wall);
    }

    vat.position.z = vatBottomZ;

    deepFryer.add(vat);

    const oilHeight = vatHeight * 0.25;

    const oil = new Mesh(
        new BoxGeometry(
            vatWidth * 0.82,
            vatDepth * 0.82,
            oilHeight
        ),
        oilMaterial
    );

    oil.position.set(
        0,
        0,
        bodyHeight + vatHeight * 0.55
    );

    deepFryer.add(oil);

    const basket = new Group();

    const basketWidth = vatWidth * 0.65;
    const basketDepth = vatDepth * 0.65;
    const basketHeight = vatHeight * 0.65;

    const wireThickness = 0.012;

    const wireCount = 7;

    const basketZ = bodyHeight + vatHeight * 0.55;

    const wireMaterial = steelMaterial;

    for (let i = 0; i < wireCount; i++) {

        const y = -basketDepth / 2 +
            (i / (wireCount - 1)) * basketDepth;

        const wire = new Mesh(
            new BoxGeometry(
                basketWidth,
                wireThickness,
                wireThickness
            ),
            wireMaterial
        );

        wire.position.set(0, y, 0);

        basket.add(wire);
    }

    for (let i = 0; i < wireCount; i++) {

        const x = -basketWidth / 2 +
            (i / (wireCount - 1)) * basketWidth;

        const wire = new Mesh(
            new BoxGeometry(
                wireThickness,
                basketDepth,
                wireThickness
            ),
            wireMaterial
        );

        wire.position.set(x, 0, 0);

        basket.add(wire);
    }

    for (let i = 0; i < wireCount; i++) {

        const x = -basketWidth / 2 +
            (i / (wireCount - 1)) * basketWidth;

        for (const y of [-basketDepth / 2, basketDepth / 2]) {

            const verticalWire = new Mesh(
                new BoxGeometry(
                    wireThickness,
                    wireThickness,
                    basketHeight
                ),
                wireMaterial
            );

            verticalWire.position.set(x, y, basketHeight / 2);

            basket.add(verticalWire);
        }
    }

    for (let i = 0; i < wireCount; i++) {

        const y = -basketDepth / 2 +
            (i / (wireCount - 1)) * basketDepth;

        for (const x of [-basketWidth / 2, basketWidth / 2]) {

            const verticalWire = new Mesh(
                new BoxGeometry(
                    wireThickness,
                    wireThickness,
                    basketHeight
                ),
                wireMaterial
            );

            verticalWire.position.set(x, y, basketHeight / 2);

            basket.add(verticalWire);
        }
    }

    for (let i = 1; i < wireCount; i++) {

        const z = (i / wireCount) * basketHeight;

        for (const y of [-basketDepth / 2, basketDepth / 2]) {

            const wire = new Mesh(
                new BoxGeometry(
                    basketWidth,
                    wireThickness,
                    wireThickness
                ),
                wireMaterial
            );

            wire.position.set(0, y, z);

            basket.add(wire);
        }

        for (const x of [-basketWidth / 2, basketWidth / 2]) {

            const wire = new Mesh(
                new BoxGeometry(
                    wireThickness,
                    basketDepth,
                    wireThickness
                ),
                wireMaterial
            );

            wire.position.set(x, 0, z);

            basket.add(wire);
        }
    }

    basket.position.z = basketZ;

    deepFryer.add(basket);

   const handleLength = depth * 0.45;
   const handleThickness = wireThickness * 1.5;

   const handleBar = new Mesh(
       new BoxGeometry(
           handleThickness,
           handleLength,
           handleThickness
       ),
       steelMaterial
   );

   handleBar.position.set(
       0,
       -basketDepth / 2 - handleLength / 2,
       basketZ + basketHeight - handleThickness / 2
   );

   deepFryer.add(handleBar);

   const grip = new Mesh(
       new BoxGeometry(
           basketWidth * 0.25,
           0.12,
           0.045
       ),
       darkMaterial
   );

   grip.position.set(
       0,
       -basketDepth / 2 - handleLength,
       basketZ + basketHeight - handleThickness / 2
   );

   deepFryer.add(grip);

    const controlPanel = new Mesh(
        new BoxGeometry(
            width * 0.65,
            0.04,
            height * 0.08
        ),
        darkMaterial
    );

    controlPanel.position.set(
        0,
        -depth / 2 - 0.02,
        bodyHeight * 0.85
    );

    deepFryer.add(controlPanel);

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

        deepFryer.add(foot);
    }

    return deepFryer;
}
