const NotFoundError = require('../errors/NotFoundError');

class GetAllergenByIdService {
    constructor(allergenRepository) {
        this.allergenRepository = allergenRepository;
    }

    async execute(id) {
        const allergen = await this.allergenRepository.findById(id);

        if (!allergen) {
            throw new NotFoundError('Alergénio não encontrado.');
        }

        return allergen;
    }
}

module.exports = GetAllergenByIdService;
