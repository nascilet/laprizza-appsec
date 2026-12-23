const buildSupplierScenario = require('./buildSupplierScenario');

// WEB07: lets the Manager inspect an imported supplier JSON before confirming
// it. Nothing is saved.
class PreviewSupplierScenarioService {
    constructor({ supplierRepository, supplierScenarioReferenceValidator }) {
        this.supplierRepository = supplierRepository;
        this.referenceValidator = supplierScenarioReferenceValidator;
    }

    async execute(document) {
        const { scenario, suppliers } =
            await buildSupplierScenario(document, this.referenceValidator);

        const existing = await this.supplierRepository.findByIds(
            suppliers.map(supplier => supplier.id)
        );
        const existingIds = new Set(existing.map(supplier => supplier.id));

        return {
            scenario: scenario.toJSON(),
            suppliers: suppliers.map(supplier => ({
                ...supplier.toJSON(),
                isNew: !existingIds.has(supplier.id)
            }))
        };
    }
}

module.exports = PreviewSupplierScenarioService;
