const PizzaSize = require('../../domain/pizzaSize/PizzaSize');
const ConflictError = require('../errors/ConflictError');
const ensureUniquePizzaSizeName = require('./ensureUniquePizzaSizeName');

class CreatePizzaSizeService {
    constructor(pizzaSizeRepository) {
        this.pizzaSizeRepository = pizzaSizeRepository;
    }

    async execute({ name, code }) {
        const pizzaSize = PizzaSize.create({ code, name });

        if (await this.pizzaSizeRepository.findById(pizzaSize.code)) {
            throw new ConflictError(`Já existe um tamanho de pizza com o código '${pizzaSize.code}'.`);
        }

        await ensureUniquePizzaSizeName(this.pizzaSizeRepository, pizzaSize);

        return this.pizzaSizeRepository.create(pizzaSize);
    }
}

module.exports = CreatePizzaSizeService;