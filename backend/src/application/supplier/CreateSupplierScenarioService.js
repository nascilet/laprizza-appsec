const buildSupplierScenario = require('./buildSupplierScenario');
const {
    requireExplicitConfirmation,
    requireConfirmingUser
} = require('./requireExplicitConfirmation');

// WEB07 / AI06: saves a confirmed supplier scenario and registers the
// Suppliers it lists, atomically.
class CreateSupplierScenarioService {
    constructor({
        supplierRepository,
        supplierScenarioRepository,
        supplierScenarioReferenceValidator,
        transactionManager,
        idGenerator
    }) {
        this.idGenerator = idGenerator;
        this.supplierRepository = supplierRepository;
        this.supplierScenarioRepository = supplierScenarioRepository;
        this.referenceValidator = supplierScenarioReferenceValidator;
        this.transactionManager = transactionManager;
    }

    async execute({ confirmed, scenario: document } = {}, { userId } = {}, now = new Date()) {
        requireExplicitConfirmation(confirmed);
        requireConfirmingUser(userId);

        const { scenario, suppliers } =
            await buildSupplierScenario(document, this.referenceValidator, null, this.idGenerator.nextId());

        scenario.confirm(userId, now);

        return this.transactionManager.runInTransaction(async transaction => {
            await this.supplierRepository.upsertMany(suppliers, transaction);

            return this.supplierScenarioRepository.create(scenario, transaction);
        });
    }
}

module.exports = CreateSupplierScenarioService;
