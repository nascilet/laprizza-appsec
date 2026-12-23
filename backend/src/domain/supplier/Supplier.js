const DomainValidationError = require('../errors/DomainValidationError');

const ID_MAX_LENGTH = 50;
const NAME_MAX_LENGTH = 100;

// Business identifier chosen by LaPrizza (e.g. "SUP-001"), so that supplier
// JSON files can be prepared by hand or with LLM assistance (WEB07).
const ID_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9_.-]*[A-Za-z0-9])?$/;

function supplierIdProblem(id) {
    if (typeof id !== 'string' || !id.trim()) {
        return 'o identificador do fornecedor é obrigatório';
    }

    const clean = id.trim();

    if (clean.length > ID_MAX_LENGTH) {
        return `o identificador do fornecedor não pode ter mais de ${ID_MAX_LENGTH} caracteres`;
    }

    if (!ID_PATTERN.test(clean)) {
        return 'o identificador do fornecedor só pode conter letras, dígitos, ".", "_" e "-"';
    }

    return null;
}

function supplierNameProblem(name) {
    if (name === undefined || name === null) {
        return null;
    }

    if (typeof name !== 'string') {
        return 'o nome do fornecedor tem de ser texto';
    }

    if (name.trim().replace(/\s+/g, ' ').length > NAME_MAX_LENGTH) {
        return `o nome do fornecedor não pode ter mais de ${NAME_MAX_LENGTH} caracteres`;
    }

    return null;
}

function cleanName(name) {
    if (name === undefined || name === null) {
        return null;
    }

    const clean = name.trim().replace(/\s+/g, ' ');

    return clean || null;
}

function fail(problem) {
    throw new DomainValidationError(
        problem.charAt(0).toUpperCase() + problem.slice(1) + '.'
    );
}

// Aggregate Root: a source of purchased Products, independent of the supplier
// scenarios in which it takes part. The name is optional (WEB07).
class Supplier {
    constructor({ id, name = null }) {
        const idProblem = supplierIdProblem(id);

        if (idProblem) {
            fail(idProblem);
        }

        this.id = id.trim();
        this.rename(name);
    }

    rename(name) {
        const problem = supplierNameProblem(name);

        if (problem) {
            fail(problem);
        }

        this.name = cleanName(name);
    }

    toJSON() {
        return {
            id: this.id,
            name: this.name
        };
    }
}

Supplier.ID_MAX_LENGTH = ID_MAX_LENGTH;
Supplier.NAME_MAX_LENGTH = NAME_MAX_LENGTH;
Supplier.ID_PATTERN = ID_PATTERN;
Supplier.idProblem = supplierIdProblem;
Supplier.nameProblem = supplierNameProblem;

module.exports = Supplier;
