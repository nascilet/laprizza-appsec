const Supplier = require('../../domain/supplier/Supplier');

class CreateSupplierService {
    constructor(supplierRepository) {
        this.supplierRepository = supplierRepository;
    }

    async execute({ id, name = null }) {
        return this.supplierRepository.create(new Supplier({ id, name }));
    }
}

module.exports = CreateSupplierService;
