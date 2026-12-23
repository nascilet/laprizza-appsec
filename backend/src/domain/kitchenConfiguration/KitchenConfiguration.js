const DomainValidationError = require('../errors/DomainValidationError');
const { isSlug } = require('../shared/identity');
const validateKitchenAssets = require('./validateKitchenAssets');
const { TYPES: RESOURCE_TYPES, validateOperationalResources } = require('./operationalResources');

const DECOR_PLACEMENTS = [
    'pantryShelves', 'ingredientStation', 'sink', 'plateRack', 'takeawayBoxes', 'pizzaPeel', 'produceCrates'
];
const ASSEMBLY_PLACEMENTS = [
    'counter', 'receivingPlatform', 'conveyor', 'doughDispenser', 'feedPipe',
    'pizzaOven', 'chimney', 'robotArms', 'exitRollers'
];
// Placements that may hold several objects. One oven stays a plain object,
// so earlier configurations remain valid.
const ARRAY_PLACEMENTS = ['robotArms'];
const OBJECT_OR_ARRAY_PLACEMENTS = ['pizzaOven'];
// Decor added later: a configuration without it stays valid and shows nothing there.
const OPTIONAL_PLACEMENTS = ['produceCrates'];

class KitchenConfiguration {
    static restore(record) {
        // Validate placements and assets when publishing the restored record.
        return new KitchenConfiguration(record, { validateForRendering: false });
    }

    constructor({
                    code,
                    name,
                    content,
                    isActive = false,
                    revision = 1,
                    createdAt = new Date(),
                    updatedAt = new Date()
                }, { validateForRendering = true } = {}) {
        this.validateIdentity(code, name);

        this.code = code.trim();
        this.name = name.trim();

        this.validateContent(content);
        if (validateForRendering) {
            this.validateRenderableLayout(content);
            validateKitchenAssets(content);
        }
        this.validateStatus(isActive);
        this.validateDates(createdAt, updatedAt);

        if (!Number.isInteger(revision) || revision < 1) {
            throw this.createError('A revisão da configuração tem de ser um inteiro positivo.');
        }

        this.content = JSON.parse(JSON.stringify(content));
        this.operationalResources = Object.freeze(validateOperationalResources(
            content.operationalResources,
            content,
            { checkSceneBindings: validateForRendering }
        ));

        this.isActive = isActive;
        this.revision = revision;
        this.createdAt = createdAt;
        this.updatedAt = updatedAt;
    }

    toJSON() {
        return {
            code: this.code,
            name: this.name,
            content: this.content,
            isActive: this.isActive,
            revision: this.revision,
            createdAt: this.createdAt,
            updatedAt: this.updatedAt
        };
    }

    findResource(resourceId) {
        return this.operationalResources.find(resource => resource.id === resourceId) ?? null;
    }

    // Planning needs at least one assembly employee and one oven (AI07).
    hasPlanningResources() {
        return Object.values(RESOURCE_TYPES).every(type =>
            this.operationalResources.some(resource => resource.type === type));
    }

    assertAssetReferences() {
        validateKitchenAssets(this.content);
    }

    assertRenderableLayout() {
        this.validateRenderableLayout(this.content);
    }

    validateRenderableLayout(content) {
        this.validatePlacements(content.environment?.decor, 'environment.decor', DECOR_PLACEMENTS);
        this.validatePlacements(content.assemblyLine.placements, 'assemblyLine.placements', ASSEMBLY_PLACEMENTS);
        validateOperationalResources(content.operationalResources, content);
    }

    validateIdentity(code, name) {
        if (!isSlug(typeof code === 'string' ? code.trim() : code)) {
            throw this.createError(
                'O identificador da configuração é obrigatório: letras minúsculas, dígitos e "-" (ex.: laprizza-main-kitchen).'
            );
        }

        if (typeof name !== 'string' || !name.trim()) {
            throw this.createError(
                'O nome da configuração é obrigatório.'
            );
        }
    }

