const NotFoundError = require('../errors/NotFoundError');
const ensureUniqueAllergenName = require('./ensureUniqueAllergenName');

class UpdateAllergenService {
    constructor(allergenRepository) {
        this.allergenRepository = allergenRepository;
    }

    async execute(id, { name }) {
        const allergen = await this.allergenRepository.findById(id);

        if (!allergen) {
            throw new NotFoundError('Alergénio não encontrado.');
        }

        allergen.rename(name);

        await ensureUniqueAllergenName(this.allergenRepository, allergen);

        return this.allergenRepository.save(allergen);
    }
}

module.exports = UpdateAllergenService;
