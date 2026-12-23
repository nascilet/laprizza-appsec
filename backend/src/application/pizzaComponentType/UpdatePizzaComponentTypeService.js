'use strict';

const PizzaComponentType = require(
    '../../domain/pizzaComponentType/PizzaComponentType'
);

const ValidationError = require(
    '../errors/ValidationError'
);

const NotFoundError = require(
    '../errors/NotFoundError'
);

const ConflictError = require(
    '../errors/ConflictError'
);

class UpdatePizzaComponentTypeService {
    constructor(pizzaComponentTypeRepository) {
        this.pizzaComponentTypeRepository = pizzaComponentTypeRepository;
    }

    async execute(id, changes) {
        if (
            !changes ||
            typeof changes !== 'object' ||
            Array.isArray(changes)
        ) {
            throw new ValidationError(
                'Invalid pizza component type changes.'
            );
        }

        const allowedFields = [
            'name',
            'assemblyOrder',
            'minComponents',
            'maxComponents'
        ];

        for (const field of Object.keys(changes)) {
            if (!allowedFields.includes(field)) {
                throw new ValidationError(
                    `Unsupported pizza component type field: ${field}`
                );
            }
        }

        if (Object.keys(changes).length === 0) {
            throw new ValidationError(
                'At least one field is required.'
            );
        }

        const existing =
            await this.pizzaComponentTypeRepository.findById(id);

        if (!existing) {
            throw new NotFoundError(
                'Pizza component type not found.'
            );
        }

        const type = new PizzaComponentType({
            code: existing.code,

            // Optimistic locking: the repository rejects the update if another one happened meanwhile.
            version: existing.version,

            name: changes.name ?? existing.name,

            assemblyOrder:
                changes.assemblyOrder ??
                existing.assemblyOrder,

            minComponents:
                changes.minComponents ??
                existing.minComponents,

            maxComponents:
                Object.hasOwn(changes, 'maxComponents')
                    ? changes.maxComponents
                    : existing.maxComponents
        });

        if (
            type.assemblyOrder !==
            existing.assemblyOrder
        ) {
            const conflicting =
                await this.pizzaComponentTypeRepository.findByAssemblyOrder(
                    type.assemblyOrder
                );

            if (
                conflicting &&
                conflicting.code !== existing.code
            ) {
                throw new ConflictError(
                    'Assembly order already exists.'
                );
            }
        }

        const cardinalityChanged =
            type.minComponents !== existing.minComponents ||
            type.maxComponents !== existing.maxComponents;

        if (cardinalityChanged) {
            const invalidatesExistingPizzas =
                await this.pizzaComponentTypeRepository
                    .hasPredefinedPizzaCardinalityViolation(
                        type.code,
                        type.minComponents,
                        type.maxComponents
                    );

            if (invalidatesExistingPizzas) {
                throw new ConflictError(
                    'Cannot update component type cardinality: ' +
                    'the new limits would invalidate existing predefined pizzas.'
                );
            }
        }

        const saved = await this.pizzaComponentTypeRepository.save(type);

        if (!saved) {
            throw new NotFoundError(
                'Pizza component type not found.'
            );
        }

        return saved;
    }
}

module.exports = UpdatePizzaComponentTypeService;