    validateContent(content) {
        if (
            content === null ||
            typeof content !== 'object' ||
            Array.isArray(content)
        ) {
            throw this.createError(
                'O conteúdo da configuração tem de ser um objeto JSON.'
            );
        }

        this.validateConfigurationIdentity(content);
        this.validateCoordinateSystem(content.coordinateSystem);
        this.validateKitchenDimensions(content.dimensions);
        this.validateEnvironment(content.environment);
        this.validateAssemblyLine(content.assemblyLine);
        this.validateEquipment(content.equipment);

        this.validateAssemblyLineReferences(
            content.assemblyLine,
            content.equipment
        );
    }

    validateConfigurationIdentity(content) {
        if (typeof content.id !== 'string' || !content.id.trim()) {
            throw this.createError(
                'O conteúdo tem de possuir um identificador.'
            );
        }

        if (typeof content.name !== 'string' || !content.name.trim()) {
            throw this.createError(
                'O conteúdo tem de possuir um nome.'
            );
        }

        if (!Number.isInteger(content.version) || content.version < 1) {
            throw this.createError(
                'A versão da configuração tem de ser um inteiro positivo.'
            );
        }

        if (content.units !== 'meters') {
            throw this.createError(
                'As unidades da cozinha têm de ser metros.'
            );
        }

        if (content.id !== this.code) {
            throw this.createError(
                'O identificador do conteúdo não corresponde ao da configuração.'
            );
        }

        if (content.name.trim() !== this.name.trim()) {
            throw this.createError(
                'O nome do conteúdo não corresponde ao da configuração.'
            );
        }
    }

    validateCoordinateSystem(coordinateSystem) {
        if (
            !coordinateSystem ||
            typeof coordinateSystem !== 'object' ||
            Array.isArray(coordinateSystem)
        ) {
            throw this.createError(
                'O sistema de coordenadas é obrigatório.'
            );
        }

        const expected = {
            widthAxis: 'x',
            depthAxis: 'y',
            upAxis: 'z',
            origin: 'floor-center',
            positionReference: 'base-center',
            rotationUnit: 'radians'
        };

        for (const [property, value] of Object.entries(expected)) {
            if (coordinateSystem[property] !== value) {
                throw this.createError(
                    `O sistema de coordenadas contém um valor inválido em "${property}".`
                );
            }
        }
    }

    validateKitchenDimensions(dimensions) {
        if (
            !dimensions ||
            typeof dimensions !== 'object' ||
            Array.isArray(dimensions)
        ) {
            throw this.createError(
                'As dimensões da cozinha são obrigatórias.'
            );
        }

        this.validatePositiveNumber(dimensions.width, 'Largura da cozinha');
        this.validatePositiveNumber(dimensions.depth, 'Profundidade da cozinha');
        this.validatePositiveNumber(dimensions.height, 'Altura da cozinha');
    }

    validateEnvironment(environment) {
        if (environment === undefined) {
            return;
        }

        if (
            environment === null ||
            typeof environment !== 'object' ||
            Array.isArray(environment)
        ) {
            throw this.createError(
                'O campo environment tem de ser um objeto.'
            );
        }

        if (environment.walls === undefined) {
            return;
        }

        if (
            environment.walls === null ||
            typeof environment.walls !== 'object' ||
            Array.isArray(environment.walls)
        ) {
            throw this.createError(
                'O campo environment.walls tem de ser um objeto.'
            );
        }

        for (const side of ['back', 'front', 'left', 'right']) {
            const wallConfig = environment.walls[side];
            if (wallConfig === undefined) {
                continue;
            }

            if (
                wallConfig === null ||
                typeof wallConfig !== 'object' ||
                Array.isArray(wallConfig)
            ) {
                throw this.createError(
                    `A parede "${side}" tem de ser um objeto.`
                );
            }

            if (
                wallConfig.finish !== undefined &&
                !['brick', 'painted'].includes(wallConfig.finish)
            ) {
                throw this.createError(
                    `O acabamento da parede "${side}" é inválido.`
                );
            }

            if (wallConfig.openings !== undefined) {
                if (!Array.isArray(wallConfig.openings)) {
                    throw this.createError(
                        `As aberturas da parede "${side}" têm de ser um array.`
                    );
                }

                for (const opening of wallConfig.openings) {
                    this.validateWallOpening(opening, side);
                }
            }
        }
    }

