const NotFoundError = require('../errors/NotFoundError');
const ConflictError = require('../errors/ConflictError');

class DeletePizzaSizeService {
    constructor(pizzaSizeRepository) {
        this.pizzaSizeRepository = pizzaSizeRepository;
    }

    async execute(id) {
        const pizzaSize = await this.pizzaSizeRepository.findById(id);

        if (!pizzaSize) {
            throw new NotFoundError('Tamanho de pizza não encontrado.');
        }

        if (await this.pizzaSizeRepository.isReferenced(id)) {
            throw new ConflictError(
                'O tamanho de pizza está a ser utilizado e não pode ser removido.'
            );
        }

        await this.pizzaSizeRepository.deleteById(id);
    }
}

module.exports = DeletePizzaSizeService;