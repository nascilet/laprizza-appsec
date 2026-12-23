
const PizzaComponentType = require('../../domain/pizzaComponentType/PizzaComponentType');
const ValidationError = require('../errors/ValidationError');
const ConflictError = require('../errors/ConflictError');

class CreatePizzaComponentTypeService {
    constructor(pizzaComponentTypeRepository) {
        this.pizzaComponentTypeRepository = pizzaComponentTypeRepository;
    }

    async execute(data) {
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
            throw new ValidationError(
                'Invalid pizza component type data.'
            );
        }

        const allowedFields = [
            'name',
            'assemblyOrder',
            'minComponents',
            'maxComponents',
            'code'
        ];

        for (const field of Object.keys(data)) {
            if (!allowedFields.includes(field)) {
                throw new ValidationError(
                    `Unsupported pizza component type field: ${field}`
                );
            }
        }

        const type = PizzaComponentType.create({
            code: data.code ?? null,
            name: data.name,
            assemblyOrder: data.assemblyOrder,
            minComponents: data.minComponents,
            maxComponents: data.maxComponents
        });

        if (await this.pizzaComponentTypeRepository.findById(type.code)) {
            throw new ConflictError(`A pizza component type with the code '${type.code}' already exists.`);
        }

        const existing = await this.pizzaComponentTypeRepository.findByAssemblyOrder(
            type.assemblyOrder
        );

        if (existing) {
            throw new ConflictError(
                'Assembly order already exists.'
            );
        }

        return this.pizzaComponentTypeRepository.save(type);
    }
}

module.exports = CreatePizzaComponentTypeService;