    validateWallOpening(opening, side) {
        if (
            !opening ||
            typeof opening !== 'object' ||
            Array.isArray(opening)
        ) {
            throw this.createError(
                `Cada abertura na parede "${side}" tem de ser um objeto válido.`
            );
        }

        if (
            opening.id !== undefined &&
            (typeof opening.id !== 'string' || !opening.id.trim())
        ) {
            throw this.createError(
                `O identificador de uma abertura na parede "${side}" é inválido.`
            );
        }

        if (!['window', 'door'].includes(opening.type)) {
            throw this.createError(
                `O tipo de abertura na parede "${side}" tem de ser "window" ou "door".`
            );
        }

        if (
            typeof opening.offset !== 'number' ||
            !Number.isFinite(opening.offset)
        ) {
            throw this.createError(
                `O offset da abertura na parede "${side}" tem de ser um número válido.`
            );
        }

        this.validatePositiveNumber(
            opening.width,
            `Largura da abertura na parede "${side}"`
        );

        this.validatePositiveNumber(
            opening.height,
            `Altura da abertura na parede "${side}"`
        );

        if (
            typeof opening.sillZ !== 'number' ||
            !Number.isFinite(opening.sillZ) ||
            opening.sillZ < 0
        ) {
            throw this.createError(
                `A cota sillZ da abertura na parede "${side}" tem de ser um número não negativo.`
            );
        }
    }

    validateAssemblyLine(assemblyLine) {
        if (
            !assemblyLine ||
            typeof assemblyLine !== 'object' ||
            Array.isArray(assemblyLine)
        ) {
            throw this.createError(
                'A linha de montagem é obrigatória.'
            );
        }

        if (
            typeof assemblyLine.id !== 'string' ||
            !assemblyLine.id.trim()
        ) {
            throw this.createError(
                'A linha de montagem tem de possuir um identificador.'
            );
        }

        if (
            typeof assemblyLine.name !== 'string' ||
            !assemblyLine.name.trim()
        ) {
            throw this.createError(
                'A linha de montagem tem de possuir um nome.'
            );
        }

        if (
            !['positive-x', 'negative-x'].includes(
                assemblyLine.direction
            )
        ) {
            throw this.createError(
                'A direção da linha de montagem é inválida.'
            );
        }

        if (
            typeof assemblyLine.mainCounterId !== 'string' ||
            !assemblyLine.mainCounterId.trim()
        ) {
            throw this.createError(
                'A linha de montagem tem de identificar o balcão principal.'
            );
        }

        if (!Array.isArray(assemblyLine.flowEquipmentIds)) {
            throw this.createError(
                'flowEquipmentIds tem de ser um array.'
            );
        }

        if (!Array.isArray(assemblyLine.supportingEquipmentIds)) {
            throw this.createError(
                'supportingEquipmentIds tem de ser um array.'
            );
        }

        this.validateStringIds(
            assemblyLine.flowEquipmentIds,
            'flowEquipmentIds'
        );

        this.validateStringIds(
            assemblyLine.supportingEquipmentIds,
            'supportingEquipmentIds'
        );

        const allIds = [
            assemblyLine.mainCounterId,
            ...assemblyLine.flowEquipmentIds,
            ...assemblyLine.supportingEquipmentIds
        ];

        if (new Set(allIds).size !== allIds.length) {
            throw this.createError(
                'A linha de montagem contém referências repetidas.'
            );
        }
    }

