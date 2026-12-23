const NotFoundError = require('../errors/NotFoundError');

// Only the optional name changes: the identifier is referenced by scenarios.
class UpdateSupplierService {
    constructor(supplierRepository) {
        this.supplierRepository = supplierRepository;
    }

    async execute(id, { name }) {
        const supplier = await this.supplierRepository.findById(id);

        if (!supplier) {
            throw new NotFoundError('Fornecedor não encontrado.');
        }

        supplier.rename(name);

        return this.supplierRepository.update(supplier);
    }
}

module.exports = UpdateSupplierService;
