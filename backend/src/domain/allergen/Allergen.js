const DomainValidationError = require('../errors/DomainValidationError');
const { euAllergenCode } = require('./euAllergens');
const { referenceCodeFromName, requireReferenceCode } = require('../shared/identity');

// Long enough for official allergen names, such as the EU allergen list.
const NAME_MAX_LENGTH = 100;

function invalid(message) {
    return new DomainValidationError(message);
}

// "treeNuts" -> "TREE_NUTS".
function euIdentity(euCode) {
    return euCode.replace(/([a-z])([A-Z])/g, '$1_$2').toUpperCase();
}

// Identity (ADR-0024): a business code, fixed when the allergen is created
// and never changed by a rename. The 14 EU allergens always get their EU
// code (GLUTEN, TREE_NUTS, ...), whatever the language of the name.
class Allergen {
    static create({ code = null, name }) {
        const allergen = new Allergen({ code: 'PENDING', name });
        allergen.code = requireReferenceCode(
            code ?? (allergen.euCode ? euIdentity(allergen.euCode) : referenceCodeFromName(allergen.name)),
            'alergénio'
        );
        return allergen;
    }

    constructor({ code, name }) {
        this.code = requireReferenceCode(code, 'alergénio');
        this.rename(name);
    }

    rename(name) {
        if (typeof name !== 'string' || !name.trim()) {
            throw invalid('O nome do alergénio é obrigatório.');
        }

        const cleanName = name.trim().replace(/\s+/g, ' ');

        if (cleanName.length > NAME_MAX_LENGTH) {
            throw invalid(
                `O nome do alergénio não pode ter mais de ${NAME_MAX_LENGTH} caracteres.`
            );
        }

        this.name = cleanName;
        // Set when the name is one of the 14 EU allergens, so the front end
        // can show it translated; null for any other allergen.
        this.euCode = euAllergenCode(cleanName);
    }

    toJSON() {
        return {
            code: this.code,
            name: this.name,
            euCode: this.euCode
        };
    }
}

Allergen.NAME_MAX_LENGTH = NAME_MAX_LENGTH;

module.exports = Allergen;
