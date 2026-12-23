import {
    BoxGeometry,
    Group,
    Mesh,
    MeshStandardMaterial,
} from 'three';

import type { KitchenEquipment } from '../../models/kitchen-config.model';

export function buildExhaustHood(equipment: KitchenEquipment): Group {

    const hood = new Group();

    hood.name = equipment.id;

    const { width, depth, height } = equipment.dimensions;

    const bodyHeight = height * 0.62;
    const ductHeight = height * 0.22;

    const steelMaterial = new MeshStandardMaterial({
        color: 0xbfc5ca,
        roughness: 0.35,
        metalness: 0.8
    });

    const darkMaterial = new MeshStandardMaterial({
        color: 0x343a40,
        roughness: 0.55,
        metalness: 0.6
    });

    const body = new Mesh(
        new BoxGeometry(width, depth, bodyHeight),
        steelMaterial
    );

    body.position.z = height - bodyHeight / 2;

    hood.add(body);

    const filterCount = 4;
    const filterWidth = width * 0.2;
    const filterDepth = depth * 0.55;

    for (let i = 0; i < filterCount; i++) {

        const filter = new Mesh(
            new BoxGeometry(filterWidth, filterDepth, 0.02),
            darkMaterial
        );

        filter.position.set(
            (i - (filterCount - 1) / 2) * (width / filterCount),
            -depth * 0.08,
            height - bodyHeight + 0.012
        );

        hood.add(filter);
    }

    const duct = new Mesh(
        new BoxGeometry(width * 0.22, depth * 0.28, ductHeight),
        steelMaterial
    );

    duct.position.set(0, 0, height + ductHeight / 2);

    hood.add(duct);

    return hood;
}