    validateEquipment(equipment) {
        if (!Array.isArray(equipment) || equipment.length === 0) {
            throw this.createError(
                'A configuração tem de possuir pelo menos um equipamento.'
            );
        }

        const equipmentIds = new Set();

        const validTypes = [
            'counter',
            'table',
            'refrigerator',
            'dishwasher',
            'deep-fryer',
            'griddle',
            'grill',
            'exhaust-hood',
            'cooking-tool',
            'receiving-platform',
            'overhead-dispenser',
            'conveyor-belt',
            'robotic-arm',
            'wood-fired-oven'
        ];

        for (const item of equipment) {
            if (
                !item ||
                typeof item !== 'object' ||
                Array.isArray(item)
            ) {
                throw this.createError(
                    'Cada equipamento tem de ser um objeto válido.'
                );
            }

            if (typeof item.id !== 'string' || !item.id.trim()) {
                throw this.createError(
                    'Cada equipamento tem de possuir um identificador.'
                );
            }

            if (equipmentIds.has(item.id)) {
                throw this.createError(
                    `O identificador de equipamento "${item.id}" está repetido.`
                );
            }

            equipmentIds.add(item.id);

            if (typeof item.name !== 'string' || !item.name.trim()) {
                throw this.createError(
                    `O equipamento "${item.id}" tem de possuir um nome.`
                );
            }

            if (!validTypes.includes(item.type)) {
                throw this.createError(
                    `O tipo do equipamento "${item.id}" é inválido.`
                );
            }

            if (!['kitchen', 'assembly-line'].includes(item.category)) {
                throw this.createError(
                    `A categoria do equipamento "${item.id}" é inválida.`
                );
            }

            this.validateVector3(item.position, `position de ${item.id}`);
            this.validateVector3(item.rotation, `rotation de ${item.id}`);

            this.validateDimensions(
                item.dimensions,
                `dimensions de ${item.id}`
            );

            this.validateScale(item.scale, `scale de ${item.id}`);
            this.validateModel(item.model, item.id);
        }
    }

    validateVector3(vector, propertyName) {
        if (
            !vector ||
            typeof vector !== 'object' ||
            Array.isArray(vector)
        ) {
            throw this.createError(
                `${propertyName} tem de ser um vetor 3D.`
            );
        }

        for (const axis of ['x', 'y', 'z']) {
            if (
                typeof vector[axis] !== 'number' ||
                !Number.isFinite(vector[axis])
            ) {
                throw this.createError(
                    `${propertyName}.${axis} tem de ser um número válido.`
                );
            }
        }
    }

    validateDimensions(dimensions, propertyName) {
        if (
            !dimensions ||
            typeof dimensions !== 'object' ||
            Array.isArray(dimensions)
        ) {
            throw this.createError(
                `${propertyName} é obrigatório.`
            );
        }

        this.validatePositiveNumber(
            dimensions.width,
            `${propertyName}.width`
        );

        this.validatePositiveNumber(
            dimensions.depth,
            `${propertyName}.depth`
        );

        this.validatePositiveNumber(
            dimensions.height,
            `${propertyName}.height`
        );
    }

    validateScale(scale, propertyName) {
        this.validateVector3(scale, propertyName);
        for (const axis of ['x', 'y', 'z']) {
            this.validatePositiveNumber(scale[axis], `${propertyName}.${axis}`);
        }
    }

    validatePlacement(placement, propertyName) {
        this.validateVector3(placement?.position, `${propertyName}.position`);
        this.validateVector3(placement?.rotation, `${propertyName}.rotation`);
        this.validateScale(placement.scale, `${propertyName}.scale`);
    }

