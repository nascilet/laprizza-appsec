
const NotFoundError = require('../errors/NotFoundError');

class GetPizzaComponentTypeByIdService {
    constructor(pizzaComponentTypeRepository) {
        this.pizzaComponentTypeRepository = pizzaComponentTypeRepository;
    }

    async execute(id) {
        const type = await this.pizzaComponentTypeRepository.findById(id);

        if (!type) {
            throw new NotFoundError(
                'Pizza component type not found.'
            );
        }

        return type;
    }
}

module.exports = GetPizzaComponentTypeByIdService;
