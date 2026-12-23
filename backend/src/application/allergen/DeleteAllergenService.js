const ConflictError = require('../errors/ConflictError');
const NotFoundError = require('../errors/NotFoundError');

class DeleteAllergenService {
    constructor(allergenRepository) {
        this.allergenRepository = allergenRepository;
    }

    async execute(id) {
        const allergen = await this.allergenRepository.findById(id);

        if (!allergen) {
            throw new NotFoundError('Alergénio não encontrado.');
        }

        if (await this.allergenRepository.isReferenced(id)) {
            throw new ConflictError(
                'O alergénio está associado a produtos e não pode ser removido.'
            );
        }

        await this.allergenRepository.deleteById(id);
    }
}

module.exports = DeleteAllergenService;
