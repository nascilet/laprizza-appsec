const ConflictError = require('../errors/ConflictError');

// Pizza size names are unique, ignoring letter case.
async function ensureUniquePizzaSizeName(pizzaSizeRepository, pizzaSize) {
    const existing = await pizzaSizeRepository.findByName(pizzaSize.name);

    if (existing && existing.code !== pizzaSize.code) {
        throw new ConflictError(
            `Já existe um tamanho de pizza com o nome '${pizzaSize.name}'.`
        );
    }
}

module.exports = ensureUniquePizzaSizeName;