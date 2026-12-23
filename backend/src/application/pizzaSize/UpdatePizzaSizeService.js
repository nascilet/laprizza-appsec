const NotFoundError = require('../errors/NotFoundError');
const ensureUniquePizzaSizeName = require('./ensureUniquePizzaSizeName');

class UpdatePizzaSizeService {
    constructor(pizzaSizeRepository) {
        this.pizzaSizeRepository = pizzaSizeRepository;
    }

    async execute(id, { name }) {
        const pizzaSize = await this.pizzaSizeRepository.findById(id);

        if (!pizzaSize) {
            throw new NotFoundError('Tamanho de pizza não encontrado.');
        }

        pizzaSize.rename(name);

        await ensureUniquePizzaSizeName(this.pizzaSizeRepository, pizzaSize);

        return this.pizzaSizeRepository.save(pizzaSize);
    }
}

module.exports = UpdatePizzaSizeService;