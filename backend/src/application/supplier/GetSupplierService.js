const NotFoundError = require('../errors/NotFoundError');

class GetSupplierService {
    constructor(supplierRepository) {
        this.supplierRepository = supplierRepository;
    }

    async execute(id) {
        const supplier = await this.supplierRepository.findById(id);

        if (!supplier) {
            throw new NotFoundError('Fornecedor não encontrado.');
        }

        return supplier;
    }
}

module.exports = GetSupplierService;
