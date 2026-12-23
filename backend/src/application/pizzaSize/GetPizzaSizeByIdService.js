const NotFoundError = require('../errors/NotFoundError');

class GetPizzaSizeByIdService {
    constructor(pizzaSizeRepository) {
        this.pizzaSizeRepository = pizzaSizeRepository;
    }

    async execute(id) {
        const pizzaSize = await this.pizzaSizeRepository.findById(id);

        if (!pizzaSize) {
            throw new NotFoundError('Tamanho de pizza não encontrado.');
        }

        return pizzaSize;
    }
}

module.exports = GetPizzaSizeByIdService;