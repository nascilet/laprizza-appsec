
const NotFoundError = require('../errors/NotFoundError');
const ConflictError = require('../errors/ConflictError');

class DeletePizzaComponentTypeService {
    constructor(pizzaComponentTypeRepository) {
        this.pizzaComponentTypeRepository = pizzaComponentTypeRepository;
    }

    async execute(id) {
        const existing = await this.pizzaComponentTypeRepository.findById(id);

        if (!existing) {
            throw new NotFoundError(
                'Pizza component type not found.'
            );
        }

        if (await this.pizzaComponentTypeRepository.isReferenced(id)) {
            throw new ConflictError(
                'Component type is referenced and cannot be removed.'
            );
        }

        await this.pizzaComponentTypeRepository.deleteById(id);
    }
}

module.exports = DeletePizzaComponentTypeService;
