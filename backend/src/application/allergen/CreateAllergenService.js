const Allergen = require('../../domain/allergen/Allergen');
const ConflictError = require('../errors/ConflictError');
const ensureUniqueAllergenName = require('./ensureUniqueAllergenName');

class CreateAllergenService {
    constructor(allergenRepository) {
        this.allergenRepository = allergenRepository;
    }

    async execute({ name, code }) {
        const allergen = Allergen.create({ code, name });

        if (await this.allergenRepository.findById(allergen.code)) {
            throw new ConflictError(`Já existe um alergénio com o código '${allergen.code}'.`);
        }

        await ensureUniqueAllergenName(this.allergenRepository, allergen);

        return this.allergenRepository.create(allergen);
    }
}

module.exports = CreateAllergenService;
