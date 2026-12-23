
const ValidationError = require('../errors/ValidationError');

class SearchPizzaComponentTypesService {
    constructor(pizzaComponentTypeRepository) {
        this.pizzaComponentTypeRepository = pizzaComponentTypeRepository;
    }

    async execute(name) {
        if (
            name !== undefined &&
            (typeof name !== 'string' || !name.trim())
        ) {
            throw new ValidationError(
                'Invalid pizza component type name filter.'
            );
        }

        return this.pizzaComponentTypeRepository.search(name);
    }
}

module.exports = SearchPizzaComponentTypesService;