    validatePlacements(placements, propertyName, supportedNames) {
        if (!placements || typeof placements !== 'object' || Array.isArray(placements)) {
            throw this.createError(`${propertyName} tem de ser um objeto.`);
        }

        const unknown = Object.keys(placements).find(name => !supportedNames.includes(name));
        if (unknown) {
            throw this.createError(`${propertyName}.${unknown} não é uma posição reconhecida.`);
        }

        for (const name of supportedNames) {
            const field = `${propertyName}.${name}`;
            if (!Object.hasOwn(placements, name)) {
                if (OPTIONAL_PLACEMENTS.includes(name)) {
                    continue;
                }
                throw this.createError(`${field} é obrigatório.`);
            }
            const placement = placements[name];
            const isList = ARRAY_PLACEMENTS.includes(name) ||
                (OBJECT_OR_ARRAY_PLACEMENTS.includes(name) && Array.isArray(placement));

            if (ARRAY_PLACEMENTS.includes(name) && !Array.isArray(placement)) {
                throw this.createError(`${field} tem de ser um array.`);
            }

            if (isList) {
                if (OBJECT_OR_ARRAY_PLACEMENTS.includes(name) && placement.length === 0) {
                    throw this.createError(`${field} tem de ter pelo menos uma posição.`);
                }
                placement.forEach((item, index) => this.validatePlacement(item, `${field}[${index}]`));
            } else {
                this.validatePlacement(placement, field);
            }
        }
    }

    validateModel(model, equipmentId) {
        if (
            !model ||
            typeof model !== 'object' ||
            Array.isArray(model)
        ) {
            throw this.createError(
                `O modelo do equipamento "${equipmentId}" é obrigatório.`
            );
        }

        if (model.type === 'procedural') {
            return;
        }

        if (model.type === 'gltf') {
            if (
                typeof model.url !== 'string' ||
                !model.url.trim() ||
                /^(javascript|data):/i.test(model.url.trim())
            ) {
                throw this.createError(
                    `O equipamento "${equipmentId}" tem de possuir um URL GLTF válido.`
                );
            }

            return;
        }

        throw this.createError(
            `O tipo de modelo do equipamento "${equipmentId}" é inválido.`
        );
    }

    validateAssemblyLineReferences(assemblyLine, equipment) {
        const equipmentById = new Map(
            equipment.map(item => [item.id, item])
        );

        const mainCounter = equipmentById.get(
            assemblyLine.mainCounterId
        );

        if (!mainCounter || mainCounter.type !== 'counter') {
            throw this.createError(
                'O balcão principal da linha de montagem não existe ou não é um counter.'
            );
        }

        for (const id of [
            ...assemblyLine.flowEquipmentIds,
            ...assemblyLine.supportingEquipmentIds
        ]) {
            if (!equipmentById.has(id)) {
                throw this.createError(
                    `A linha de montagem referencia o equipamento inexistente "${id}".`
                );
            }
        }
    }

    validateStatus(isActive) {
        if (typeof isActive !== 'boolean') {
            throw this.createError(
                'O estado ativo da configuração tem de ser booleano.'
            );
        }
    }

    validateDates(createdAt, updatedAt) {
        if (
            !(createdAt instanceof Date) ||
            Number.isNaN(createdAt.getTime())
        ) {
            throw this.createError(
                'A data de criação é inválida.'
            );
        }

        if (
            !(updatedAt instanceof Date) ||
            Number.isNaN(updatedAt.getTime())
        ) {
            throw this.createError(
                'A data de atualização é inválida.'
            );
        }
    }

    validatePositiveNumber(value, propertyName) {
        if (
            typeof value !== 'number' ||
            !Number.isFinite(value) ||
            value <= 0
        ) {
            throw this.createError(
                `${propertyName} tem de ser um número positivo.`
            );
        }
    }

    validateStringIds(ids, propertyName) {
        for (const id of ids) {
            if (typeof id !== 'string' || !id.trim()) {
                throw this.createError(
                    `${propertyName} contém um identificador inválido.`
                );
            }
        }
    }

    createError(message) {
        return new DomainValidationError(message);
    }
}

module.exports = KitchenConfiguration;
