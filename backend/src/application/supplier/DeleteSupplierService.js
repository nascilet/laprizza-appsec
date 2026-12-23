const ConflictError = require('../errors/ConflictError');
const NotFoundError = require('../errors/NotFoundError');

class DeleteSupplierService {
    constructor(supplierRepository) {
        this.supplierRepository = supplierRepository;
    }

    async execute(id) {
        const supplier = await this.supplierRepository.findById(id);

        if (!supplier) {
            throw new NotFoundError('Fornecedor não encontrado.');
        }

        if (await this.supplierRepository.isReferenced(supplier.id)) {
            throw new ConflictError(
                'O fornecedor é usado num cenário de fornecedores e não pode ser eliminado.'
            );
        }

        await this.supplierRepository.deleteById(supplier.id);
    }
}

module.exports = DeleteSupplierService;
