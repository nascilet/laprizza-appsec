const test = require('node:test');
const assert = require('node:assert/strict');

const CreateSupplierService = require('../../../src/application/supplier/CreateSupplierService');
const GetSupplierService = require('../../../src/application/supplier/GetSupplierService');
const SearchSuppliersService = require('../../../src/application/supplier/SearchSuppliersService');
const UpdateSupplierService = require('../../../src/application/supplier/UpdateSupplierService');
const DeleteSupplierService = require('../../../src/application/supplier/DeleteSupplierService');

const Supplier = require('../../../src/domain/supplier/Supplier');
const DomainValidationError = require('../../../src/domain/errors/DomainValidationError');
const NotFoundError = require('../../../src/application/errors/NotFoundError');
const ConflictError = require('../../../src/application/errors/ConflictError');

function repository({ referenced = [] } = {}) {
    const suppliers = new Map();

    return {
        suppliers,
        async create(supplier) {
            if (suppliers.has(supplier.id)) {
                throw new ConflictError('duplicado');
            }
            suppliers.set(supplier.id, supplier);
            return supplier;
        },
        async findById(id) {
            const stored = suppliers.get(id);
            return stored ? new Supplier(stored.toJSON()) : null;
        },
        async search({ text } = {}) {
            return [...suppliers.values()].filter(s => !text || s.id.includes(text));
        },
        async update(supplier) {
            suppliers.set(supplier.id, supplier);
            return supplier;
        },
        async isReferenced(id) {
            return referenced.includes(id);
        },
        async deleteById(id) {
            suppliers.delete(id);
        }
    };
}

test('cria, obtém, pesquisa e renomeia um fornecedor', async () => {
    const repo = repository();

    await new CreateSupplierService(repo).execute({ id: 'SUP-A', name: 'Moagem' });

    assert.equal((await new GetSupplierService(repo).execute('SUP-A')).name, 'Moagem');
    assert.equal((await new SearchSuppliersService(repo).execute({ text: ' SUP ' })).length, 1);

    const renamed = await new UpdateSupplierService(repo).execute('SUP-A', { name: 'Moagem do Norte' });
    assert.equal(renamed.name, 'Moagem do Norte');
});

test('rejeita um identificador inválido ao criar', async () => {
    await assert.rejects(
        new CreateSupplierService(repository()).execute({ id: 'SUP A' }),
        DomainValidationError
    );
});

test('devolve 404 para fornecedores inexistentes', async () => {
    const repo = repository();

    await assert.rejects(new GetSupplierService(repo).execute('SUP-X'), NotFoundError);
    await assert.rejects(new UpdateSupplierService(repo).execute('SUP-X', { name: 'X' }), NotFoundError);
    await assert.rejects(new DeleteSupplierService(repo).execute('SUP-X'), NotFoundError);
});

test('não elimina um fornecedor usado num cenário', async () => {
    const repo = repository({ referenced: ['SUP-A'] });
    await new CreateSupplierService(repo).execute({ id: 'SUP-A' });

    await assert.rejects(new DeleteSupplierService(repo).execute('SUP-A'), ConflictError);
    assert.ok(repo.suppliers.has('SUP-A'));
});

test('elimina um fornecedor que não está em nenhum cenário', async () => {
    const repo = repository();
    await new CreateSupplierService(repo).execute({ id: 'SUP-B' });

    await new DeleteSupplierService(repo).execute('SUP-B');

    assert.ok(!repo.suppliers.has('SUP-B'));
});
