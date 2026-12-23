const DomainValidationError = require('../errors/DomainValidationError');
const { referenceCodeFromName, requireReferenceCode } = require('../shared/identity');

const NAME_MAX_LENGTH = 50;

// Identity (ADR-0024): a business code (e.g. MEDIUM), fixed at creation and
// never changed by a rename.
class PizzaSize {
    static create({ code = null, name }) {
        const pizzaSize = new PizzaSize({ code: 'PENDING', name });
        pizzaSize.code = requireReferenceCode(code ?? referenceCodeFromName(pizzaSize.name), 'tamanho de pizza');
        return pizzaSize;
    }

    constructor({ code, name }) {
        this.code = requireReferenceCode(code, 'tamanho de pizza');
        this.rename(name);
    }

    rename(name) {
        if (typeof name !== 'string' || !name.trim()) {
            throw new DomainValidationError(
                'O nome do tamanho de pizza é obrigatório.'
            );
        }

        const cleanName = name.trim().replace(/\s+/g, ' ');

        if (cleanName.length > NAME_MAX_LENGTH) {
            throw new DomainValidationError(
                `O nome do tamanho de pizza não pode ter mais de ${NAME_MAX_LENGTH} caracteres.`
            );
        }

        this.name = cleanName;
    }

    toJSON() {
        return {
            code: this.code,
            name: this.name
        };
    }
}

PizzaSize.NAME_MAX_LENGTH = NAME_MAX_LENGTH;

module.exports = PizzaSize;