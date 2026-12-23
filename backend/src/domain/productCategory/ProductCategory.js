const DomainValidationError = require('../errors/DomainValidationError');
const { referenceCodeFromName, requireReferenceCode } = require('../shared/identity');

// Identity (ADR-0024): a business code (e.g. BEVERAGES), fixed at creation
// and never changed by a rename.
class ProductCategory {
    static create({ code = null, name, description = '', forPredefinedPizzas = false }) {
        const category = new ProductCategory({ code: 'PENDING', name, description, forPredefinedPizzas });
        category.code = requireReferenceCode(code ?? referenceCodeFromName(category.name), 'categoria');
        return category;
    }

    constructor({ code, name, description = '', forPredefinedPizzas = false }) {
        if (typeof name !== 'string' || !name.trim()) {
            throw new DomainValidationError(
                'O nome da categoria é obrigatório.'
            );
        }

        if (
            description !== undefined &&
            typeof description !== 'string'
        ) {
            throw new DomainValidationError(
                'A descrição da categoria tem de ser texto.'
            );
        }

        if (typeof forPredefinedPizzas !== 'boolean') {
            throw new DomainValidationError(
                'A indicação de categoria de pizzas tem de ser verdadeira ou falsa.'
            );
        }

        this.code = requireReferenceCode(code, 'categoria');
        this.name = name.trim();
        this.description = description.trim();
        // Only categories marked for predefined pizzas may classify them
        // (domain rule 4.5); other Products may use any category.
        this.forPredefinedPizzas = forPredefinedPizzas;
    }
}

module.exports = ProductCategory;
