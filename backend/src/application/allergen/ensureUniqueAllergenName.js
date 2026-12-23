const ConflictError = require('../errors/ConflictError');

// Allergen names are unique, ignoring letter case. An EU allergen also counts
// as taken under another of its names ("Amendoim" when "Peanuts" exists),
// since both would show as the same translated allergen.
async function ensureUniqueAllergenName(allergenRepository, allergen) {
    const existing = await allergenRepository.findByName(allergen.name);

    if (existing && existing.code !== allergen.code) {
        throw new ConflictError(
            `Já existe um alergénio com o nome '${allergen.name}'.`
        );
    }

    if (!allergen.euCode) {
        return;
    }

    const sameAllergen = (await allergenRepository.search())
        .find(other => other.euCode === allergen.euCode && other.code !== allergen.code);

    if (sameAllergen) {
        throw new ConflictError(
            `Este alergénio já existe com o nome '${sameAllergen.name}'.`
        );
    }
}

module.exports = ensureUniqueAllergenName;
